/**
 * pipeline.js — Main Workflow Orchestrator
 *
 * Chains all pipeline steps in sequence:
 *   Ingestion → Classification → Enrichment → Routing → Escalation → Output
 *
 * Each step is modular and independently testable.
 * The final output is a clean, structured JSON ticket.
 */

const { ingestMessage }      = require('./ingestion');
const { classify }            = require('./classification');
const { enrich }              = require('./enrichment');
const { route }               = require('./routing');
const { evaluateEscalation }  = require('./escalation');

/**
 * Run the full triage pipeline on a single raw message.
 *
 * @param {string} rawMessage
 * @param {object} meta          - Optional: { source, userId }
 * @returns {Promise<object>}    - Fully structured ticket output
 */
async function runPipeline(rawMessage, meta = {}) {
  // ── Step 1: Ingestion ────────────────────────────────────────────────────
  const ticket = ingestMessage(rawMessage, meta);
  console.log(`[${ticket.ticketId}] Ingested from: ${ticket.source}`);

  // ── Step 2: Classification ───────────────────────────────────────────────
  console.log(`[${ticket.ticketId}] Classifying...`);
  const classification = await classify(ticket);
  console.log(`[${ticket.ticketId}] → ${classification.category} | ${classification.priority} | ${classification.confidence}%`);

  // ── Step 3: Enrichment ───────────────────────────────────────────────────
  console.log(`[${ticket.ticketId}] Enriching...`);
  const enrichment = await enrich(ticket, classification);
  console.log(`[${ticket.ticketId}] → Urgency: ${enrichment.urgency_signal}`);

  // ── Step 4: Routing ──────────────────────────────────────────────────────
  const routing = route(classification);
  console.log(`[${ticket.ticketId}] → Routed to: ${routing.destination}${routing.fallback ? ' (FALLBACK)' : ''}`);

  // ── Step 5: Escalation ───────────────────────────────────────────────────
  const escalation = evaluateEscalation(ticket, classification, enrichment);
  if (escalation.escalate) {
    console.log(`[${ticket.ticketId}] ⚠ ESCALATED: ${escalation.escalation_reasons.join('; ')}`);
  }

  // ── Step 6: Structured Output ────────────────────────────────────────────
  return buildOutput(ticket, classification, enrichment, routing, escalation);
}

/**
 * Process a batch of messages.
 * Runs items sequentially to avoid rate-limit bursts in demo mode.
 *
 * @param {Array<{message: string, meta?: object}>} items
 * @returns {Promise<Array<object>>}
 */
async function runBatch(items) {
  const results = [];
  for (const { message, meta } of items) {
    try {
      const result = await runPipeline(message, meta);
      results.push(result);
    } catch (err) {
      console.error(`Pipeline error for message "${message.substring(0, 50)}...": ${err.message}`);
      results.push({ error: err.message, raw_message: message });
    }
  }
  return results;
}

/**
 * Assemble the final structured JSON output.
 * This is what gets stored, returned via API, and used by downstream systems.
 */
function buildOutput(ticket, classification, enrichment, routing, escalation) {
  return {
    // ── Ticket metadata ──────────────────────────────────────────────────
    ticket_id:    ticket.ticketId,
    source:       ticket.source,
    ingested_at:  ticket.ingestedAt,
    raw_message:  ticket.message,

    // ── Classification ───────────────────────────────────────────────────
    category:     classification.category,
    priority:     classification.priority,
    confidence:   classification.confidence,

    // ── Enrichment ───────────────────────────────────────────────────────
    core_issue:     enrichment.core_issue,
    identifiers:    enrichment.identifiers,
    urgency_signal: enrichment.urgency_signal,

    // ── Routing ──────────────────────────────────────────────────────────
    routing_destination: routing.destination,
    fallback_routing:    routing.fallback,

    // ── Escalation ───────────────────────────────────────────────────────
    escalate:            escalation.escalate,
    escalation_reasons:  escalation.escalation_reasons,

    // ── Human-readable summary ───────────────────────────────────────────
    summary: enrichment.summary,
  };
}

module.exports = { runPipeline, runBatch };
