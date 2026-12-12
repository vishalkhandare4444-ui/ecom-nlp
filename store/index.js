const cookieParser = require("cookie-parser");
const cors = require("cors");
const express = require("express");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: "./config.env" });


const { show, showAll, showIndex, showByIds, showPage, addProduct, editProduct, removeProduct, reduceItemCount, applyFiltersInMemory } = require('./db/product')
const {showAllUsers, createUser, loginUser, addToCart, removeFromCart, searchUser, addToBuy} = require('./db/user')
const {showAllBuys, createBuy} = require('./db/admin')
const {showSliders,addSlider, removeSlider, editSlider} = require('./db/HomePage/slider')
const {showAnalysis, increaseAnalysisData} = require('./db/Analysis')
const {showcategory, addCategory, editCategory, removeCategory} = require('./db/HomePage/categories')
const { showFilter, buildAndSaveFilter, getFilterDynamic } = require('./db/HomePage/Filter')
const { auth, adminAuth } = require('./middleware/auth')

const EventEmitter = require('events')
const event = new EventEmitter();
event.on('filter searched',(stringData)=>{
    showAnalysis({}).then(res=>{
        let flag = false;
        if(stringData.search){
            flag = true
            res.search[stringData.search] = res.search[stringData.search] ?  res.search[stringData.search]+1: 1;
        }
        if(stringData.category){
            flag = true
            const categoryArray = stringData.category.split(',');
            categoryArray.forEach((val)=>{
                res.category[val] = res.category[val] ?  res.category[val]+1: 1;
            })
        }
        if(stringData.brand){
            flag = true
            const brandArray = stringData.brand.split(',');
            brandArray.forEach((val)=>{
                res.brand[val] = res.brand[val] ?  res.brand[val]+1: 1;
            })
        }
        if(stringData.color){
            flag = true
            const colorArray = stringData.color.split(',');
            colorArray.forEach((val)=>{
                res.color[val] = res.color[val] ?  res.color[val]+1: 1;
            })
        }
        if(flag){
            increaseAnalysisData(res)
        };
    }).catch((e) => console.error('Search analytics failed:', e.message))
});


const app = express();
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());

// Checkout needs a Stripe key; the rest of the store works without one.
const stripe = process.env.STRIPE_PRIVATE_KEY ? require('stripe')(process.env.STRIPE_PRIVATE_KEY) : null
const searchClient = require('./searchClient')

app.get('/search/all/:key',async (req,res)=>{
    const data = show({key:req.params.key})
    res.send(data);
})

app.get('/search/all',async (req,res)=>{
    const data = await showAll({key:{}})
    res.send(data);
})

function normalizeQuery(q) {
    const key = { ...q };
    if (Array.isArray(key.price)) key.price = key.price.slice(0, 2).join(',');
    else if (key.price == null) key.price = '';
    if (Array.isArray(key.category)) key.category = key.category.join(',');
    if (Array.isArray(key.brand)) key.brand = key.brand.join(',');
    if (Array.isArray(key.color)) key.color = key.color.join(',');
    return key;
}

app.get('/search', async (req, res) => {
    const pageNo = req.query.pageNo || 1;
    const limit = req.query.limit || 20;
    const searchTerm = (req.query.search || '').trim();
    const key = normalizeQuery(req.query);
    if (searchTerm) {
        try {
            event.emit('filter searched', req.query);
            const data = await semanticSearch(searchTerm, pageNo, limit, key);
            return res.send(data);
        } catch (e) {
            return res.status(502).send({ error: 'Semantic search failed', message: e.message });
        }
    }
    event.emit('filter searched', req.query);
    const data = await showPage({ key }, pageNo);
    res.send(data);
})

// Search box: hybrid retrieval from the ecom-nlp assistant (MongoDB filters on
// budget, colour, type, audience and occasion + HNSW ranking). The sidebar
// filters still apply on top. Falls back to plain vector search, then to the
// original name/brand match, so search keeps working if a service is down.
async function semanticSearch(q, pageNo = 1, limit = 20, key = {}) {
    const query = (q || '').trim();
    if (!query) return { data: [], pageNo: 1, totalPage: 0 };
    const pageNoInt = Math.max(1, parseInt(pageNo) || 1);
    const limitInt = Math.min(50, Math.max(1, parseInt(limit) || 20));
    const hasFilters = key.price || key.category || key.brand || key.color;

    let ids = [];
    let answer = '';
    let engine = 'hybrid';
    try {
        const result = await searchClient.ask(query, 48);
        ids = result.productIds;
        answer = result.fallback ? '' : result.answer;
    } catch (e) {
        console.error('Hybrid search unavailable, using vector search:', e.message);
        try {
            ids = (await searchClient.search(query.toLowerCase(), 48)).map((x) => x.productId);
            engine = 'vector';
        } catch (e2) {
            console.error('Vector search unavailable, using name match:', e2.message);
            const page = await showPage({ key: { ...key, search: query } }, pageNoInt);
            return { ...page, engine: 'keyword' };
        }
    }

    const rank = new Map(ids.map((id, i) => [id, i]));
    let products = await showByIds(ids);
    if (hasFilters) products = applyFiltersInMemory(products, key);
    products.sort((a, b) => rank.get(a._id.toString()) - rank.get(b._id.toString()));
    const total = products.length;
    const start = (pageNoInt - 1) * limitInt;
    const data = products.slice(start, start + limitInt).map((p) => (p.toObject ? p.toObject() : { ...p }));
    return { data, pageNo: pageNoInt, totalPage: total, answer, engine };
}

