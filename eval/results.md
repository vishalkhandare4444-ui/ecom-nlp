# RAG shopping assistant: evaluation results

Run on 2026-12-12 with `npm run eval`. Catalog: 14223 real Myntra products. Embeddings: `BAAI/bge-small-en-v1.5`, HNSW M=16, ef_construction=200. Query parser: rule-based (no Gemini key set).

## Retrieval (50 queries, top 8)

| System | Precision@8 | Hit@1 | MRR | Results over budget | Correct "nothing fits" (12 impossible queries) |
|---|---|---|---|---|---|
| Filters only (smart-search, bugs fixed) | 59.8% | 58.0% | 0.663 | 0.0% | 75.0% |
| Vector search only (HNSW) | 68.5% | 76.0% | 0.790 | 82.1% | 0.0% |
| Hybrid (filters + HNSW) | 94.2% | 98.0% | 0.983 | 0.0% | 83.3% |

Hybrid retrieval latency (parse + filter + HNSW + load): median 27 ms, p95 43 ms (local MongoDB, CPU embeddings).

- **Precision@8**: relevant products in the top 8, divided by min(8, number of relevant products in the catalog).
- **Relevant** means the product meets every criterion of the query (type, audience, colour, budget, occasion, keywords), checked against catalog fields by `eval/relevance.js`, which shares no code with the retrieval service.
- **Results over budget**: share of returned products priced above the budget the query states (queries with a budget only).

## Generation

Not measured in this run: set `GEMINI_API_KEY` in `config.env` and run `npm run eval` again to add groundedness and end-to-end latency.
