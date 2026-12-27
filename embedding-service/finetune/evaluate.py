"""Vector-only retrieval on eval/queries.json, without MongoDB: the same catalog file, the same relevance rules as
eval/relevance.js, and exact cosine search instead of HNSW. Used to compare the embedding model before and after
fine-tuning; eval/rag_eval.js stays the end-to-end measurement."""

import gzip
import json
import re
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
K = 8


def load_catalog() -> list[dict]:
    with gzip.open(ROOT / "data" / "catalog.json.gz", "rt") as f:
        return json.load(f)


def load_queries() -> list[dict]:
    return json.loads((ROOT / "eval" / "queries.json").read_text())["queries"]


def has_word(text: str, word: str) -> bool:
    return re.search(rf"(^|[^a-z]){re.escape(word)}([^a-z]|$)", text, re.I) is not None


def is_relevant(p: dict, c: dict) -> bool:
    """A port of eval/relevance.js."""
    title = f"{p['name']} {p.get('subcategory') or ''}".lower()
    text = f"{title} {p.get('description') or ''}".lower()
    return not (
        (c.get("type") and c["type"] not in title)
        or (c.get("audience") and c["audience"] not in (p.get("targetAudience") or []))
        or (c.get("colour") and c["colour"] not in (p.get("features") or []) and not has_word(p["name"], c["colour"]))
        or (c.get("max_price") and p["price"] > c["max_price"])
        or (c.get("min_price") and p["price"] < c["min_price"])
        or (c.get("occasion") and c["occasion"] not in (p.get("occasions") or []))
        or (c.get("keywords") and not all(k in text for k in c["keywords"]))
        or (c.get("any_keywords") and not any(k in text for k in c["any_keywords"])))


def score(query_vectors: np.ndarray, product_vectors: np.ndarray, queries: list[dict], catalog: list[dict]) -> dict:
    """Precision@8 as rag_eval.js counts it (out of min(8, relevant products)), overall and for the queries with and
    without a price limit: no embedding can follow a price limit, because prices aren't in the embedded text."""
    rows = []
    for q, v in zip(queries, query_vectors, strict=True):
        relevant = np.array([is_relevant(p, q["criteria"]) for p in catalog])
        top = np.argsort(-(product_vectors @ v))[:K]
        rows.append((relevant[top].sum() / min(K, relevant.sum()), float(relevant[top[0]]),
                     bool(q["criteria"].get("max_price") or q["criteria"].get("min_price"))))
    p, hit, priced = (np.array(x) for x in zip(*rows, strict=True))
    return {"precision_at_8": float(p.mean()), "hit_at_1": float(hit.mean()),
            "precision_no_price": float(p[~priced].mean()), "precision_with_price": float(p[priced].mean()) if priced.any() else None,
            "queries_with_price": int(priced.sum()), "per_query": [float(x) for x in p]}