app.get('/search/semantic', async (req, res) => {
    try {
        const out = await semanticSearch(req.query.q, req.query.pageNo, req.query.limit);
        res.send(out);
    } catch (e) {
        res.status(502).send({ error: 'Semantic search failed', message: e.message });
    }
})

// The vector index is built offline from MongoDB (embedding-service/build_index.py
// in the parent folder). This only rebuilds the sidebar filter data.
app.post('/search/reindex', async (req, res) => {
    try {
        await buildAndSaveFilter();
        res.send({ ok: true, note: 'Filters rebuilt. To refresh the vector index, run `uv run python build_index.py` in embedding-service/ and restart it.' });
    } catch (e) {
        res.status(500).send({ error: 'Filter rebuild failed', message: e.message });
    }
})

app.get('/product/:id', async (req, res) => {
    const data = await showIndex(req.params.id);
    res.send(data);
})

// Similar products: embedding similarity + optional preference memory (personalizes via semantic query)
app.get('/product/:id/similar', async (req, res) => {
    try {
        const product = await showIndex(req.params.id);
        if (!product) return res.status(404).send({ error: 'Product not found' });
        const preference = (req.query.preference || req.query.memory || '').trim();
        const text = [product.name, product.brand, product.description].filter(Boolean).join(' ');
        const q = preference ? `${preference} ${text}` : text;
        const results = await searchClient.search(q, 21);
        const ids = (results || []).map((x) => x.productId).filter((id) => id !== product._id.toString()).slice(0, 20);
        const products = await showByIds(ids);
        const byId = new Map(products.map((p) => [p._id.toString(), p]));
        const data = ids.map((id) => byId.get(id)).filter(Boolean).map((p) => (p.toObject ? p.toObject() : { ...p }));
        res.send(data);
    } catch (e) {
        res.status(502).send({ error: 'Similar products failed', message: e.message });
    }
})

app.get('/users', auth, adminAuth, async (req, res) => {
    const data = await showAllUsers();
    res.send(data);
})

const cookieOpts = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

app.post("/users/create", async (req, res) => {
  const result = await createUser(req.body);
  if (result.status === 1 && result.token) {
    res.cookie("token", result.token, cookieOpts);
    res.json({ status: 1, msg: result.msg, data: result.data });
  } else res.json(result);
});

app.post("/users/login", async (req, res) => {
  const result = await loginUser(req.body);
  if (result.status === 1 && result.token) {
    res.cookie("token", result.token, cookieOpts);
    res.json({ status: 1, msg: result.msg, data: result.data });
  } else res.json(result);
});

app.get("/auth/me", auth, async (req, res) => {
  res.json({ status: 1, data: { _id: req.user._id, name: req.user.name } });
});

app.post("/auth/logout", (req, res) => {
  res.clearCookie("token", { httpOnly: true, path: "/" });
  res.json({ status: 1, msg: "Logged out" });
});

app.get('/user/:id', auth, async (req, res) => {
    if (req.user._id !== req.params.id) return res.status(403).json({ status: 0, msg: "Forbidden" });
    res.send(await searchUser(req.params.id));
})

app.get('/cart/add', auth, async (req, res) => {
    const data = await addToCart({ ...req.query, userId: req.user._id });
    res.send({ data, status: 1 });
});

app.get('/cart/remove', auth, async (req, res) => {
    const data = await removeFromCart({ ...req.query, userId: req.user._id });
    res.send({ data, status: 1 });
});

app.get('/data/slider',async(req,res)=>{
    const data = await showSliders(req.query)
    res.send(data);
    showAnalysis({}).then(res=>{
        res.visited= res?.visited ? res.visited +1 : 1;
        increaseAnalysisData(res);
    }).catch((e) => console.error('Visit analytics failed:', e.message))
});

