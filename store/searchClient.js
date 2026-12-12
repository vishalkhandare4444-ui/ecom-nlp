// Search for the VShop storefront, served by the ecom-nlp services in the
// parent folder instead of the original gRPC + Milvus service:
//   - ask():    POST /api/assistant: hybrid retrieval (MongoDB filters + HNSW)
//               and, with a Gemini key, a grounded one-paragraph answer.
//   - search(): POST /search on the embedding service: pure vector search,
//               used for "similar products".
// Both services read the same MongoDB `products` collection as this store,
// so product ids match.

const ASSISTANT_URL = process.env.ASSISTANT_URL || 'http://localhost:5050/api/assistant';
const EMBEDDING_SERVICE_URL = process.env.EMBEDDING_SERVICE_URL || 'http://localhost:8001';

async function postJson(url, body, timeoutMs) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

// Returns { answer, fallback, productIds: [...] } in ranked order.
async function ask(question, limit = 48) {
  const data = await postJson(ASSISTANT_URL, { question, limit }, 30000);
  return {
    answer: data.answer || '',
    fallback: Boolean(data.fallback),
    productIds: (data.results || []).map((p) => String(p._id || p.id)),
  };
}

// Returns [{ productId, score }], like the old gRPC client.
async function search(q, limit = 64) {
  // The service accepts up to 500 characters ("similar products" sends name + description).
  const data = await postJson(`${EMBEDDING_SERVICE_URL}/search`, { query: q.slice(0, 500), k: limit }, 10000);
  return (data.results || []).map((r) => ({ productId: r.id, score: r.score }));
}

module.exports = { ask, search };
