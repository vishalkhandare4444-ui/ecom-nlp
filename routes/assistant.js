const express = require('express');
const assistant = require('../services/assistant');

const router = express.Router();

// POST /api/assistant  { question, history?: [{ role, content }], limit?: 8-48 }
router.post('/', async (req, res) => {
  const { question, history, limit } = req.body || {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({
      error: 'question is required',
      example: { question: 'black kurta for women under 1500 for diwali' }
    });
  }
  if (question.length > 500) {
    return res.status(400).json({ error: 'question must be 500 characters or fewer' });
  }
  const turns = Array.isArray(history)
    ? history
        .filter((t) => t && typeof t.content === 'string' && ['user', 'assistant'].includes(t.role))
        .slice(-6)
    : [];

  try {
    res.json(await assistant.ask(question.trim(), turns, { limit }));
  } catch (error) {
    console.error('❌ Assistant error:', error);
    res.status(502).json({
      error: 'The assistant is unavailable right now.',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

module.exports = router;
