# Architecture Write-Up
## Apex AI — Intake & Triage Pipeline

---

## 1. System Design

### Architecture Diagram

```
                          INBOUND MESSAGES
                  (chat / web form / email / API)
                               │
                               ▼
                    ┌─────────────────────┐
                    │   POST /intake      │  ← Express REST API
                    │   POST /intake/batch│
                    └─────────┬───────────┘
                               │
                    ┌──────────▼──────────┐
                    │   INGESTION LAYER   │  ingestion.js
                    │  • Normalise input  │
                    │  • Generate ticketId│
                    │  • Timestamp + source│
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │  CLASSIFICATION     │  classification.js
                    │  LLM Call #1        │  ← prompts.js (CLASSIFICATION_SYSTEM)
                    │  • category         │
                    │  • priority         │
                    │  • confidence score │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │    ENRICHMENT       │  enrichment.js
                    │  LLM Call #2 + #3   │  ← prompts.js (ENRICHMENT_SYSTEM,
                    │  • core_issue       │               SUMMARY_SYSTEM)
                    │  • identifiers      │  (calls #2 and #3 run in parallel)
                    │  • urgency_signal   │
                    │  • summary text     │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │   ROUTING ENGINE    │  routing.js (pure logic, no LLM)
                    │  • map category →   │
                    │    queue            │
                    │  • low-confidence   │
                    │    fallback         │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │  ESCALATION CHECK   │  escalation.js (pure logic, no LLM)
                    │  • confidence < 70  │
                    │  • outage keywords  │
                    │  • billing > $500   │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │  STRUCTURED OUTPUT  │  pipeline.js: buildOutput()
                    │  (full JSON ticket) │
                    └─────────────────────┘
                               │
               ┌───────────────┼───────────────┐
               ▼               ▼               ▼
          Engineering        Product        Billing /
            Queue             Queue         IT/Security
                                            / Human Review
```

### Step-by-Step Flow

**Step 1 — Ingestion**
The raw message arrives via `POST /intake`. `ingestion.js` validates the input,
strips whitespace, generates a unique `ticketId` (e.g. `TKT-A1B2C3D4`), attaches
a timestamp and source channel, and returns a normalised ticket object.

**Step 2 — Classification**
`classification.js` passes the ticket message to the LLM using the
`CLASSIFICATION_SYSTEM` prompt. The model returns a strict JSON object with
`category`, `priority`, and `confidence`. The response is validated against
allowed values before proceeding — hallucinated categories are rejected.

**Step 3 — Enrichment**
`enrichment.js` makes two parallel LLM calls:
- **Entity extraction** (`ENRICHMENT_SYSTEM`): extracts a one-sentence
  `core_issue`, a list of structured `identifiers`, and a calibrated
  `urgency_signal` enum.
- **Summary generation** (`SUMMARY_SYSTEM`): produces a 2–3 sentence
  human-readable summary for the support agent, seeded with the
  classification data for consistency.

Running these in parallel reduces latency from ~2s sequential to ~1s.

**Step 4 — Routing**
`routing.js` is pure deterministic logic — no LLM. It maps the validated
category to a support queue using a lookup table. If `confidence < 70`, the
ticket is immediately redirected to the `Human Review` fallback queue
regardless of category.

**Step 5 — Escalation Check**
`escalation.js` evaluates three independent rule sets (confidence, keywords,
billing amount). Each triggered rule appends a reason string to
`escalation_reasons`. The `escalate` boolean is true if any rule fires.

**Step 6 — Structured Output**
`pipeline.js:buildOutput()` assembles all fields into the final JSON ticket
and returns it to the caller.

---

## 2. Routing Logic

### Category → Queue Mapping

| Category             | Queue                   | Reasoning |
|----------------------|-------------------------|-----------|
| Bug Report           | Engineering             | Requires code investigation and a fix deployment |
| Feature Request      | Product                 | Needs product discovery, design, and prioritisation |
| Billing Issue        | Billing                 | Requires access to financial systems and payment records |
| Technical Question   | Product                 | Usually answered by docs or UX copy; escalates to Engineering if platform-level |
| Incident/Outage      | Engineering + IT/Security | Infrastructure + security review + incident comms all needed simultaneously |

### Fallback Rule
If `confidence < 70%`, the ticket bypasses the category map entirely and lands
in the `Human Review` queue. A human agent verifies the classification before
re-routing. This prevents low-confidence tickets from reaching the wrong team.

### Design Decisions
- Routing is **intentionally rule-based** (not LLM-based). Routing decisions
  need to be auditable, predictable, and zero-latency. An LLM could add
  nuance but would also add cost, latency, and non-determinism to a
  business-critical step.
- `Incident/Outage` routes to **two queues simultaneously** because an outage
  requires Engineering to fix it AND IT/Security to assess blast radius and
  handle customer comms. A single queue would create a bottleneck.

---

## 3. Escalation Logic

### Rules

