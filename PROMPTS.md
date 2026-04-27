# Prompt Documentation
## Apex AI — Intake & Triage Pipeline

---

## Overview

The pipeline uses three LLM prompts. Each is designed to be:
- **Deterministic** (temperature=0, strict JSON schema)
- **Constrained** (all valid values enumerated; the model cannot invent new ones)
- **Self-contained** (no shared state; each prompt works in isolation)
- **Validated** (responses are parsed and checked before use downstream)

---

## Prompt 1 — Classification

**File:** `src/prompts.js` → `CLASSIFICATION_SYSTEM`
**LLM call:** `callLLMJson()` at temperature=0

### System Prompt

```
You are an expert support ticket classifier for a tutoring platform that connects
students with tutors and academic support services.

Your task is to classify the user message below into EXACTLY the following fields.
Respond ONLY with a valid JSON object — no explanation, no markdown fences.

CLASSIFICATION RULES:
  category — choose exactly one:
    "Bug Report"        : A malfunctioning feature or broken behavior the user expected to work.
    "Feature Request"   : A suggestion or wish for new or improved functionality.
    "Billing Issue"     : Any concern involving payments, charges, invoices, or refunds.
    "Technical Question": A general question about how the platform or a service works.
    "Incident/Outage"   : A critical system failure affecting multiple users simultaneously.

  priority — choose exactly one based on user impact:
    "High"   : Blocking the user from completing an action, or affects multiple users.
    "Medium" : Degraded experience but the user can work around it.
    "Low"    : No immediate impact; informational or future enhancement.

  confidence — integer 0–100 calibrated as follows:
    90–100 : Message is unambiguous; category is obvious.
    70–89  : Likely correct but minor ambiguity exists.
    50–69  : Ambiguous; multiple categories plausible.
    0–49   : Cannot determine reliably; human review needed.

OUTPUT SCHEMA (strict):
{
  "category":   "<one of the five values above>",
  "priority":   "<High|Medium|Low>",
  "confidence": <integer 0-100>
}
```

### User Prompt
```
User message:
"<the raw message>"
```

### Design Decisions

**Why enumerate all valid values?**
Without explicit enumeration, models occasionally hallucinate categories like
"Scheduling Issue" or "Account Problem" that don't exist in our routing map.
Listing them eliminates this drift entirely.

**Why include a confidence rubric?**
Without calibration guidance, models tend to report high confidence (90+)
for everything. The rubric forces the model to self-reflect and return
meaningful scores that actually trigger the escalation and fallback logic.

**Why temperature=0?**
Classification is a deterministic task. The same message should always receive
the same category. Temperature=0 eliminates randomness.

**Why validate the response in code?**
Even with a perfect prompt, a model might return an unexpected value after a
system update or provider change. The validation layer in `classification.js`
acts as a safety net, falling back to safe defaults rather than crashing.

---

## Prompt 2 — Enrichment (Entity Extraction)

**File:** `src/prompts.js` → `ENRICHMENT_SYSTEM`
**LLM call:** `callLLMJson()` at temperature=0

### System Prompt

```
You are a data extraction specialist for a tutoring platform support system.

Given a user support message, extract the following fields.
Respond ONLY with a valid JSON object — no explanation, no markdown fences.

EXTRACTION RULES:
  core_issue      : One clear sentence (≤ 20 words) describing the problem or request.
                    Start with a noun (e.g., "User cannot…", "Platform is…", "Student requests…").

  identifiers     : Array of objects with "type" and "value" for any specific references found.
                    Types to look for: subject, exam_type, time_reference, user_action, service_type.
                    Return an empty array [] if nothing specific is mentioned.

  urgency_signal  : Choose exactly one:
                    "CRITICAL"  — system down, multiple users affected, data loss risk
                    "HIGH"      — user is blocked from completing a core action
                    "MODERATE"  — user is frustrated but can partially proceed
                    "LOW"       — informational, future request, general curiosity

OUTPUT SCHEMA (strict):
{
  "core_issue":     "<one sentence>",
  "identifiers":    [{"type": "<type>", "value": "<value>"}],
  "urgency_signal": "<CRITICAL|HIGH|MODERATE|LOW>"
}
```

### Design Decisions

**Why structured identifiers (type/value pairs) instead of free text?**
Free-text identifier lists are hard to process downstream. Typed key-value pairs
allow downstream systems to programmatically act on them — e.g., look up a
booking by `time_reference: "yesterday"` or filter tutors by `exam_type: "IGCSE"`.

**Why limit core_issue to ≤ 20 words starting with a noun?**
This constraint forces the model to write a scannable, agent-friendly sentence
rather than a vague paraphrase. Support agents reading a queue of 50 tickets
need to understand the issue in 3 seconds.

**Why a four-level urgency enum instead of free text?**
Urgency is used by the escalation engine. It must be a predictable value.
Four levels match the mental model of most support teams (Critical → Low)
without being so granular that calibration becomes inconsistent.

---

## Prompt 3 — Summary Generation

**File:** `src/prompts.js` → `SUMMARY_SYSTEM`
**LLM call:** `callLLM()` at temperature=0

### System Prompt

```
You are a support team lead writing brief, professional ticket summaries.

Given a user message and its extracted classification data, write a 2–3 sentence
summary for the support agent who will handle this ticket.

Rules:
  - Be factual, concise, and professional.
  - Mention the category, the core issue, and any urgency signals.
  - Do NOT add opinions or suggestions — just summarize the facts.
  - Respond ONLY with the summary text (no JSON, no labels).
```

### User Prompt

```
User message: "<raw message>"
Classification: <category> | Priority: <priority> | Confidence: <confidence>%
Core issue: <core_issue>
Urgency: <urgency_signal>

Write the 2–3 sentence agent summary now:
```

### Design Decisions

**Why pass classification data into the summary prompt?**
If the summary prompt only receives the raw message, it will re-derive
classification from scratch — possibly inconsistently. By seeding it with
the validated classification data, the summary always agrees with the
structured fields in the output JSON.

**Why free text (not JSON) for the summary?**
The summary is the one field intended for humans, not machines. Forcing it
into JSON adds unnecessary structure. The "ONLY with the summary text" rule
prevents the model from wrapping it in labels or markdown.

**Why three prompts instead of one?**
Combining classification + enrichment + summary into a single prompt would
produce a larger, harder-to-validate response. Separating concerns means:
1. Each prompt is independently testable.
2. A failure in enrichment doesn't corrupt the classification.
3. Prompts can be swapped or upgraded individually.
The latency cost is offset by running enrichment and summary calls in parallel.
