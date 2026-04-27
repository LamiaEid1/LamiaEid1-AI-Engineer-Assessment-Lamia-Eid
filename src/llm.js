/**
 * llm.js — LLM Client Abstraction
 *
 * Wraps the OpenAI SDK in a single re-usable function.
 * Because we use OpenAI-compatible constructor options (baseURL, apiKey),
 * this works with OpenAI, Groq, Ollama, or any OpenAI-spec provider —
 * just swap the env variables.
 */

const OpenAI = require('openai');
require('dotenv').config();

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || 'demo-key',
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

/**
 * Call the LLM and return the text content of the first choice.
 *
 * @param {string} systemPrompt  - The system-level instruction
 * @param {string} userContent   - The user message / payload
 * @param {number} temperature   - 0 = deterministic, 0.2 = slight variation
 * @returns {Promise<string>}    - Raw text response from the model
 */
async function callLLM(systemPrompt, userContent, temperature = 0) {
  const response = await client.chat.completions.create({
    model: MODEL,
    temperature,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userContent  },
    ],
  });

  return response.choices[0].message.content.trim();
}

/**
 * Call the LLM and parse the response as JSON.
 * Strips markdown code fences if the model wraps the response.
 *
 * @param {string} systemPrompt
 * @param {string} userContent
 * @returns {Promise<object>}
 */
async function callLLMJson(systemPrompt, userContent) {
  const raw = await callLLM(systemPrompt, userContent, 0);

  // Strip ```json ... ``` fences that some models add
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`LLM returned invalid JSON.\nRaw response: ${raw}\nParse error: ${err.message}`);
  }
}

module.exports = { callLLM, callLLMJson };
