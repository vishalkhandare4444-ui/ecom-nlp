// Prompt construction for the grounded shopping assistant.
const CURRENCY = process.env.CURRENCY_SYMBOL || '₹';

function productBlock(p) {
  const lines = [
    `[${p.id}] ${p.name} | ${p.brand} | ${CURRENCY}${p.price} | ${p.category}${p.inStock === false ? ' | out of stock' : ''}`,
    p.description
  ];
  if (p.features && p.features.length) lines.push(`Features: ${p.features.join(', ')}`);
  return lines.filter(Boolean).join('\n');
}

function buildAnswerPrompt(question, products) {
  return `You are a shopping assistant for an online fashion store.
Answer the customer's question using ONLY the products listed below.
Rules:
- Recommend 1-4 products. Refer to each by its id in square brackets, e.g. [${products[0]?.id || '12345'}].
- For each, give one sentence on why it fits the question (price, occasion, features).
- If no product fits, say so plainly and suggest how to rephrase. Never invent products, prices or features.
- Keep the answer under 120 words.

Customer question: ${question}

Products:
${products.map(productBlock).join('\n\n')}`;
}

// Rewrites a follow-up ("show cheaper ones") into a standalone search request.
function buildRewritePrompt(question, history) {
  const turns = history
    .slice(-3)
    .map((turn) => `${turn.role === 'assistant' ? 'Assistant' : 'Customer'}: ${turn.content}`)
    .join('\n');
  return `Rewrite the customer's latest message as one standalone shopping search request that
keeps every constraint still in force from the conversation (product type, colour, budget,
occasion, who it is for). Reply with the rewritten request only, no quotes.

Conversation:
${turns}

Latest message: ${question}`;
}

module.exports = { buildAnswerPrompt, buildRewritePrompt };
