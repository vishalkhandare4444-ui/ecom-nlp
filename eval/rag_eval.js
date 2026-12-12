// Evaluate retrieval and the RAG assistant on eval/queries.json.
//
// Needs MongoDB (seeded with `npm run seed:catalog`) and the embedding service.
// With GEMINI_API_KEY set it also measures answer groundedness end to end.
//
// Usage: npm run eval
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', 'config.env') });

const mongoose = require('mongoose');
const Product = require('../models/Product');
const nlpService = require('../services/nlp');
const { retrieve } = require('../services/retrieval');
const { buildSearchQuery } = require('../routes/search');
const assistant = require('../services/assistant');
const { isRelevant } = require('./relevance');
const { queries, impossible } = require('./queries.json');

const K = 8;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

// Systems under comparison. Each returns up to K products (catalog documents).
const systems = {
  'Filters only (smart-search, bugs fixed)': async (query, parsed) => {
    const docs = await Product.find(buildSearchQuery(parsed)).sort({ rating: -1, reviewCount: -1 }).limit(K).lean();
    return docs.map((d) => d.sku);
  },
  'Vector search only (HNSW)': async (query, parsed) => {
    const { products } = await retrieve(query, parsed, { n: K, useFilters: false, minScore: 0 });
    return products.map((p) => p.id);
  },
  'Hybrid (filters + HNSW)': async (query, parsed) => {
    const { products } = await retrieve(query, parsed, { n: K });
    return products.map((p) => p.id);
  }
};

function scoreRanking(skus, relevantSet, bySku, criteria) {
  const hits = skus.map((sku) => relevantSet.has(sku));
  const firstHit = hits.indexOf(true);
  const overBudget = criteria.max_price
    ? skus.filter((sku) => bySku.get(sku)?.price > criteria.max_price).length
    : null;
  return {
    precision: hits.filter(Boolean).length / Math.min(K, relevantSet.size),
    hit1: hits[0] ? 1 : 0,
    rr: firstHit >= 0 ? 1 / (firstHit + 1) : 0,
    returned: skus.length,
    overBudget
  };
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const catalog = await Product.find({ sku: { $exists: true } }).lean();
  const bySku = new Map(catalog.map((p) => [p.sku, p]));
  const parsers = new Set();
  const perQuery = [];
  const totals = Object.fromEntries(Object.keys(systems).map((name) => [name, []]));
  const hybridLatency = [];

  for (const { query, criteria } of queries) {
    const relevant = new Set(catalog.filter((p) => isRelevant(p, criteria)).map((p) => p.sku));
    const parsed = await nlpService.parseQuery(query);
    parsers.add(parsed.parser);
    const row = { query, relevant: relevant.size, parser: parsed.parser };
    for (const [name, run] of Object.entries(systems)) {
      const started = process.hrtime.bigint();
      const skus = await run(query, parsed);
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (name.startsWith('Hybrid')) hybridLatency.push(ms);
      const score = scoreRanking(skus, relevant, bySku, criteria);
      totals[name].push(score);
      row[name] = { ...score, top: skus.slice(0, 3).map((s) => bySku.get(s)?.name) };
    }
    perQuery.push(row);
  }

  // Out-of-catalog / impossible requests: the right answer is "nothing fits".
  const noAnswer = {};
  for (const [name, run] of Object.entries(systems)) {
    let correct = 0;
    for (const query of impossible) {
      const parsed = await nlpService.parseQuery(query);
      const started = process.hrtime.bigint();
      const skus = await run(query, parsed);
      if (name.startsWith('Hybrid')) hybridLatency.push(Number(process.hrtime.bigint() - started) / 1e6);
      if (skus.length === 0) correct += 1;
    }
    noAnswer[name] = correct / impossible.length;
  }

  // End-to-end generation (needs a Gemini key).
  let generation = null;
  if (process.env.GEMINI_API_KEY) {
    const runs = [];
    for (const { query } of queries) runs.push(await assistant.ask(query));
    const answered = runs.filter((r) => !r.fallback && r.products.length);
    const impossibleRuns = [];
    for (const query of impossible) impossibleRuns.push(await assistant.ask(query));
    generation = {
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      groundedAnswers: mean(runs.filter((r) => !r.fallback).map((r) => (r.dropped_ids.length === 0 ? 1 : 0))),
      answersCitingProducts: answered.length / runs.length,
      fallbacks: runs.filter((r) => r.fallback).length,
      hallucinatedIds: runs.reduce((n, r) => n + r.dropped_ids.length, 0),
      noAnswerCorrect: mean(impossibleRuns.map((r) => (r.products.length === 0 ? 1 : 0))),
      latencyMedian: quantile(runs.map((r) => r.latency_ms), 0.5),
      latencyP95: quantile(runs.map((r) => r.latency_ms), 0.95)
    };
  }

  const summary = Object.fromEntries(Object.entries(totals).map(([name, scores]) => {
    const budgeted = scores.filter((s) => s.overBudget !== null);
    return [name, {
      precisionAt8: mean(scores.map((s) => s.precision)),
      hitAt1: mean(scores.map((s) => s.hit1)),
      mrr: mean(scores.map((s) => s.rr)),
      overBudgetShare: budgeted.reduce((n, s) => n + s.overBudget, 0) /
        Math.max(1, budgeted.reduce((n, s) => n + s.returned, 0)),
      noAnswer: noAnswer[name]
    }];
  }));

  const meta = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'embedding-service', 'index', 'meta.json'), 'utf8'));
  const result = {
    date: new Date().toISOString().slice(0, 10),
    catalogSize: catalog.length,
    embeddingModel: meta.model,
    hnsw: { M: meta.M, ef_construction: meta.ef_construction },
    queryParser: [...parsers].join(', '),
    queries: queries.length,
    impossibleQueries: impossible.length,
    summary,
    hybridRetrievalLatencyMs: { median: quantile(hybridLatency, 0.5), p95: quantile(hybridLatency, 0.95) },
    generation,
    perQuery
  };
  fs.writeFileSync(path.join(__dirname, 'results.json'), `${JSON.stringify(result, null, 2)}\n`);
  fs.writeFileSync(path.join(__dirname, 'results.md'), renderMarkdown(result));
  console.log(renderMarkdown(result));
  await mongoose.connection.close();
}

