const { GoogleGenerativeAI } = require('@google/generative-ai');
const vocab = require('./queryVocabulary');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

class NLPService {
  constructor() {
    this.enabled = Boolean(process.env.GEMINI_API_KEY);
    if (this.enabled) {
      this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      this.model = this.genAI.getGenerativeModel({ model: GEMINI_MODEL });
    }
  }

  async parseQuery(userQuery) {
    if (!this.enabled) {
      return this.fallbackParse(userQuery);
    }

    const prompt = `
      You are an e-commerce search query analyzer. Analyze the following search query and extract structured information.
      
      Query: "${userQuery}"
      
      Extract and return ONLY valid JSON in this exact format (no extra text):
      {
        "category": "main product category (electronics, clothing, footwear, home, books, sports, beauty, etc.) or empty string",
        "subcategory": "specific subcategory if mentioned or empty string",
        "features": ["array of product features mentioned like comfortable, waterproof, wireless, etc."],
        "priceRange": {"min": 0, "max": 0},
        "brand": "specific brand name mentioned or empty string",
        "useCases": ["how the product will be used like running, work, gaming, etc."],
        "occasions": ["when it will be used like party, wedding, gym, office, etc."],
        "targetAudience": ["who it's for like men, women, kids, professionals, etc."],
        "keywords": ["important search terms from the query"],
        "intent": "buy"
      }
      
      Examples:
      Query: "comfortable running shoes under $100"
      Response: {"category": "footwear", "subcategory": "running-shoes", "features": ["comfortable"], "priceRange": {"min": 0, "max": 100}, "brand": "", "useCases": ["running"], "occasions": ["sports"], "targetAudience": [], "keywords": ["comfortable", "running", "shoes"], "intent": "buy"}
      
      Query: "red dress for wedding party"
      Response: {"category": "clothing", "subcategory": "dress", "features": ["red"], "priceRange": {"min": 0, "max": 0}, "brand": "", "useCases": ["party"], "occasions": ["wedding", "party"], "targetAudience": ["women"], "keywords": ["red", "dress", "wedding", "party"], "intent": "buy"}
      
      Query: "macbook for college student"
      Response: {"category": "electronics", "subcategory": "laptop", "features": [], "priceRange": {"min": 0, "max": 0}, "brand": "apple", "useCases": ["study", "college"], "occasions": ["education"], "targetAudience": ["students"], "keywords": ["macbook", "college", "student"], "intent": "buy"}

      Query: "black kurta for women under ₹1500 for diwali"
      Response: {"category": "clothing", "subcategory": "kurta", "features": ["black"], "priceRange": {"min": 0, "max": 1500}, "brand": "", "useCases": [], "occasions": ["festive"], "targetAudience": ["women"], "keywords": ["black", "kurta", "women", "diwali"], "intent": "buy"}

      Prices are plain numbers in the store's currency (rupees); ignore currency symbols.
      Put colours in "features".
    `;

    try {
      const result = await this.model.generateContent(prompt);
      let response = result.response.text().trim();
      
      // Clean response to extract JSON
      response = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      
      // Remove any extra text before or after JSON
      const jsonStart = response.indexOf('{');
      const jsonEnd = response.lastIndexOf('}') + 1;
      
      if (jsonStart !== -1 && jsonEnd !== -1) {
        response = response.substring(jsonStart, jsonEnd);
      }
      
      const parsed = JSON.parse(response);
      
      // Validate and clean the parsed data
      return this.validateParsedQuery(parsed);
      
    } catch (error) {
      console.error('NLP parsing error:', error);
      console.log('Falling back to basic parsing...');
      return this.fallbackParse(userQuery);
    }
  }

  validateParsedQuery(parsed) {
    return {
      category: parsed.category || "",
      subcategory: parsed.subcategory || "",
      features: Array.isArray(parsed.features) ? parsed.features : [],
      priceRange: {
        min: parsed.priceRange?.min || 0,
        max: parsed.priceRange?.max || 0
      },
      brand: parsed.brand || "",
      useCases: Array.isArray(parsed.useCases) ? parsed.useCases : [],
      occasions: Array.isArray(parsed.occasions) ? parsed.occasions : [],
      targetAudience: Array.isArray(parsed.targetAudience) ? parsed.targetAudience : [],
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
      intent: parsed.intent || "buy",
      parser: 'gemini'
    };
  }

  // Rule-based parser: used when no Gemini key is configured or Gemini fails.
  fallbackParse(query) {
    const low = query.toLowerCase();
    const words = low.split(/\s+/).filter(word => word.length > 2);
    const amount = (text) => parseInt(text.replace(/,/g, ''), 10);

    const priceRange = { min: 0, max: 0 };
    const between = low.match(/between\s*(?:rs\.?|inr|₹|\$)?\s*(\d[\d,]*)\s*(?:and|-|to)\s*(?:rs\.?|inr|₹|\$)?\s*(\d[\d,]*)/);
    const under = low.match(/(?:under|below|less than|within|up ?to|max(?:imum)?|budget(?: of)?|<)\s*(?:rs\.?|inr|₹|\$)?\s*(\d[\d,]*)/);
    const over = low.match(/(?:over|above|more than|min(?:imum)?|>)\s*(?:rs\.?|inr|₹|\$)?\s*(\d[\d,]*)/);
    if (between) {
      priceRange.min = amount(between[1]);
      priceRange.max = amount(between[2]);
    } else {
      if (under) priceRange.max = amount(under[1]);
      if (over) priceRange.min = amount(over[1]);
    }

    const commonBrands = ['nike', 'adidas', 'h&m', 'zara', 'biba', 'libas', 'vero moda', 'mango', 'levis', 'roadster', 'anouk', 'sassafras'];
    const brand = commonBrands.find(b => vocab.wordMatch(low, b)) || '';
    const garment = vocab.GARMENT_TYPES.find(type => vocab.wordMatch(low, type) || vocab.wordMatch(low, `${type}s`)) || '';

    return {
      category: garment ? 'clothing' : '',
      subcategory: garment,
      features: vocab.coloursIn([low]),
      priceRange,
      brand,
      useCases: [],
      occasions: vocab.normaliseOccasions([low]),
      targetAudience: vocab.normaliseAudience([low]),
      keywords: words,
      intent: 'buy',
      parser: 'rules'
    };
  }
}

module.exports = new NLPService();
