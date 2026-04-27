# Apex AI — Intake & Triage Pipeline

An AI-powered, end-to-end intake and triage system for a tutoring platform.
Processes unstructured user messages through a multi-step pipeline and outputs
structured JSON tickets with classification, routing, and escalation decisions.

---

## How It Works

```
Raw Message → Ingestion → Classification (LLM) → Enrichment (LLM)
           → Routing (rules) → Escalation (rules) → Structured JSON
```

Each step is a modular function. The LLM is only used where natural language
understanding is required (classification and enrichment). Routing and
escalation are deterministic rule-based logic — no LLM needed, no hallucinations.

---

## Project Structure

```
apex-ai-intake-triage/
├── src/
│   ├── index.js          ← Express REST API server
│   ├── demo.js           ← Standalone demo runner (no server needed)
│   ├── pipeline.js       ← Main workflow orchestrator
│   ├── ingestion.js      ← Input normalisation
│   ├── classification.js ← LLM classification step
│   ├── enrichment.js     ← LLM entity extraction + summary
│   ├── routing.js        ← Deterministic routing logic
│   ├── escalation.js     ← Escalation rule engine
│   ├── llm.js            ← OpenAI-compatible LLM client
│   └── prompts.js        ← All LLM prompts (documented)
├── outputs/
│   └── sample_outputs.json  ← Pre-computed results for all 5 inputs
├── .env.example             ← Environment variable template
├── package.json
├── README.md                ← You are here
├── ARCHITECTURE.md          ← System design + routing + escalation logic
└── PROMPTS.md               ← Prompt documentation + design decisions
```

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure your LLM

```bash
cp .env.example .env
```

Edit `.env` and add your API key. The system works with:

| Provider | Free tier? | `.env` settings |
|----------|-----------|-----------------|
| **OpenAI**  | No (paid) | `OPENAI_API_KEY=sk-...` `OPENAI_BASE_URL=https://api.openai.com/v1` `OPENAI_MODEL=gpt-4o-mini` |
| **Groq**    | Yes       | `OPENAI_API_KEY=gsk_...` `OPENAI_BASE_URL=https://api.groq.com/openai/v1` `OPENAI_MODEL=llama3-70b-8192` |
| **Ollama**  | Yes (local)| `OPENAI_API_KEY=ollama` `OPENAI_BASE_URL=http://localhost:11434/v1` `OPENAI_MODEL=llama3` |

> The system uses the OpenAI SDK's `baseURL` parameter to support any
> OpenAI-compatible provider. No code changes needed — just swap `.env` values.

### 3a. Run the demo (recommended for screen recording)

```bash
node src/demo.js
```

This processes all 5 sample inputs, prints results to the terminal,
and writes the full output to `outputs/sample_outputs.json`.

### 3b. Run as an API server

```bash
npm start
# Server running on http://localhost:3000
```

**Single message:**
```bash
curl -X POST http://localhost:3000/intake \
  -H "Content-Type: application/json" \
  -d '{"message": "The platform is down for multiple users", "source": "chat"}'
```

**Batch:**
```bash
curl -X POST http://localhost:3000/intake/batch \
  -H "Content-Type: application/json" \
  -d '{"messages": ["First message here", "Second message here"]}'
```

---

## Sample Output

Each processed message produces a structured JSON ticket:

```json
{
  "ticket_id":            "TKT-Q7R8S9T0",
  "source":               "web_form",
  "ingested_at":          "2026-04-26T10:04:00.000Z",
  "raw_message":          "The platform is not loading properly and none of the tutors are showing up. Multiple users are facing the same issue.",
  "category":             "Incident/Outage",
  "priority":             "High",
  "confidence":           97,
  "core_issue":           "Platform-wide loading failure is preventing tutor listings from displaying, affecting multiple users simultaneously.",
  "identifiers":          [
    { "type": "service_type", "value": "platform loading" },
    { "type": "user_action",  "value": "tutor search" }
  ],
  "urgency_signal":       "CRITICAL",
  "routing_destination":  "Engineering + IT/Security",
  "fallback_routing":     false,
  "escalate":             true,
  "escalation_reasons":   [
    "Outage keyword detected: \"multiple users\" — potential system-wide incident",
    "Urgency signal is CRITICAL — immediate attention required"
  ],
  "summary": "A web form submission reports that the platform is completely failing to load and tutor listings are not appearing, with multiple users confirmed to be experiencing the same issue simultaneously. This is classified as a Critical Incident/Outage requiring immediate response from both Engineering and IT/Security. The ticket has been automatically escalated due to the detection of multi-user impact language and critical urgency signals."
}
```

---

## Output Fields Reference

| Field                  | Type      | Description |
|------------------------|-----------|-------------|
| `ticket_id`            | string    | Unique ID (e.g. `TKT-A1B2C3D4`) |
| `source`               | string    | Input channel: `chat`, `web_form`, etc. |
| `ingested_at`          | ISO date  | Timestamp of ingestion |
| `raw_message`          | string    | Original unprocessed message |
| `category`             | string    | Bug Report \| Feature Request \| Billing Issue \| Technical Question \| Incident/Outage |
| `priority`             | string    | Low \| Medium \| High |
| `confidence`           | integer   | 0–100 LLM confidence score |
| `core_issue`           | string    | One-sentence problem summary |
| `identifiers`          | array     | Extracted entities `[{type, value}]` |
| `urgency_signal`       | string    | CRITICAL \| HIGH \| MODERATE \| LOW |
| `routing_destination`  | string    | Target team queue |
| `fallback_routing`     | boolean   | `true` if routed to Human Review due to low confidence |
| `escalate`             | boolean   | `true` if any escalation rule triggered |
| `escalation_reasons`   | array     | Human-readable list of triggered escalation rules |
| `summary`              | string    | 2–3 sentence agent-facing summary |

---

## Escalation Rules

A ticket is escalated (`escalate: true`) if **any** of the following are true:

1. **Confidence < 70%** — LLM is uncertain; human must verify
2. **Outage keywords detected** — e.g. "multiple users", "platform is down", "all users"
3. **Billing amount > $500** — high-value financial dispute
4. **Urgency signal = CRITICAL** — enrichment step assessed as critical

---

## Documentation

- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — System design, routing logic, escalation logic, production improvements, Phase 2 ideas
- **[PROMPTS.md](./PROMPTS.md)** — All LLM prompts with full design rationale
- **[outputs/sample_outputs.json](./outputs/sample_outputs.json)** — Pre-computed results for all 5 sample inputs

---

## LLM Provider Notes

The LLM client (`src/llm.js`) uses the OpenAI SDK's `baseURL` parameter,
making it compatible with any OpenAI-spec provider. This means:
- **No vendor lock-in** — switching providers is a `.env` change
- **Local-first option** — Ollama runs fully offline at zero cost
- **Cost control** — Groq's free tier is sufficient for demos and testing
