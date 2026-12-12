// Unit tests for the RAG pieces that need no database, embedding service or Gemini key.
// Run: npm test
delete process.env.GEMINI_API_KEY;

const test = require('node:test');
const assert = require('node:assert/strict');
const nlp = require('../services/nlp');
const { applyGroundednessGuard, citedIds } = require('../services/assistant');
const { constraintsFrom, mongoFilter } = require('../services/retrieval');
const { buildAnswerPrompt } = require('../services/ragPrompt');
const vocab = require('../services/queryVocabulary');
const { buildSearchQuery } = require('../routes/search');

test('rule-based parser extracts budget, audience, colour, occasion and type', () => {
  const parsed = nlp.fallbackParse('Black kurta for women under ₹1,500 for Diwali');
  assert.equal(parsed.parser, 'rules');
  assert.equal(parsed.priceRange.max, 1500);
  assert.deepEqual(parsed.targetAudience, ['women']);
  assert.deepEqual(parsed.features, ['black']);
  assert.deepEqual(parsed.occasions, ['festive']);
  assert.equal(parsed.subcategory, 'kurta');
});

test('"men" is not read out of "women"', () => {
  assert.deepEqual(nlp.fallbackParse('jeans for women').targetAudience, ['women']);
  assert.deepEqual(nlp.fallbackParse("men's white kurta").targetAudience, ['men']);
});

test('price ranges: between, over', () => {
  assert.deepEqual(nlp.fallbackParse('kurta between 2000 and 3000').priceRange, { min: 2000, max: 3000 });
  assert.deepEqual(nlp.fallbackParse('dress above rs 999').priceRange, { min: 999, max: 0 });
});

test('garment stems match catalog names in either number', () => {
  assert.equal(vocab.garmentStem('Dresses'), 'dress');
  assert.equal(vocab.garmentStem('jeans'), 'jeans');
  assert.equal(vocab.garmentStem('Straight Kurta'), 'kurta');
  assert.equal(vocab.garmentStem('clothing'), '');
});

test('hybrid filter keeps budget, audience and colour as hard constraints', () => {
  const c = constraintsFrom(nlp.fallbackParse('blue jeans for women under 1200'));
  const filter = mongoFilter(c);
  const clauses = filter.$and;
  assert.ok(clauses.some((x) => x.price && x.price.$lte === 1200));
  assert.ok(clauses.some((x) => x.targetAudience && x.targetAudience.$in.includes('women')));
  assert.ok(clauses.some((x) => x.$or && x.$or.some((o) => o.features === 'blue')));
  const relaxed = mongoFilter(c, { dropGarment: true, dropOccasion: true });
  assert.ok(relaxed.$and.some((x) => x.price), 'budget survives relaxation');
});

test('groundedness guard drops ids that were not retrieved', () => {
  const answer = 'Try [111111] for the festival, or [999999] which is cheaper.';
  const guarded = applyGroundednessGuard(answer, ['111111', '222222']);
  assert.deepEqual(guarded.cited, ['111111', '999999']);
  assert.deepEqual(guarded.kept, ['111111']);
  assert.deepEqual(guarded.dropped, ['999999']);
  assert.ok(!guarded.answer.includes('999999'));
});

test('citations are deduplicated', () => {
  assert.deepEqual(citedIds('[123456] and again [123456]'), ['123456']);
});

test('answer prompt lists every retrieved product with its id and price', () => {
  const prompt = buildAnswerPrompt('red top', [
    { id: '42424242', name: 'Red Top', brand: 'X', price: 799, category: 'tops', description: 'Cotton top', features: ['red'] }
  ]);
  assert.match(prompt, /\[42424242\] Red Top \| X \| ₹799/);
  assert.match(prompt, /ONLY the products listed below/);
});

test('smart-search: a specific subcategory is not OR-ed with the broad category', () => {
  const query = buildSearchQuery({ category: 'clothing', subcategory: 'kurta', features: [], priceRange: { min: 0, max: 0 },
    brand: '', useCases: [], occasions: [], targetAudience: ['men'], keywords: [] });
  const text = JSON.stringify(query, (k, v) => (v instanceof RegExp ? v.toString() : v));
  assert.ok(!text.includes('clothing'));
  assert.ok(text.includes('\\\\bmen\\\\b'));
});
