// Shared vocabulary for turning shopping queries into structured filters.
// Used by the rule-based parser (no Gemini key, or Gemini failed) and by the
// hybrid retrieval filters. Kept in step with embedding-service/prepare_catalog.py.

const COLOURS = [
  'off white', 'black', 'white', 'blue', 'navy', 'red', 'maroon', 'pink', 'green', 'olive',
  'yellow', 'mustard', 'orange', 'peach', 'purple', 'lavender', 'grey', 'beige', 'brown',
  'cream', 'gold', 'silver', 'teal', 'turquoise', 'magenta', 'rust', 'coral', 'khaki',
  'burgundy', 'multi'
];

const AUDIENCE_WORDS = {
  women: ['women', 'woman', 'womens', "women's", 'ladies', 'lady', 'female', 'her', 'wife', 'mom', 'mother'],
  men: ['men', 'man', 'mens', "men's", 'male', 'gents', 'him', 'husband', 'dad', 'father'],
  girls: ['girl', 'girls', 'daughter'],
  boys: ['boy', 'boys', 'son']
};

const OCCASION_WORDS = {
  festive: ['festive', 'festival', 'wedding', 'diwali', 'puja', 'eid', 'sangeet', 'haldi'],
  party: ['party', 'partywear', 'cocktail'],
  casual: ['casual', 'weekend', 'brunch'],
  daily: ['daily', 'everyday'],
  ethnic: ['ethnic', 'traditional'],
  work: ['work', 'office', 'workwear'],
  formal: ['formal'],
  sports: ['gym', 'workout', 'sports', 'running', 'yoga'],
  lounge: ['lounge', 'loungewear', 'home wear']
};

// Garment types, longest first so "kurta set" wins over "kurta".
const GARMENT_TYPES = [
  'kurta set', 'co-ord', 'co ord', 't-shirt', 'jumpsuit', 'palazzo', 'dupatta', 'lehenga',
  'trouser', 'legging', 'sweater', 'jacket', 'blazer', 'skirt', 'shorts', 'tunic', 'kurti',
  'kurta', 'dress', 'saree', 'shirt', 'jeans', 'top'
];

const GENERIC_CATEGORIES = ['', 'clothing', 'clothes', 'apparel', 'fashion', 'wear', 'outfit'];

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordMatch(text, word) {
  return new RegExp(`(^|[^a-z])${escapeRegex(word)}([^a-z]|$)`, 'i').test(text);
}

// Reduce "dresses" / "kurtas" / "jeans" / "Straight Kurta" to a stem that also
// matches catalog names and subcategories in either number.
function garmentStem(text) {
  const low = (text || '').toLowerCase().trim();
  if (!low || GENERIC_CATEGORIES.includes(low)) return '';
  const known = GARMENT_TYPES.find((type) => low.includes(type));
  if (known) return known === 'co ord' ? 'co-ord' : known;
  if (low.endsWith('sses')) return low.slice(0, -2);
  if (low.endsWith('s') && !low.endsWith('ss') && low.length > 3) return low.slice(0, -1);
  return low;
}

function normaliseAudience(values) {
  const out = new Set();
  for (const value of values || []) {
    const low = String(value).toLowerCase();
    for (const [canonical, words] of Object.entries(AUDIENCE_WORDS)) {
      if (words.some((w) => wordMatch(low, w))) out.add(canonical);
    }
    if (/\bkids?\b|\bchildren\b/.test(low)) { out.add('girls'); out.add('boys'); }
  }
  return [...out];
}

function normaliseOccasions(values) {
  const out = new Set();
  for (const value of values || []) {
    const low = String(value).toLowerCase();
    for (const [canonical, words] of Object.entries(OCCASION_WORDS)) {
      if (canonical === low || words.some((w) => wordMatch(low, w))) out.add(canonical);
    }
  }
  return [...out];
}

function coloursIn(values) {
  const text = (values || []).join(' ').toLowerCase();
  const found = COLOURS.filter((c) => wordMatch(text, c));
  // "off white" already covers "white".
  return found.includes('off white') ? found.filter((c) => c !== 'white') : found;
}

module.exports = {
  COLOURS, AUDIENCE_WORDS, OCCASION_WORDS, GARMENT_TYPES,
  escapeRegex, wordMatch, garmentStem, normaliseAudience, normaliseOccasions, coloursIn
};