**Rule 1 — Low Confidence (confidence < 70%)**
When the model is uncertain, a human must decide. Routing the ticket based
on a weak classification risks sending it to the wrong team, frustrating both
the user and the receiving team. Threshold of 70% was chosen as a pragmatic
balance: tight enough to catch genuine ambiguity, loose enough not to flood
the human review queue.

**Rule 2 — Outage / Multi-User Keywords**
Specific phrases are scanned in the raw message text (`outage`, `multiple users`,
`platform is down`, `all users affected`, etc.). These indicate a systemic failure
that affects revenue and user trust — they require an immediate human incident
commander, not just a ticket in a queue.

**Rule 3 — High-Value Billing (> $500)**
Any billing dispute above $500 requires human authorisation for refunds or
adjustments. This is a financial compliance rule — automated systems should
not approve large monetary changes without a human sign-off.

**Rule 4 — CRITICAL Urgency Signal (from enrichment)**
If the LLM's enrichment step assigns `CRITICAL` urgency and no outage keyword
was already detected, this also triggers escalation. This catches cases where
the language is serious but doesn't match the keyword list exactly.

### Edge Cases
- A message can trigger **multiple** escalation rules simultaneously. All
  triggered reasons are recorded in `escalation_reasons` so the human agent
  knows exactly why escalation occurred.
- Escalation does **not** change the routing destination — it adds an
  `escalate: true` flag that downstream systems (e.g. PagerDuty, Slack alerts)
  can act on.
- False positives are acceptable — it is better to escalate unnecessarily than
  to miss a critical incident.

---

## 4. Production Improvements

### Reliability
- **Message Queue (BullMQ / AWS SQS)**: Decouple ingestion from processing.
  If the LLM is slow or rate-limited, messages queue up instead of timing out.
- **Retry with Exponential Backoff**: Wrap `callLLM` in a retry loop (3 attempts,
  1s/2s/4s delays) to handle transient API failures gracefully.
- **Dead Letter Queue**: Messages that fail after all retries land in a DLQ for
  human inspection, not silent loss.

### Persistence
- **Database (PostgreSQL)**: Store every ticket record with its full JSON output.
  Enables reporting, auditing, and ML training data collection.
- **Schema**: `tickets(id, source, raw_message, category, priority, confidence,
  routing_destination, escalate, created_at)` — indexed on `created_at`,
  `category`, `escalate`.

### Observability
- **Structured Logging (Winston / Pino)**: Replace `console.log` with structured
  JSON logs tagged with `ticketId` for trace correlation.
- **Metrics (Prometheus + Grafana)**: Track `pipeline_duration_ms`,
  `classification_confidence_p50`, `escalation_rate`, `error_rate` per category.
- **Alerting**: Page on-call if `escalation_rate` spikes or `error_rate > 1%`.

### Cost Control
- **Prompt Caching**: Cache classification results for near-identical messages
  (cosine similarity threshold). Repeat complaints about the same bug shouldn't
  cost 3 LLM calls each time.
- **Model Tiering**: Use a cheap fast model (GPT-4o-mini, Llama-3-8B) for
  classification and a stronger model only for escalated / low-confidence tickets.

### Security
- **Webhook Signature Verification**: Validate HMAC signatures on inbound webhooks.
- **PII Redaction**: Strip email addresses, phone numbers, and payment card numbers
  from messages before they are sent to the LLM or stored.
- **Rate Limiting**: Per-IP and per-user request throttling on `/intake`.

---

## 5. Phase 2 Ideas

### Automation
- **Auto-reply drafts**: After classification and enrichment, generate a draft
  first-response email and surface it to the support agent for one-click send.
- **Booking repair bot**: For Bug Reports about booking failures, trigger an
  automated check against the booking database and self-heal if the record
  is malformed.

### Feedback Loops
- **Agent feedback UI**: Support agents mark each routed ticket as correctly or
  incorrectly classified. This labelled data is stored and used to evaluate
  prompt quality over time.
- **Confidence calibration**: If a category consistently has agents overriding
  the classification, automatically lower confidence thresholds for that
  category and increase escalation sensitivity.

### Fine-Tuning
- Once 500+ labelled tickets are collected, fine-tune a smaller model
  (e.g. `gpt-4o-mini` or `Llama-3-8B`) specifically on the tutoring platform's
  message vocabulary. This reduces latency and cost while improving accuracy
  on domain-specific language (IGCSE, SAT, tutor booking flows, etc.).

### Analytics
- **Trend detection**: Aggregate categories by day/week to spot rising issue
  types (e.g. a spike in Bug Reports after a deployment).
- **Tutor-specific issue tracking**: Correlate bug reports and booking failures
  with specific tutors to detect tutor-side problems (e.g. a tutor's calendar
  not syncing).
- **Resolution time SLAs**: Track time-to-close by priority and category.
  Surface breached SLAs in a real-time dashboard.
- **User journey mapping**: Chain multiple tickets from the same user to
  understand the full support journey and identify recurring pain points.
