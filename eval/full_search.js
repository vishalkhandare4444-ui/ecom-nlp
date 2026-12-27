// The shop's own search (services/nlp.js + services/retrieval.js) with the original and the fine-tuned embedding
// model, without MongoDB or the embedding service: Product.find reads the catalog file from memory, and vector
// search is exact, over similarities worked out beforehand.
//
//   cd embedding-service && uv run python finetune/similarities.py /tmp/sims
//   node eval/full_search.js /tmp/sims
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

delete process.env.GEMINI_API_KEY; // the rule-based query parser, as in results.md
const Product = require('../models/Product');
const nlp = require('../services/nlp');
const { retrieve } = require('../services/retrieval');
const { isRelevant } = require('./relevance');
const { queries, impossible } = require('./queries.json');

const K = 8;
const catalog = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../data/catalog.json.gz'))))
  .map((p, i) => ({ ...p, _id: String(i) }));

// The few MongoDB operators retrieval.js uses; anything else is an error, not a silent mismatch.
function fits(doc, filter) {
  return Object.entries(filter).every(([field, want]) => {
    if (field === '$and') return want.every((f) => fits(doc, f));
    if (field === '$or') return want.some((f) => fits(doc, f));
    const values = Array.isArray(doc[field]) ? doc[field] : [doc[field]];
    if (want instanceof RegExp) return values.some((v) => typeof v === 'string' && want.test(v));
    if (typeof want !== 'object') return values.includes(want);
    return Object.entries(want).every(([op, x]) => {
      if (op === '$lte') return values.some((v) => v <= x);
      if (op === '$gte') return values.some((v) => v >= x);
      if (op === '$in') return values.some((v) => x.includes(v));
      throw new Error(`operator ${op} is not supported here`);
    });
  });
}
Product.find = (filter) => {
  const rows = catalog.filter((p) => fits(p, filter));
  return { select() { return this; }, lean: async () => rows };
};

const asked = [...queries.map((q) => q.query), ...impossible];
let sims;
global.fetch = async (_url, { body }) => {
  const { query, k, allowed_ids: allowed } = JSON.parse(body);
  const row = asked.indexOf(query) * catalog.length;
  const ids = allowed || catalog.map((p) => p._id);
  const results = ids.map((id) => ({ id, score: sims[row + Number(id)] })).sort((a, b) => b.score - a.score).slice(0, k);
  return { ok: true, json: async () => ({ results }) };
};

async function run(name, options) {
  const raw = fs.readFileSync(path.join(process.argv[2], `${name}.f32`));
  sims = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const precision = [];
  let first = 0;
  for (const { query, criteria } of queries) {
    const relevant = new Set(catalog.filter((p) => isRelevant(p, criteria)).map((p) => p._id));
    const { products } = await retrieve(query, await nlp.parseQuery(query), { n: K, ...options });
    precision.push(products.filter((p) => relevant.has(p.id)).length / Math.min(K, relevant.size));
    first += products.length && relevant.has(products[0].id) ? 1 : 0;
  }
  const bestAnswerable = [];
  const bestImpossible = [];
  let refused = 0;
  for (const query of impossible) {
    const parsed = await nlp.parseQuery(query);
    if (!(await retrieve(query, parsed, { n: K, ...options })).products.length) refused += 1;
    const open = (await retrieve(query, parsed, { n: 1, minScore: 0 })).products;
    if (open.length) bestImpossible.push(open[0].score);
  }
  for (const { query } of queries) {
    const open = (await retrieve(query, await nlp.parseQuery(query), { n: 1, minScore: 0 })).products;
    if (open.length) bestAnswerable.push(open[0].score);
  }
  return { precision, hit: first / queries.length, refused: `${refused}/${impossible.length}`,
    lowestAnswerable: Math.min(...bestAnswerable), highestImpossible: Math.max(...bestImpossible) };
}

(async () => {
  const log = console.log;
  console.log = () => {};
  const cutoffs = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'cutoffs.json')));
  const old = await run('original');
  const tuned = await run('tuned', { minScore: cutoffs.tuned });
  const rows = [['original, cutoff 0.62', old], ['tuned, cutoff 0.62', await run('tuned')],
    [`original, dev cutoff ${cutoffs.original}`, await run('original', { minScore: cutoffs.original })],
    [`tuned, dev cutoff ${cutoffs.tuned}`, tuned],
    ['original, no cutoff', await run('original', { minScore: 0 })], ['tuned, no cutoff', await run('tuned', { minScore: 0 })]];
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  for (const [name, r] of rows) {
    log(name, { precisionAt8: (100 * mean(r.precision)).toFixed(1), hitAt1: 100 * r.hit, nothingFits: r.refused,
      lowestAnswerable: r.lowestAnswerable.toFixed(3), highestImpossible: r.highestImpossible.toFixed(3) });
  }
  queries.forEach((q, i) => {
    if (old.precision[i] !== tuned.precision[i]) log(q.query, old.precision[i], '->', tuned.precision[i]);
  });
})();
