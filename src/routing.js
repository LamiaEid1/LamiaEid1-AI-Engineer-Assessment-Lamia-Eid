/**
 * routing.js — Routing Decision Engine
 *
 * Maps a classified ticket to the correct support queue.
 * This is pure deterministic logic — no LLM needed here.
 *
 * ROUTING MAP:
 * ┌─────────────────────┬─────────────────────────────────────────────────┐
 * │ Category            │ Queue         │ Reasoning                        │
 * ├─────────────────────┼───────────────┼──────────────────────────────────┤
 * │ Bug Report          │ Engineering   │ Requires code investigation       │
 * │ Feature Request     │ Product       │ Requires product/design review    │
 * │ Billing Issue       │ Billing       │ Requires financial ops access     │
 * │ Technical Question  │ Product       │ Usually docs/UX; escalates if     │
 * │                     │               │ platform-level (→ Engineering)    │
 * │ Incident/Outage     │ Engineering + │ Infra + security + comms needed   │
 * │                     │ IT/Security   │                                   │
 * └─────────────────────┴───────────────┴──────────────────────────────────┘
 *
 * FALLBACK: confidence < 70 → "Human Review" queue
 */

const ROUTING_MAP = {
  'Bug Report':        'Engineering',
  'Feature Request':   'Product',
  'Billing Issue':     'Billing',
  'Technical Question':'Product',
  'Incident/Outage':   'Engineering + IT/Security',
};

const LOW_CONFIDENCE_THRESHOLD = 70;

/**
 * Determine the routing destination for a ticket.
 *
 * @param {object} classification - { category, priority, confidence }
 * @returns {{ destination: string, fallback: boolean }}
 */
function route(classification) {
  const { category, confidence } = classification;

  // Low-confidence fallback: send to human review regardless of category
  if (confidence < LOW_CONFIDENCE_THRESHOLD) {
    return {
      destination: 'Human Review',
      fallback: true,
    };
  }

  const destination = ROUTING_MAP[category] || 'Human Review';

  return {
    destination,
    fallback: false,
  };
}

module.exports = { route, ROUTING_MAP, LOW_CONFIDENCE_THRESHOLD };
