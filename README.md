# E-commerce NLP Search Backend

A Node.js backend service that provides natural language product search using Google's Gemini AI and MongoDB, plus a **RAG shopping assistant** over 14,223 real Myntra fashion products.

The full storefront in [`store/`](store/) (catalog, filters, cart, login, admin, Stripe checkout) is Vaibhav Khandare's [ecommerce](https://github.com/VaibhavKhandare/ecommerce) project, used with permission. Its search box now runs on the hybrid search below; [`store/README.md`](store/README.md) lists what changed.

## Features

- 💬 **RAG Shopping Assistant**: hybrid retrieval (MongoDB filters + HNSW vector search) with grounded Gemini answers ([details](#rag-shopping-assistant))
- 🧠 **Natural Language Processing** with Google Gemini AI, plus a rule-based fallback parser
- 🔍 **Smart Product Search** with intelligent query parsing
- 📊 **MongoDB Integration** with optimized search indexes
- 🚀 **RESTful API** with Express.js
- 📦 **14,223 real Myntra fashion products** with images, colours, occasions and ratings (or the original 20 sample products via `npm run seed`)
- 🎯 **Context-Aware Search** understanding intent, features, and use cases

## Fine-tuning the embedding model (optional)

[embedding-service/finetune/](embedding-service/finetune/) tunes `bge-small-en-v1.5` to this catalog with LoRA, written
out in PyTorch in [lora.py](embedding-service/finetune/lora.py): 0.4% of the parameters are trained, on 12,000 queries
generated from the products, in 3 minutes on a MacBook. The adapter is 581 KB.

| 50 test queries, exact search | Precision@8, vectors only | Precision@8, with price filter |
|---|---|---|
| Original | 68.5% | 87.2% |
| Fine-tuned | 69.0% | 92.5% |

No test query, or one asking for the same thing, is in the training data. With the price filter 17 queries got better and
3 worse, one of them badly ("peach kurta with dupatta", 75% to 0%). Without it the change is tiny, because no embedding
can follow "under 1000".

In the shop's full search (all filters, plus the score cutoff below which it says "nothing fits"):

| Full search, 50 test queries | Cutoff | Precision@8 | Hit@1 | Correct "nothing fits" |
|---|---|---|---|---|
| Original | 0.62 | 93.9% | 98% | 10 of 12 |
| Fine-tuned, cutoff not changed | 0.62 | 79.8% | 80% | 12 of 12 |
| Fine-tuned | 0.557 | 94.7% | 94% | 12 of 12 |

The tuned model gives lower scores, so the old cutoff throws away good answers. 0.557 is what 99% of the generated
practice queries' best hits reach; the test queries were not used to choose it. With it, the full search is about as
good as before: the filters already did most of the work. So the tuned model is off by default. To use it, set
`LORA_ADAPTER=finetune/adapter` **and** `RETRIEVAL_MIN_SCORE=0.557`, then rebuild the index. The original scores 93.9%
here and 94.2% in the main results, because this comparison searches exactly and reads the catalog without MongoDB.
Details: [results.md](embedding-service/finetune/results.md).

```bash
cd embedding-service
uv run python finetune/train.py      # trains, writes finetune/adapter/
uv run python finetune/compare.py    # loads it from disk and compares
uv run python finetune/similarities.py /tmp/sims && node ../eval/full_search.js /tmp/sims   # the full search
```

## RAG Shopping Assistant

Ask in plain language ("black kurta for women under ₹1500 for Diwali") and get an answer that recommends real products from the catalog, each cited by id, with no invented items.

```
Question ─► POST /api/assistant (Express)
   │
   ├─1. Parse      services/nlp.js        Gemini → { budget, type, colour, audience, occasion }
   │                                       (rule-based parser if no key or Gemini fails)
   ├─2. Retrieve   services/retrieval.js  MongoDB pre-filter on the hard constraints
   │                                       → embedding-service: HNSW search restricted to those ids
   │                                       → relax occasion, then type, if < 3 match
   │                                       → "not in catalog" if the best hit scores < 0.62
   ├─3. Augment    services/ragPrompt.js  question + top 8 products with ids, prices, features
   ├─4. Generate   services/assistant.js  Gemini, temperature 0.2, answer ONLY from those products
   └─5. Guard      groundedness guard     drop any cited id that was not retrieved
                                           fallback: closest matches if Gemini is down
```

| Piece | Where |
|---|---|
| Product data: whatever is in MongoDB's `products` collection. Optional demo data: 14,223 Myntra fashion products | `npm run seed:catalog` (from `data/catalog.json.gz`, built by `embedding-service/prepare_catalog.py` from `Fashion Dataset.csv`) |
| Embeddings (`BAAI/bge-small-en-v1.5`, 384-dim) + HNSW index (hnswlib, M=16, ef_construction=200, ef=64), built from the MongoDB products and keyed by `_id` | `embedding-service/build_index.py`, `embedding-service/app.py` |
| Hybrid retrieval | `services/retrieval.js` |
| Prompt, generation, groundedness guard, retry + fallback | `services/ragPrompt.js`, `services/assistant.js` |
| API | `POST /api/assistant` in `routes/assistant.js` |
| UI | The storefront in `store/` calls `/api/assistant` from its search box (`store/searchClient.js`) and shows the answer above its product grid. The simpler `frontend/` search page does the same. Both fall back to older search if the assistant is down |
| Evaluation | `eval/rag_eval.js`, `eval/queries.json`, `eval/relevance.js` → `eval/results.md` |
| Unit tests | `test/assistant.test.js` (`npm test`) |

### Results

From [`eval/results.md`](eval/results.md): 50 shopping queries plus 12 the catalog can't satisfy, top 8 results each, over all 14,223 products. A product is relevant only if it meets *every* constraint in the query (type, audience, colour, budget, occasion, keywords such as "floral" or "high-rise"). The grader is `eval/relevance.js`, which shares no code with the retrieval service.

| System | Precision@8 | Hit@1 | Results over budget | Correct "nothing fits" |
|---|---|---|---|---|
| Filters only (smart-search, bugs fixed) | 59.8% | 58.0% | 0.0% | 75.0% (9/12) |
| Vector search only (HNSW) | 68.5% | 76.0% | 82.1% | 0.0% (0/12) |
| **Hybrid (filters + HNSW)** | **94.2%** | **98.0%** | **0.0%** | **83.3% (10/12)** |

Hybrid retrieval takes a median of 27 ms (p95 43 ms) on a laptop CPU with local MongoDB. Pure vector search ranks well on meaning but ignores budgets: 82% of its results for queries with a budget were over it. Filters alone respect budgets but can't rank by meaning.

**Limitations, stated plainly:**
- These numbers use the rule-based query parser. Set `GEMINI_API_KEY` and run `npm run eval` to measure Gemini parsing, answer groundedness and end-to-end latency, which this run did not cover.
- The query parser vocabulary, the relevance grader and the 0.62 "not in catalog" threshold were all written against this same query set. A held-out query set is the next step.
- The two "nothing fits" misses are the filter relaxation offering alternatives: pink girls' lehengas and skirts for "pink kurta for girls" (there is no pink girls' kurta), and a plain maxi dress for "layered maxi dress".
- The 0.62 threshold has a thin margin: the weakest answerable query scored 0.664, but "wireless bluetooth headphones" scored 0.619.
- The catalog is Myntra's women's section (only 8 men's products), so men's requests are treated as out of catalog. The query set started on an earlier 3,553-product catalog; the 6 queries with no correct product in this one moved to the impossible list unchanged, and 6 new queries cover sarees, lehengas, jackets, sweatshirts, co-ords and dupattas.

Two bugs in the existing smart-search (`routes/search.js`) were fixed along the way. It OR-ed the subcategory with the broad category, so every clothing item matched "kurta". And its audience regex `/men/` also matched "women".

### Run it locally

```bash
# 1. MongoDB
docker run -d --name ecom-nlp-mongo -p 27017:27017 mongo:7

# 2. Config
cp config.env.example config.env        # add GEMINI_API_KEY for written answers

# 3. Products in MongoDB: use your existing data, or load the Myntra demo catalog
npm install
npm run seed:catalog                    # optional: replaces the products collection with data/catalog.json.gz

# 4. Vector index from MongoDB + embedding service (Python 3.12+, uv)
cd embedding-service
uv sync
uv run python build_index.py            # reads MONGODB_URI from config.env; ~30 s for 14,000 products
uv run uvicorn app:app --port 8001      # leave running
cd ..                                   # re-run build_index.py after products change

# 5. Backend
npm start                               # http://localhost:5000

# 6. Storefront (other terminals): see store/README.md
cd store && cp config.env.example config.env && npm install && npm run seed:home && npm start
cd store/client && npm install && REACT_APP_API_URL=http://localhost:4000 npm start

# Or the simple search page instead of the storefront
cd frontend && npm install && npm start

# Evaluation and tests
npm run eval
npm test
```

```bash
curl -X POST http://localhost:5000/api/assistant \
  -H 'Content-Type: application/json' \
  -d '{"question": "blue jeans for women under 1200"}'
```

The response includes `answer`, the cited `products`, `results` (all retrieved products, cited first), `retrieved_ids`, `dropped_ids` (hallucinated ids the guard removed), `relaxed_filters`, `fallback` and `latency_ms`. Send `history` (the last few `{role, content}` turns) and follow-ups like "show cheaper ones" are rewritten into a standalone query first.

### Data

`Fashion Dataset.csv`: 14,330 Myntra listings (name, price, colour, brand, image, rating, description and product attributes such as occasion, fabric and pattern), the same file the VShop ecommerce backend seeds its MongoDB from. `embedding-service/prepare_catalog.py` drops 106 duplicate ids and maps each row onto `models/Product.js`: garment type from the name, colours, occasion from the attributes. Names without a gender word count as women's, since this is Myntra's women's section.

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Setup
Create a `.env` file (copy from `config.env`):
```bash
cp config.env .env
```

Edit `.env` and add your Gemini API key:
```
GEMINI_API_KEY=your_actual_gemini_api_key_here
MONGODB_URI=mongodb://localhost:27017/ecommerce
PORT=5000
```

### 3. Seed Database
```bash
npm run seed
```

### 4. Start Server
```bash
# Development mode (with auto-reload)
npm run dev

# Production mode
npm start
```

## API Endpoints

### Smart Search
```http
POST /api/search/smart-search
Content-Type: application/json

{
  "query": "comfortable running shoes under $100"
}
```

**Response:**
```json
{
  "success": true,
  "originalQuery": "comfortable running shoes under $100",
  "parsedQuery": {
    "category": "footwear",
    "features": ["comfortable"],
    "priceRange": {"min": 0, "max": 100},
    "useCases": ["running"]
  },
  "results": [...],
  "count": 2
}
```

### Get All Products
```http
GET /api/search/all-products
```

### Search by Category
```http
GET /api/search/category/electronics
```

## Example Queries

Try these natural language searches:

- `"comfortable running shoes under $200"`
- `"red dress for wedding party"`
- `"macbook for college student"`
- `"wireless headphones for gym"`
- `"organic skincare for sensitive skin"`
- `"office chair for back support"`
- `"yoga mat for home workout"`
- `"coffee maker for morning routine"`

## Product Categories

The database includes products across these categories:

- **Electronics** (laptops, smartphones, headphones)
- **Footwear** (running shoes, boots)
- **Clothing** (dresses, shirts, sweaters)
- **Home & Living** (furniture, appliances, security)
- **Sports & Fitness** (yoga mats, fitness trackers, tennis rackets)
- **Beauty & Personal Care** (skincare, hair care)
- **Books & Education** (programming, business)
- **Kitchen & Dining** (cookware, appliances)

## How It Works

1. **Query Input**: User sends natural language query
2. **AI Processing**: Gemini AI parses and extracts structured data
3. **Query Building**: System converts AI output to MongoDB query
4. **Search Execution**: Database search with intelligent filtering
5. **Result Ranking**: Products sorted by relevance and ratings

## Technology Stack

- **Node.js** + **Express.js** - Backend framework
- **MongoDB** + **Mongoose** - Database and ODM
- **Google Gemini AI** - Natural language processing
- **CORS** - Cross-origin resource sharing

## Project Structure

```
├── server.js              # Main application entry point
├── models/
│   └── Product.js          # MongoDB product schema
├── services/
│   └── nlp.js             # Gemini AI service
├── routes/
│   └── search.js          # API routes
├── scripts/
│   └── seedData.js        # Database seeding script
├── package.json           # Dependencies and scripts
└── config.env             # Environment variables template
```

## Development

### Adding New Products
Edit `scripts/seedData.js` and add products following the schema:

```javascript
{
  name: "Product Name",
  description: "Detailed description...",
  category: "main-category",
  subcategory: "sub-category",
  price: 99.99,
  brand: "Brand Name",
  features: ["feature1", "feature2"],
  useCases: ["use-case1", "use-case2"],
  occasions: ["occasion1", "occasion2"],
  targetAudience: ["audience1", "audience2"],
  searchKeywords: ["keyword1", "keyword2"]
}
```

### Testing the API
```bash
# Test with curl
curl -X POST http://localhost:5000/api/search/smart-search \
  -H "Content-Type: application/json" \
  -d '{"query": "your search query here"}'

# Or use any API testing tool like Postman
```

## Deployment

The backend is ready for deployment on platforms like:
- Heroku
- Railway
- DigitalOcean
- AWS
- Google Cloud Platform

Make sure to:
1. Set environment variables on your hosting platform
2. Use MongoDB Atlas for production database
3. Configure CORS for your frontend domain

## License

MIT License - feel free to use this project for learning and development!
