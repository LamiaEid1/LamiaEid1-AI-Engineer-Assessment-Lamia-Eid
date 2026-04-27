/**
 * enrichment.js — LLM Enrichment Step
 *
 * Extracts structured entities from the raw message:
 *   - core_issue     : One-sentence problem statement
 *   - identifiers    : Key entities (subject, exam type, time reference, etc.)
 *   - urgency_signal : CRITICAL | HIGH | MODERATE | LOW
 *
 * Also generates a human-readable summary using the classification context.
 */

const { callLLMJson, callLLM } = require('./llm');
const {
  ENRICHMENT_SYSTEM,
  enrichmentPrompt,
  SUMMARY_SYSTEM,
  summaryPrompt,
} = require('./prompts');

const VALID_URGENCY = ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'];

/**
 * Enrich a ticket with extracted entities and a summary.
 *
 * @param {object} ticket         - Normalised ticket from ingestion
 * @param {object} classification - Output from classify()
 * @returns {Promise<{core_issue, identifiers, urgency_signal, summary}>}
 */
async function enrich(ticket, classification) {
  // Run extraction and summary generation in parallel — they are independent
  const [extraction, summary] = await Promise.all([
    extractEntities(ticket.message),
    generateSummary(ticket.message, classification),
  ]);

  return {
    ...extraction,
    summary,
  };
}

/**
 * Extract core issue, identifiers, and urgency signal.
 */
async function extractEntities(message) {
  const result = await callLLMJson(
    ENRICHMENT_SYSTEM,
    enrichmentPrompt(message)
  );

  return {
    core_issue:     typeof result.core_issue === 'string'
      ? result.core_issue.trim()
      : 'Could not extract core issue.',
    identifiers:    Array.isArray(result.identifiers)
      ? result.identifiers
      : [],
    urgency_signal: VALID_URGENCY.includes(result.urgency_signal)
      ? result.urgency_signal
      : 'LOW',
  };
}

/**
 * Generate a 2–3 sentence human-readable summary for the support agent.
 * We pass in the classification data so the summary reflects the full picture.
 */
async function generateSummary(message, classification) {
  // We create a placeholder enrichment for the summary prompt
  // (we use a simplified version since full enrichment runs in parallel)
  const placeholderEnrichment = { core_issue: '', urgency_signal: '' };

  const summary = await callLLM(
    SUMMARY_SYSTEM,
    summaryPrompt(message, classification, placeholderEnrichment),
    0
  );

  return summary;
}

module.exports = { enrich };
