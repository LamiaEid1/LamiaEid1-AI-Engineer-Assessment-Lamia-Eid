/**
 * demo.js — Standalone Demo Runner
 *
 * Processes all 5 sample inputs from the assessment and writes
 * the results to outputs/sample_outputs.json.
 *
 * Run: node src/demo.js
 *
 * No server needed — useful for screen recording the pipeline in action.
 */

require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const { runBatch } = require('./pipeline');

// ── The 5 assessment inputs ───────────────────────────────────────────────────
const SAMPLE_INPUTS = [
  {
    message: "Hi, I'm trying to book a math tutor for IGCSE but I can't see any available time slots after selecting the teacher.",
    meta: { source: 'chat' }
  },
  {
    message: "It would be really helpful if we could compare tutors based on ratings, price, and availability in one view before booking.",
    meta: { source: 'web_form' }
  },
  {
    message: "I booked a session yesterday but I didn't receive any confirmation email or session details. Can you check if my booking went through?",
    meta: { source: 'chat' }
  },
  {
    message: "Is there a way to get help choosing the right major or university based on my interests?",
    meta: { source: 'chat' }
  },
  {
    message: "The platform is not loading properly and none of the tutors are showing up. Multiple users are facing the same issue.",
    meta: { source: 'web_form' }
  },
];

async function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  Apex AI — Intake & Triage Pipeline Demo');
  console.log('═══════════════════════════════════════════════════════════\n');
  console.log(`Processing ${SAMPLE_INPUTS.length} messages...\n`);

  const results = await runBatch(SAMPLE_INPUTS);

  // ── Print to console ─────────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('  RESULTS');
  console.log('═══════════════════════════════════════════════════════════\n');

  results.forEach((r, i) => {
    console.log(`┌─ Message ${i + 1} ─────────────────────────────────────────`);
    if (r.error) {
      console.log(`│  ERROR: ${r.error}`);
    } else {
      console.log(`│  Ticket:    ${r.ticket_id}`);
      console.log(`│  Category:  ${r.category}`);
      console.log(`│  Priority:  ${r.priority}  |  Confidence: ${r.confidence}%`);
      console.log(`│  Urgency:   ${r.urgency_signal}`);
      console.log(`│  Route:     ${r.routing_destination}${r.fallback_routing ? ' (FALLBACK)' : ''}`);
      console.log(`│  Escalate:  ${r.escalate ? '⚠ YES' : 'No'}`);
      console.log(`│  Issue:     ${r.core_issue}`);
      console.log(`│  Summary:   ${r.summary}`);
    }
    console.log('└──────────────────────────────────────────────────────────\n');
  });

  // ── Write JSON output ────────────────────────────────────────────────────
  const outputDir  = path.join(__dirname, '..', 'outputs');
  const outputFile = path.join(outputDir, 'sample_outputs.json');

  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf8');
  console.log(`✅ Results written to: ${outputFile}`);
}

main().catch(err => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
