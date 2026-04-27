/**
 * index.js — Express API Server
 *
 * Exposes the triage pipeline as a REST API.
 *
 * Endpoints:
 *   POST /intake          - Process a single message
 *   POST /intake/batch    - Process multiple messages
 *   GET  /health          - Health check
 */

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const { runPipeline, runBatch } = require('./pipeline');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Single message intake ─────────────────────────────────────────────────────
app.post('/intake', async (req, res) => {
  const { message, source, userId } = req.body;

  if (!message || typeof message !== 'string') {
    return res.status(400).json({
      error: 'Request body must include a "message" string field.'
    });
  }

  try {
    const result = await runPipeline(message, { source, userId });
    res.json(result);
  } catch (err) {
    console.error('Pipeline error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Batch intake ──────────────────────────────────────────────────────────────
app.post('/intake/batch', async (req, res) => {
  const { messages } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({
      error: 'Request body must include a "messages" array.'
    });
  }

  try {
    const items = messages.map(m =>
      typeof m === 'string'
        ? { message: m, meta: {} }
        : { message: m.message, meta: { source: m.source, userId: m.userId } }
    );

    const results = await runBatch(items);
    res.json({ count: results.length, results });
  } catch (err) {
    console.error('Batch error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Apex AI Intake System running on http://localhost:${PORT}`);
  console.log(`   POST /intake         — process a single message`);
  console.log(`   POST /intake/batch   — process multiple messages`);
  console.log(`   GET  /health         — health check\n`);
});

module.exports = app;
