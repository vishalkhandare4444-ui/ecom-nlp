import React, { useEffect, useRef, useState } from 'react';
import { searchAPI } from '../services/api';
import './ShoppingAssistant.css';

const SUGGESTIONS = [
  'Black kurta for women under ₹1500 for Diwali',
  'Blue jeans for women under 1200',
  'Something comfy for a weekend brunch'
];

// Renders "[12345]" citations as the product names they point to.
function renderAnswer(answer, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  return answer.split(/(\[[A-Za-z0-9_-]{4,}\])/g).map((part, i) => {
    const match = part.match(/^\[([A-Za-z0-9_-]{4,})\]$/);
    if (match && byId.has(match[1])) {
      return <strong key={i}>{byId.get(match[1]).name}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

const ShoppingAssistant = ({ onProductClick }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, loading]);

  const send = async (text) => {
    const question = text.trim();
    if (!question || loading) return;
    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: question }]);
    setInput('');
    setLoading(true);
    try {
      const data = await searchAPI.askAssistant(question, history);
      if (data.error) throw new Error(data.error);
      setMessages((prev) => [...prev, { role: 'assistant', text: data.answer, products: data.products || [] }]);
    } catch (error) {
      setMessages((prev) => [...prev, { role: 'assistant', text: 'Sorry, the assistant is unavailable right now. Please try again.', products: [] }]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <button className="assistant-launcher" onClick={() => setOpen(true)} aria-label="Open shopping assistant">
        💬 Ask the assistant
      </button>
    );
  }

  return (
    <aside className="assistant-panel" aria-label="Shopping assistant">
      <header className="assistant-header">
        <span>Shopping assistant</span>
        <button onClick={() => setOpen(false)} aria-label="Close assistant">×</button>
      </header>

      <div className="assistant-messages" ref={listRef}>
        {messages.length === 0 && (
          <div className="assistant-empty">
            <p>Describe what you're looking for: budget, colour, occasion, who it's for.</p>
            {SUGGESTIONS.map((s) => (
              <button key={s} className="assistant-suggestion" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`assistant-message ${m.role}`}>
            <div className="assistant-bubble">
              {m.role === 'assistant' ? renderAnswer(m.text, m.products || []) : m.text}
            </div>
            {m.products && m.products.length > 0 && (
              <div className="assistant-products">
                {m.products.map((p) => (
                  <button key={p.id} className="assistant-product" onClick={() => onProductClick && onProductClick(p)}>
                    <span className="assistant-product-name">{p.name}</span>
                    <span className="assistant-product-meta">{p.brand} · ₹{p.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && <div className="assistant-message assistant"><div className="assistant-bubble typing">Finding products…</div></div>}
      </div>

      <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. wedding kurta under 2000"
          maxLength={500}
          aria-label="Ask the shopping assistant"
        />
        <button type="submit" disabled={loading || !input.trim()}>Send</button>
      </form>
    </aside>
  );
};

export default ShoppingAssistant;
