/**
 * ingestion.js — Input Ingestion Layer
 *
 * Normalises raw inbound messages into a consistent internal format.
 * In production this would validate webhooks, authenticate sources,
 * and write the raw payload to a queue (e.g., SQS, BullMQ).
 * Here we keep it simple: accept a message + optional metadata.
 */

const { v4: uuidv4 } = require('crypto').webcrypto
  ? { v4: () => require('crypto').randomUUID() }
  : { v4: () => require('crypto').randomUUID() };

/**
 * Ingest a raw message and return a normalised ticket object.
 *
 * @param {string} rawMessage   - The unstructured user message
 * @param {object} meta         - Optional source metadata
 * @param {string} meta.source  - "chat" | "web_form" | "email" | "api"
 * @param {string} meta.userId  - Optional user identifier
 * @returns {object}            - Normalised ticket
 */
function ingestMessage(rawMessage, meta = {}) {
  if (!rawMessage || typeof rawMessage !== 'string') {
    throw new Error('ingestMessage: rawMessage must be a non-empty string');
  }

  const message = rawMessage.trim();

  if (message.length === 0) {
    throw new Error('ingestMessage: message cannot be blank');
  }

  return {
    ticketId:  generateTicketId(),
    message,
    source:    meta.source  || 'unknown',
    userId:    meta.userId  || null,
    ingestedAt: new Date().toISOString(),
  };
}

/**
 * Ingest a batch of messages.
 * @param {Array<{message: string, meta?: object}>} items
 * @returns {Array<object>}
 */
function ingestBatch(items) {
  return items.map(({ message, meta }) => ingestMessage(message, meta));
}

/**
 * Generate a short, readable ticket ID.
 * Format: TKT-XXXXXXXX (8 hex chars)
 */
function generateTicketId() {
  return 'TKT-' + require('crypto')
    .randomBytes(4)
    .toString('hex')
    .toUpperCase();
}

module.exports = { ingestMessage, ingestBatch };
