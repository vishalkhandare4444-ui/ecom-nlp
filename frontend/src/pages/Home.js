import React, { useState, useEffect } from 'react';
import ProductList from '../components/ProductList';
import SearchBar from '../components/SearchBar';
import { searchAPI } from '../services/api';
import './Home.css';

// Shows "[<product id>]" citations in the assistant's answer as product names.
const renderAnswer = (answer, products) => {
  const byId = new Map(products.map((p) => [p.id, p]));
  return answer.split(/(\[[A-Za-z0-9_-]{4,}\])/g).map((part, i) => {
    const match = part.match(/^\[([A-Za-z0-9_-]{4,})\]$/);
    return match && byId.has(match[1])
      ? <strong key={i}>{byId.get(match[1]).name}</strong>
      : <React.Fragment key={i}>{part}</React.Fragment>;
  });
};

const Home = ({ onProductClick }) => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState(null);

  // Load all products when component mounts
  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    try {
      setLoading(true);
      const response = await searchAPI.getAllProducts();
      setProducts(response.results);
    } catch (error) {
      console.error('Error loading products:', error);
    } finally {
      setLoading(false);
    }
  };

  // Search with the RAG assistant (hybrid retrieval + grounded answer). If it
  // is unavailable, fall back to the original smart search.
  const handleSearch = async (query) => {
    try {
      setLoading(true);
      setAnswer(null);
      const response = await searchAPI.askAssistant(query);
      if (!Array.isArray(response.results)) throw new Error(response.error || 'assistant unavailable');
      setProducts(response.results);
      setAnswer(response.fallback ? null : { text: response.answer, products: response.products || [] });
    } catch (error) {
      console.error('Assistant search failed, using smart search:', error);
      try {
        const response = await searchAPI.smartSearch(query);
        setProducts(response.results);
      } catch (fallbackError) {
        console.error('Search error:', fallbackError);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="home">
      <div className="container">
        <br></br>
        <SearchBar onSearch={handleSearch} />
        {answer && !loading && (
          <div className="assistant-answer">{renderAnswer(answer.text, answer.products)}</div>
        )}
        <ProductList products={products} loading={loading} onProductClick={onProductClick} />
      </div>
    </div>
  );
};

export default Home;
