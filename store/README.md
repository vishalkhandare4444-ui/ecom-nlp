# VShop / FastWeb storefront

The storefront (Express backend + React client: catalog, filters, cart, cookie auth, admin panel, Stripe checkout) is **Vaibhav Khandare's [ecommerce](https://github.com/VaibhavKhandare/ecommerce) project**, copied here with permission. The first commit that adds this folder is the unchanged copy; everything after it is the integration with the search in the parent folder.

## What changed from the original

- **Search:** the search box used a separate gRPC service backed by Milvus. It now calls the hybrid search in the parent folder (`POST /api/assistant`: MongoDB filters on budget, colour, type, audience and occasion, then HNSW ranking). The sidebar filters still apply on top. If that service is down it falls back to plain vector search, then to the original name/brand match. See `searchClient.js` and `semanticSearch` in `index.js`.
- **Answer above results:** when the search API has a Gemini key, its one-paragraph answer (product names, not ids) is shown above the first page of results.
- **Similar products** use the same HNSW index through the embedding service.
- **Bug fixes:**
  - `client/src/api/hooks.js`: with dummy mode off, `USE_DUMMY && …` returned `false`, and `false ?? get(...)` never called the API, so products, the slider and categories never loaded.
  - `db/Analysis/index.js`: a fresh database has no analytics document, which crashed the server on the first page visit and the first search. It's now created on first use, and analytics errors are logged instead of crashing the process.
  - Search counts were read from the category counter.
- **Optional Stripe:** without `STRIPE_PRIVATE_KEY`, checkout and the admin balance return a "not configured" message instead of crashing at startup.
- **Removed:** the gRPC client, `proto/`, the Milvus NLP service and `scripts/seedFashion.js`. Products now come from `npm run seed:catalog` in the parent folder, which writes the fields this store reads (`images`, `items`).
- **Home page:** `npm run seed:home` fills the slider and "TRENDING" tiles with real catalog photos, linking to searches. Slides show no discount, because the data has none.

Products added or edited in the admin panel reach search after the next `embedding-service/build_index.py` run. Deleted ones disappear at once.

## Run it

Start MongoDB, the embedding service and the search API first (see the parent README), then:

```bash
cp config.env.example config.env     # set JWT_SECRET; DATABASE must match MONGODB_URI in ../config.env
npm install
npm run seed:home
npm start                            # API on http://localhost:4000

cd client
npm install
REACT_APP_API_URL=http://localhost:4000 npm start
```

Set `FRONTEND_URL` in `config.env` to the client's address (default `http://localhost:3000`) so cookies and CORS work.