function renderMarkdown(r) {
  const rows = Object.entries(r.summary).map(([name, s]) =>
    `| ${name} | ${pct(s.precisionAt8)} | ${pct(s.hitAt1)} | ${s.mrr.toFixed(3)} | ${pct(s.overBudgetShare)} | ${pct(s.noAnswer)} |`);
  const lines = [
    '# RAG shopping assistant: evaluation results',
    '',
    `Run on ${r.date} with \`npm run eval\`. Catalog: ${r.catalogSize} real Myntra products. ` +
      `Embeddings: \`${r.embeddingModel}\`, HNSW M=${r.hnsw.M}, ef_construction=${r.hnsw.ef_construction}. ` +
      `Query parser: ${r.queryParser === 'gemini' ? 'Gemini' : 'rule-based (no Gemini key set)'}.`,
    '',
    `## Retrieval (${r.queries} queries, top 8)`,
    '',
    '| System | Precision@8 | Hit@1 | MRR | Results over budget | Correct "nothing fits" (' + r.impossibleQueries + ' impossible queries) |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
    `Hybrid retrieval latency (parse + filter + HNSW + load): median ${r.hybridRetrievalLatencyMs.median.toFixed(0)} ms, ` +
      `p95 ${r.hybridRetrievalLatencyMs.p95.toFixed(0)} ms (local MongoDB, CPU embeddings).`,
    '',
    '- **Precision@8**: relevant products in the top 8, divided by min(8, number of relevant products in the catalog).',
    '- **Relevant** means the product meets every criterion of the query (type, audience, colour, budget, occasion, keywords), checked against catalog fields by `eval/relevance.js`, which shares no code with the retrieval service.',
    '- **Results over budget**: share of returned products priced above the budget the query states (queries with a budget only).',
    ''
  ];
  if (r.generation) {
    const g = r.generation;
    lines.push(
      `## Generation (${g.model})`,
      '',
      `| Grounded answers | Answers citing products | Hallucinated ids caught by the guard | Fallbacks | Correct "nothing fits" | Latency median / p95 |`,
      '|---|---|---|---|---|---|',
      `| ${pct(g.groundedAnswers)} | ${pct(g.answersCitingProducts)} | ${g.hallucinatedIds} | ${g.fallbacks} | ${pct(g.noAnswerCorrect)} | ${g.latencyMedian} / ${g.latencyP95} ms |`,
      ''
    );
  } else {
    lines.push('## Generation', '', 'Not measured in this run: set `GEMINI_API_KEY` in `config.env` and run `npm run eval` again to add groundedness and end-to-end latency.', '');
  }
  return lines.join('\n');
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.connection.close();
  process.exit(1);
});
