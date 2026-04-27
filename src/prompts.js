/**
 * prompts.js — All LLM Prompts
 *
 * Design principles:
 *  1. DETERMINISTIC  — temperature=0, strict JSON schema, no open-ended options
 *  2. CONSTRAINED    — valid values enumerated explicitly; model cannot hallucinate new ones
 *  3. SELF-CONTAINED — each prompt includes all context it needs; no state leakage
 *  4. EXPLICIT       — scoring rubric defined inline so confidence is calibrated
 *  5. FAIL-SAFE      — model is told what to do when uncertain
 */

// ---------------------------------------------------------------------------
// PROMPT 1 — Classification
// ---------------------------------------------------------------------------
// Purpose: Assign category, priority, and a calibrated confidence score.
// Design note: We enumerate every valid value so the model cannot drift.
// Confidence rubric ensures the score is meaningful, not just "high".
// ---------------------------------------------------------------------------

const CLASSIFICATION_SYSTEM = `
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
`.trim();

const classificationPrompt = (message) =>
  `User message:\n"${message}"`;

// ---------------------------------------------------------------------------
// PROMPT 2 — Enrichment
// ---------------------------------------------------------------------------
// Purpose: Extract structured metadata from the raw message.
// Design note: identifiers is an array of key-value pairs, not free text —
// this keeps downstream processing clean. urgency_signal is a fixed enum
// to avoid ambiguous free-text values.
// ---------------------------------------------------------------------------

const ENRICHMENT_SYSTEM = `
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
`.trim();

const enrichmentPrompt = (message) =>
  `User message:\n"${message}"`;

// ---------------------------------------------------------------------------
// PROMPT 3 — Summary Generation
// ---------------------------------------------------------------------------
// Purpose: Produce a human-readable 2–3 sentence summary for the support agent.
// Design note: We pass the enriched data IN to the prompt so the summary
// integrates the structured facts — this avoids re-deriving them from raw text.
// ---------------------------------------------------------------------------

const SUMMARY_SYSTEM = `
You are a support team lead writing brief, professional ticket summaries.

Given a user message and its extracted classification data, write a 2–3 sentence
summary for the support agent who will handle this ticket.

Rules:
  - Be factual, concise, and professional.
  - Mention the category, the core issue, and any urgency signals.
  - Do NOT add opinions or suggestions — just summarize the facts.
  - Respond ONLY with the summary text (no JSON, no labels).
`.trim();

const summaryPrompt = (message, classification, enrichment) =>
  `User message: "${message}"
Classification: ${classification.category} | Priority: ${classification.priority} | Confidence: ${classification.confidence}%
Core issue: ${enrichment.core_issue}
Urgency: ${enrichment.urgency_signal}

Write the 2–3 sentence agent summary now:`;

module.exports = {
  CLASSIFICATION_SYSTEM,
  classificationPrompt,
  ENRICHMENT_SYSTEM,
  enrichmentPrompt,
  SUMMARY_SYSTEM,
  summaryPrompt,
};