app.post('/data/slider/add', auth, adminAuth, async (req, res) => {
    const data = await addSlider(req.body);
    res.send(data);
});

app.post('/data/slider/edit', auth, adminAuth, async (req, res) => {
    const data = await editSlider(req.body);
    res.send(data);
});

app.post('/data/slider/remove', auth, adminAuth, async (req, res) => {
    const data = await removeSlider(req.body);
    res.send(data);
});

app.get('/data/category',async(req,res)=>{
    const data = await showcategory(req.query)
    res.send(data);
});

app.get('/buy/product/:id',async(req,res)=>{
    res.send( await reduceItemCount({_id: req.params.id}));
    res.send(data);
});

app.post('/data/category/add', auth, adminAuth, async (req, res) => {
    const data = await addCategory(req.body);
    res.send(data);
});

app.post('/data/category/edit', auth, adminAuth, async (req, res) => {
    const data = await editCategory(req.body);
    res.send(data);
});

app.post('/data/category/remove', auth, adminAuth, async (req, res) => {
    const data = await removeCategory(req.body);
    res.send(data);
});

// Products added or edited in the admin panel reach the vector index on the next
// build_index.py run; deleted ones are skipped at once because search looks
// products up by id.
function indexProducts(products) {
    if (products.length) console.log(`${products.length} product(s) changed: re-run embedding-service/build_index.py to include them in search`);
}

function deleteFromIndex() {}

app.post('/data/product/add', auth, adminAuth, async (req, res) => {
    const data = await addProduct(req.body);
    res.send(data);
    if (data.status === 1 && data.doc) {
        indexProducts([data.doc]);
    }
});

app.post('/data/product/edit', auth, adminAuth, async (req, res) => {
    const data = await editProduct(req.body);
    res.send(data);
    if (data.status === 1 && req.body._id) {
        indexProducts([{ _id: req.body._id, name: req.body.name, brand: req.body.brand, description: req.body.description }]);
    }
});

app.post('/data/product/remove', auth, adminAuth, async (req, res) => {
    const data = await removeProduct(req.body);
    res.send(data);
    if (data.status === 1 && req.body._id) {
        deleteFromIndex([req.body._id]);
    }
});

app.get('/data/analysis/', auth, adminAuth, async (req, res) => {
    const data = await showAnalysis({});
    res.send(data);
});

const emptyFilterResponse = () => ({ checkBoxesData: {}, priceRange: [0, 20000] });

app.get('/data/filter', async (req, res) => {
    try {
        const key = normalizeQuery(req.query);
        const raw = await getFilterDynamic(key);
        if (!raw) {
            const built = await buildAndSaveFilter();
            return res.json(built || emptyFilterResponse());
        }
        const data = raw;
        const payload = {
            checkBoxesData: data.checkBoxesData ?? {},
            priceRange: Array.isArray(data.priceRange) && data.priceRange.length >= 2 ? data.priceRange : [0, 20000],
        };
        res.json(payload);
    } catch (e) {
        res.status(500).json(emptyFilterResponse());
    }
});

app.post('/data/filter/rebuild', async (req, res) => {
    try {
        const payload = await buildAndSaveFilter();
        res.send(payload ? { ok: true } : { ok: false });
    } catch (e) {
        res.status(500).send({ error: e.message });
    }
});

app.get('/buy/all', auth, adminAuth, async (req, res) => {
    const data = await showAllBuys(req.query);
    res.send(data);
});

app.get('/buy/balance', auth, adminAuth, async (req, res) => {
    if (!stripe) return res.send({ error: 'Stripe is not configured (set STRIPE_PRIVATE_KEY)' });
    res.send(await stripe.balance.retrieve());
});

app.post('/buy/add', auth, async (req, res) => {
    createBuy(req.body);
    const data = await addToBuy({ ...req.body, userId: req.user._id });
    res.send(data);
});

app.post('/buy/checkout',async(req,res)=>{
    if (!stripe) return res.send({ error: 'Checkout is not configured (set STRIPE_PRIVATE_KEY)' });
    try {
        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            mode: 'payment',
            line_items: req.body.items.map(item=>{
                return {
                    price_data: {
                        currency: 'inr',
                        product_data:{name: item.name},
                        unit_amount: item.price*100,
                    },
                    quantity: item.quantity,
                }
            }),
            success_url: `${process.env.SERVER_URL}`,
            cancel_url:  `${process.env.SERVER_URL}`,
        })
        res.send({url:session.url })
    }catch(e){
        res.send({error: e.msg})
    }
})
if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging' || process.env.NODE_ENV !== 'staging') {
    app.use(express.static('client/build'));
    app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname + '/client/build/index.html'));    
    });
}



const PORT = process.env.PORT || 4000
app.listen(PORT)
