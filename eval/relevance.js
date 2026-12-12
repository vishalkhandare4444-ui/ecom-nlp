// Ground-truth relevance for eval/queries.json. Deliberately independent of
// services/retrieval.js: it reads catalog fields directly, so the retrieval
// code is never graded by itself.

function hasWord(text, word) {
  return new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i').test(text);
}

function isRelevant(product, c) {
  const title = `${product.name} ${product.subcategory || ''}`.toLowerCase();
  const text = `${title} ${product.description || ''}`.toLowerCase();
  const audience = product.targetAudience || [];
  const features = product.features || [];

  if (c.type && !title.includes(c.type)) return false;
  if (c.audience && !audience.includes(c.audience)) return false;
  if (c.colour && !(features.includes(c.colour) || hasWord(product.name, c.colour))) return false;
  if (c.max_price && product.price > c.max_price) return false;
  if (c.min_price && product.price < c.min_price) return false;
  if (c.occasion && !(product.occasions || []).includes(c.occasion)) return false;
  if (c.keywords && !c.keywords.every((k) => text.includes(k))) return false;
  if (c.any_keywords && !c.any_keywords.some((k) => text.includes(k))) return false;
  return true;
}

module.exports = { isRelevant };
