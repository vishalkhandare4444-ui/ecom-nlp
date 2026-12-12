// RAG shopping assistant: parse → retrieve (hybrid) → augment → generate → guard.
const { GoogleGenerativeAI } = require('@google/generative-ai');
const nlpService = require('./nlp');
const { retrieve } = require('./retrieval');
const { buildAnswerPrompt, buildRewritePrompt } = require('./ragPrompt');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const CITATION = /\[([A-Za-z0-9_-]{4,})\]/g;
const RETRIES = 2;

const model = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel({
      model: GEMINI_MODEL,
      generationConfig: { temperature: 0.2, maxOutputTokens: 400 }
    })
  : null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generate(prompt) {
  if (!model) throw new Error('GEMINI_API_KEY is not set');
  let lastError;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      const result = await model.generateContent(prompt);
      return result.response.text().trim();
    } catch (error) {
      lastError = error;
      if (attempt < RETRIES) await sleep(400 * 2 ** attempt);
    }
  }
  throw lastError;
}

function citedIds(answer) {
  return [...new Set([...answer.matchAll(CITATION)].map((match) => match[1]))];
}

// Groundedness guard: a citation the model made up (not in the retrieved set)
// is removed from the answer and reported, so it can never reach the shopper.
function applyGroundednessGuard(answer, retrievedIds) {
  const cited = citedIds(answer);
  const dropped = cited.filter((id) => !retrievedIds.includes(id));
  let cleaned = answer;
  for (const id of dropped) cleaned = cleaned.split(`[${id}]`).join('');
  return { answer: cleaned, cited, kept: cited.filter((id) => retrievedIds.includes(id)), dropped };
}

async function standaloneQuestion(question, history) {
  if (!history || !history.length || !model) return question;
  try {
    return (await generate(buildRewritePrompt(question, history))) || question;
  } catch {
    return question;
  }
}

const NO_MATCH_ANSWER =
  "I couldn't find any products that match all of that. Try a higher budget, a different colour, or a broader product type.";

/**
 * @param {string} question
 * @param {Array<{role: 'user'|'assistant', content: string}>} history last few turns, optional
 */
async function ask(question, history = [], { limit = 8 } = {}) {
  const started = Date.now();
  const searchQuestion = await standaloneQuestion(question, history);
  const parsed = await nlpService.parseQuery(searchQuestion);
  // The answer is written from the top 8; `limit` only widens the ranked list
  // returned in `results` (e.g. a full product grid page).
  const n = Math.min(Math.max(8, Number(limit) || 8), 48);
  const { products: retrieved, relaxed } = await retrieve(searchQuestion, parsed, { n, k: Math.max(20, n) });
  const retrievedIds = retrieved.map((p) => p.id);

  const base = {
    question,
    search_question: searchQuestion,
    parser: parsed.parser,
    relaxed_filters: relaxed,
    retrieved_ids: retrievedIds
  };

  if (!retrieved.length) {
    return { ...base, answer: NO_MATCH_ANSWER, products: [], results: [], cited_ids: [], dropped_ids: [],
      fallback: false, latency_ms: Date.now() - started };
  }

  let answer;
  try {
    answer = await generate(buildAnswerPrompt(searchQuestion, retrieved.slice(0, 8)));
  } catch (error) {
    console.error('Assistant generation failed, returning closest matches:', error.message);
    return { ...base, answer: 'Here are the closest matches I found:', products: retrieved.slice(0, 4),
      results: retrieved, cited_ids: [], dropped_ids: [], fallback: true, latency_ms: Date.now() - started };
  }

  // Only ids the model was shown count as grounded.
  const guarded = applyGroundednessGuard(answer, retrievedIds.slice(0, 8));
  if (guarded.dropped.length) {
    console.warn(`⚠️  Hallucinated product ids dropped: ${guarded.dropped.join(', ')}`);
  }
  const byId = new Map(retrieved.map((p) => [p.id, p]));
  const products = guarded.kept.map((id) => byId.get(id));
  // Full ranked list for a product grid: recommended products first, then the rest.
  const results = [...products, ...retrieved.filter((p) => !guarded.kept.includes(p.id))];

  return { ...base, answer: guarded.answer, products, results, cited_ids: guarded.cited,
    dropped_ids: guarded.dropped, fallback: false, latency_ms: Date.now() - started };
}

module.exports = { ask, citedIds, applyGroundednessGuard, NO_MATCH_ANSWER };
