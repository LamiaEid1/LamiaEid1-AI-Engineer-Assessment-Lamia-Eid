/**
 * escalation.js — Escalation Logic
 *
 * Determines whether a ticket requires immediate human escalation.
 * Escalation is triggered by ANY of the following conditions:
 *
 *  1. CONFIDENCE < 70    — LLM is uncertain; human must verify classification
 *  2. OUTAGE KEYWORDS    — phrases indicating multi-user or system-wide failure
 *  3. BILLING > $500     — high-value financial disputes need human authorisation
 *
 * These rules are additive: each matched rule is recorded in escalation_reasons
 * so the support team knows exactly WHY escalation was triggered.
 */

const OUTAGE_KEYWORDS = [
  'outage',
  'down for all',
  'multiple users',
  'everyone is affected',
  'site is down',
  'platform is down',
  'not loading for anyone',
  'widespread',
  'all users',
];

const BILLING_THRESHOLD = 500; // USD

/**
 * Evaluate escalation rules against the ticket.
 *
 * @param {object} ticket         - Normalised ticket from ingestion
 * @param {object} classification - { category, priority, confidence }
 * @param {object} enrichment     - { core_issue, identifiers, urgency_signal }
 * @returns {{ escalate: boolean, escalation_reasons: string[] }}
 */
function evaluateEscalation(ticket, classification, enrichment) {
  const reasons = [];
  const text = ticket.message.toLowerCase();

  // Rule 1 — Low confidence
  if (classification.confidence < 70) {
    reasons.push(
      `Low classification confidence (${classification.confidence}%) — human verification required`
    );
  }

  // Rule 2 — Outage / multi-user keywords
  const matchedKeyword = OUTAGE_KEYWORDS.find(kw => text.includes(kw));
  if (matchedKeyword) {
    reasons.push(
      `Outage keyword detected: "${matchedKeyword}" — potential system-wide incident`
    );
  }

  // Rule 3 — Billing > $500
  if (classification.category === 'Billing Issue') {
    const billingAmount = extractBillingAmount(ticket.message);
    if (billingAmount > BILLING_THRESHOLD) {
      reasons.push(
        `High-value billing issue detected ($${billingAmount}) — exceeds $${BILLING_THRESHOLD} threshold`
      );
    }
  }

  // Rule 4 — CRITICAL urgency (derived from enrichment)
  if (enrichment && enrichment.urgency_signal === 'CRITICAL') {
    if (!matchedKeyword) { // avoid duplicating outage reason
      reasons.push('Urgency signal is CRITICAL — immediate attention required');
    }
  }

  return {
    escalate: reasons.length > 0,
    escalation_reasons: reasons,
  };
}

/**
 * Attempt to extract a dollar amount from the message.
 * Returns 0 if none found.
 * @param {string} text
 * @returns {number}
 */
function extractBillingAmount(text) {
  const match = text.match(/\$\s?(\d+(?:,\d{3})*(?:\.\d{1,2})?)/);
  if (!match) return 0;
  return parseFloat(match[1].replace(/,/g, ''));
}

module.exports = { evaluateEscalation, OUTAGE_KEYWORDS, BILLING_THRESHOLD };
