// Fill the home page slider and "TRENDING" tiles with real catalog products.
// Each tile links to a search, so it runs through the hybrid search.
//
// Usage (after `npm run seed:catalog` in the parent folder): npm run seed:home
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '..', 'config.env') });

const Slider = mongoose.model('slider', new mongoose.Schema({ title: String, discount: String, imgUrl: String, link: String }));
const Category = mongoose.model('category', new mongoose.Schema({ title: String, imgUrl: String, link: String }));
const products = mongoose.connection.collection('products');

const SLIDES = [
  { title: 'Wedding season lehengas', search: 'lehenga for a wedding', subcategory: 'lehenga' },
  { title: 'Banarasi silk sarees', search: 'banarasi silk saree', subcategory: 'saree' },
  { title: 'Festive kurta sets', search: 'festive kurta set', subcategory: 'kurta set' },
];
const TILES = [
  { title: 'Kurtas', search: 'kurta', subcategory: 'kurta' },
  { title: 'Sarees', search: 'saree', subcategory: 'saree' },
  { title: 'Jeans', search: 'jeans', subcategory: 'jeans' },
  { title: 'Tops', search: 'top', subcategory: 'top' },
  { title: 'Jackets', search: 'jacket', subcategory: 'jacket' },
  { title: 'Co-ords', search: 'co-ord set', subcategory: 'co-ords' },
];

// The best-reviewed product of a type that has an image.
async function imageFor(subcategory) {
  const product = await products.findOne(
    { subcategory, imageUrl: { $ne: '' }, reviewCount: { $gte: 50 } },
    { sort: { rating: -1, reviewCount: -1 }, projection: { imageUrl: 1 } }
  );
  return product ? product.imageUrl : '';
}

async function main() {
  await mongoose.connect(process.env.DATABASE);
  const link = (search) => `search=${encodeURIComponent(search)}`;
  await Slider.deleteMany({});
  for (const s of SLIDES) await Slider.create({ title: s.title, imgUrl: await imageFor(s.subcategory), link: link(s.search) });
  await Category.deleteMany({});
  for (const t of TILES) await Category.create({ title: t.title, imgUrl: await imageFor(t.subcategory), link: link(t.search) });
  console.log(`Seeded ${SLIDES.length} slides and ${TILES.length} category tiles`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Home page seed failed:', error.message);
  await mongoose.disconnect();
  process.exit(1);
});
