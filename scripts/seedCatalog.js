// Load data/catalog.json.gz (14,000+ Myntra products, built by
// embedding-service/prepare_catalog.py) into MongoDB. Replaces the products
// collection; re-run embedding-service/build_index.py afterwards.
//
// Usage: npm run seed:catalog
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', 'config.env') });
const Product = require('../models/Product');

const CATALOG = path.join(__dirname, '..', 'data', 'catalog.json.gz');

async function main() {
  const catalog = JSON.parse(zlib.gunzipSync(fs.readFileSync(CATALOG)).toString('utf8'));
  await mongoose.connect(process.env.MONGODB_URI);
  await Product.deleteMany({});
  await Product.syncIndexes();
  // images/items are what the VShop storefront (store/) reads.
  const docs = catalog.map((p) => ({ ...p, images: p.imageUrl ? [p.imageUrl] : [], items: 10 }));
  const inserted = await Product.insertMany(docs, { ordered: false });
  console.log(`✅ Inserted ${inserted.length} catalog products`);
  await mongoose.connection.close();
}

main().catch(async (error) => {
  console.error('❌ Catalog seed failed:', error.message);
  await mongoose.connection.close();
  process.exit(1);
});
