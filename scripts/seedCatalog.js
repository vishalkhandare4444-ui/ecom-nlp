// Load data/catalog.json (3,500+ real Myntra products, built by
// embedding-service/prepare_catalog.py) into MongoDB.
//
// Usage: npm run seed:catalog
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', 'config.env') });
const Product = require('../models/Product');

const catalog = require('../data/catalog.json');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Product.deleteMany({});
  await Product.syncIndexes();
  const docs = catalog.map(({ source, ...p }) => ({ ...p, source, rating: 0, reviewCount: 0 }));
  const inserted = await Product.insertMany(docs, { ordered: false });
  console.log(`✅ Inserted ${inserted.length} catalog products`);
  await mongoose.connection.close();
}

main().catch(async (error) => {
  console.error('❌ Catalog seed failed:', error.message);
  await mongoose.connection.close();
  process.exit(1);
});
