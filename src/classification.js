/**
 * classification.js — LLM Classification Step
 *
 * Takes a normalised ticket and uses the LLM to assign:
 *   - category  : Bug Report | Feature Request | Billing Issue |
 *                 Technical Question | Incident/Outage
 *   - priority  : Low | Medium | High
 *   - confidence: 0–100 integer
 *
 * Design note: We validate the LLM response against allowed values
 * so a hallucinated category never propagates downstream.
 */

const { callLLMJson } = require('./llm');
const { CLASSIFICATION_SYSTEM, classificationPrompt } = require('./prompts');

const VALID_CATEGORIES = [
  'Bug Report',
  'Feature Request',
  'Billing Issue',
  'Technical Question',
  'Incident/Outage',
];

const VALID_PRIORITIES = ['Low', 'Medium', 'High'];

/**
 * Classify a single ticket.
 * @param {object} ticket - Normalised ticket from ingestion
 * @returns {Promise<{category, priority, confidence}>}
 */
async function classify(ticket) {
  const result = await callLLMJson(
    CLASSIFICATION_SYSTEM,
    classificationPrompt(ticket.message)
  );

  return validateClassification(result);
}

/**
 * Validate and coerce the LLM's classification output.
 * Falls back to safe defaults if the model returns unexpected values.
 */
function validateClassification(raw) {
  const category = VALID_CATEGORIES.includes(raw.category)
    ? raw.category
    : 'Technical Question'; // safe fallback

  const priority = VALID_PRIORITIES.includes(raw.priority)
    ? raw.priority
    : 'Medium';

  const confidence = Number.isInteger(raw.confidence) &&
    raw.confidence >= 0 && raw.confidence <= 100
    ? raw.confidence
    : 50; // ambiguous default

  return { category, priority, confidence };
}

module.exports = { classify };
