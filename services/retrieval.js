// Hybrid retrieval: structured pre-filter in MongoDB (price, audience, type,
// colour, occasion, brand) + HNSW vector search restricted to the products that
// pass, ranked by semantic similarity.
const Product = require('../models/Product');
const vocab = require('./queryVocabulary');

const EMBEDDING_SERVICE_URL = process.env.EMBEDDING_SERVICE_URL || 'http://localhost:8001';
const MIN_RESULTS = 3;
// If even the best hit scores below this cosine similarity, the request is
// treated as "not in the catalog" (e.g. "laptop" in a fashion store). Chosen
// from eval/queries.json on the 14,223-product catalog: answerable queries'
// best hit scored >= 0.664 and non-fashion requests <= 0.619 (thin margin)
// with BAAI/bge-small-en-v1.5.
const MIN_SCORE = Number(process.env.RETRIEVAL_MIN_SCORE || 0.62);

async function vectorSearch(question, k, allowedIds) {
  const body = { query: question, k };
  if (allowedIds) body.allowed_ids = allowedIds;
  const response = await fetch(`${EMBEDDING_SERVICE_URL}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    throw new Error(`Embedding service returned ${response.status}`);
  }
  const data = await response.json();
  return data.results; // [{ id: Mongo _id string, score }]
}

// Turn a parsed query (Gemini or rule-based) into the hard constraints we filter on.
function constraintsFrom(parsed) {
  const typeText = parsed.subcategory || parsed.category || '';
  return {
    maxPrice: parsed.priceRange?.max || 0,
    minPrice: parsed.priceRange?.min || 0,
    audience: vocab.normaliseAudience(parsed.targetAudience),
    garment: vocab.garmentStem(typeText),
    colours: vocab.coloursIn(parsed.features),
    occasions: vocab.normaliseOccasions(parsed.occasions),
    brand: (parsed.brand || '').trim()
  };
}

function mongoFilter(c, { dropOccasion = false, dropGarment = false } = {}) {
  const and = [];
  if (c.maxPrice > 0) and.push({ price: { $lte: c.maxPrice } });
  if (c.minPrice > 0) and.push({ price: { $gte: c.minPrice } });
  if (c.audience.length) and.push({ targetAudience: { $in: [...c.audience, 'unisex'] } });
  if (c.brand) and.push({ brand: new RegExp(`^${vocab.escapeRegex(c.brand)}$`, 'i') });
  if (c.colours.length) {
    and.push({ $or: c.colours.flatMap((colour) => [
      { features: colour },
      { name: new RegExp(`\\b${vocab.escapeRegex(colour)}\\b`, 'i') }
    ]) });
  }
  if (c.garment && !dropGarment) {
    const pattern = new RegExp(vocab.escapeRegex(c.garment), 'i');
    and.push({ $or: [{ subcategory: pattern }, { name: pattern }] });
  }
  if (c.occasions.length && !dropOccasion) and.push({ occasions: { $in: c.occasions } });
  return and.length ? { $and: and } : {};
}

function hasConstraints(c) {
  return Boolean(c.maxPrice || c.minPrice || c.audience.length || c.brand ||
    c.colours.length || c.garment || c.occasions.length);
}

function toSnippet(product, score) {
  return {
    id: String(product._id),
    _id: product._id,
    score,
    name: product.name,
    brand: product.brand,
    price: product.price,
    category: product.subcategory || product.category,
    description: (product.description || '').slice(0, 300),
    features: product.features || [],
    inStock: product.inStock,
    imageUrl: product.imageUrl || ''
  };
}

/**
 * Retrieve the products most relevant to a question.
 * @param {string} question  natural-language request
 * @param {object} parsed    output of nlpService.parseQuery
 * @param {object} options   k: candidates from HNSW, n: products returned,
 *                           useFilters: false for pure vector search (evaluation baseline)
 * @returns {{ products: object[], relaxed: string[], constraints: object }}
 */
async function retrieve(question, parsed, { k = 20, n = 8, useFilters = true, minScore = MIN_SCORE } = {}) {
  const constraints = constraintsFrom(parsed);
  const relaxed = [];
  let allowedIds;

  if (useFilters && hasConstraints(constraints)) {
    // Too few matches: relax occasion first, then garment type. Price, audience,
    // colour and brand are what the shopper asked for, so they never relax.
    const levels = [{ label: null, opts: {} }];
    if (constraints.occasions.length) levels.push({ label: 'occasion', opts: { dropOccasion: true } });
    if (constraints.garment) levels.push({ label: 'category', opts: { dropOccasion: true, dropGarment: true } });
    for (const level of levels) {
      if (level.label) relaxed.push(level.label);
      const rows = await Product.find(mongoFilter(constraints, level.opts)).select('_id').lean();
      allowedIds = rows.map((row) => String(row._id));
      if (allowedIds.length >= MIN_RESULTS) break;
    }
    if (relaxed.length) {
      console.log(`↘️  Relaxed filters (${relaxed.join(' → ')}) for "${question}": ${allowedIds.length} candidates`);
    }
    if (!allowedIds.length) {
      return { products: [], relaxed, constraints };
    }
  }

  const hits = await vectorSearch(question, Math.max(k, n), allowedIds);
  if (!hits.length || hits[0].score < minScore) {
    return { products: [], relaxed, constraints, outOfCatalog: hits.length > 0 };
  }
  const top = hits.slice(0, n);
  const docs = await Product.find({ _id: { $in: top.map((h) => h.id) } }).lean();
  const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
  // A product deleted since the index was built is skipped rather than shown.
  const products = top
    .filter((hit) => byId.has(hit.id))
    .map((hit) => toSnippet(byId.get(hit.id), hit.score));

  return { products, relaxed, constraints };
}

module.exports = { retrieve, vectorSearch, constraintsFrom, mongoFilter, MIN_SCORE };
