"""Shared embedding + HNSW index helpers for the build script and the API."""

import json
import os
from pathlib import Path

import hnswlib
import numpy as np
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer

SERVICE_DIR = Path(__file__).resolve().parent
# Same config file as the Node backend, so both read the same MongoDB.
load_dotenv(SERVICE_DIR.parent / "config.env")
INDEX_DIR = Path(os.environ.get("INDEX_DIR", SERVICE_DIR / "index"))

MODEL_NAME = os.environ.get("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5")
# BGE models retrieve better when the query (not the document) carries this instruction.
QUERY_PREFIX = (
    "Represent this sentence for searching relevant passages: " if "bge" in MODEL_NAME.lower() else ""
)

# HNSW parameters: M = graph degree, EF_CONSTRUCTION = build-time beam width,
# EF_SEARCH = query-time beam width (higher = better recall, slower).
HNSW_M = int(os.environ.get("HNSW_M", 16))
HNSW_EF_CONSTRUCTION = int(os.environ.get("HNSW_EF_CONSTRUCTION", 200))
HNSW_EF_SEARCH = int(os.environ.get("HNSW_EF_SEARCH", 64))


def product_text(p: dict) -> str:
    """The text that represents a product in vector space. Price stays out:
    price constraints are applied as hard filters, not by similarity."""
    parts = [
        p["name"],
        f"Brand: {p['brand']}",
        f"Type: {p['subcategory']}" if p.get("subcategory") else "",
        f"For: {', '.join(p['targetAudience'])}" if p.get("targetAudience") else "",
        f"Occasion: {', '.join(p['occasions'])}" if p.get("occasions") else "",
        f"Features: {', '.join(p['features'])}" if p.get("features") else "",
        p.get("description", "")[:300],
    ]
    return ". ".join(part for part in parts if part)


def load_model(adapter: str | None = os.environ.get("LORA_ADAPTER")) -> SentenceTransformer:
    """The embedding model, with the LoRA adapter from finetune/ folded in if LORA_ADAPTER names its folder.
    Rebuild the index after changing it: products and queries must be embedded by the same model.
    Set RETRIEVAL_MIN_SCORE=0.557 for the Node backend too: the tuned model's scores are lower."""
    model = SentenceTransformer(MODEL_NAME)
    if adapter:
        from finetune.lora import load_from

        load_from(model[0].auto_model, SERVICE_DIR / adapter, MODEL_NAME)
    return model


def embed_documents(model: SentenceTransformer, texts: list) -> np.ndarray:
    return model.encode(texts, batch_size=64, normalize_embeddings=True, show_progress_bar=True)


def embed_query(model: SentenceTransformer, query: str) -> np.ndarray:
    return model.encode([QUERY_PREFIX + query], normalize_embeddings=True)


def index_paths():
    return INDEX_DIR / "products.hnsw", INDEX_DIR / "ids.json", INDEX_DIR / "meta.json"


def load_index():
    """Returns the HNSW index, the Mongo _id (as a string) for each label, and metadata."""
    index_file, ids_file, meta_file = index_paths()
    meta = json.loads(meta_file.read_text())
    index = hnswlib.Index(space="cosine", dim=meta["dim"])
    index.load_index(str(index_file), max_elements=meta["count"])
    index.set_ef(HNSW_EF_SEARCH)
    ids = json.loads(ids_file.read_text())
    return index, ids, meta
