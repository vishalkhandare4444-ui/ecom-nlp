"""Embed every product in MongoDB and build the HNSW index.

Reads the same `products` collection the Node API serves (MONGODB_URI from
../config.env), so the index always matches the live data. Re-run it after
products change, then restart the service.

Usage:  uv run python build_index.py
Writes index/products.hnsw, index/ids.json (Mongo _id per label) and index/meta.json.
"""

import json
import os
import time

import hnswlib
from pymongo import MongoClient

from embedder import (
    HNSW_EF_CONSTRUCTION, HNSW_M, INDEX_DIR, MODEL_NAME,
    embed_documents, index_paths, load_model, product_text,
)

FIELDS = {f: 1 for f in ("name", "brand", "subcategory", "targetAudience", "occasions", "features", "description")}


def load_products() -> list:
    uri = os.environ.get("MONGODB_URI")
    if not uri:
        raise SystemExit("MONGODB_URI is not set (add it to config.env)")
    client = MongoClient(uri)
    try:
        db = client.get_default_database()
    except Exception:
        db = client[os.environ.get("MONGODB_DB", "ecommerce")]
    products = list(db["products"].find({}, FIELDS))
    client.close()
    for p in products:
        p.setdefault("brand", "")
        p.setdefault("description", "")
    return products


def main() -> None:
    products = load_products()
    if not products:
        raise SystemExit("The products collection is empty: seed it first (npm run seed:catalog)")
    model = load_model()

    start = time.perf_counter()
    vectors = embed_documents(model, [product_text(p) for p in products])
    embed_seconds = time.perf_counter() - start

    index = hnswlib.Index(space="cosine", dim=vectors.shape[1])
    index.init_index(max_elements=len(products), M=HNSW_M, ef_construction=HNSW_EF_CONSTRUCTION)
    index.add_items(vectors, list(range(len(products))))

    INDEX_DIR.mkdir(parents=True, exist_ok=True)
    index_file, ids_file, meta_file = index_paths()
    index.save_index(str(index_file))
    ids_file.write_text(json.dumps([str(p["_id"]) for p in products]))
    meta_file.write_text(json.dumps({
        "model": MODEL_NAME,
        "dim": int(vectors.shape[1]),
        "count": len(products),
        "M": HNSW_M,
        "ef_construction": HNSW_EF_CONSTRUCTION,
        "embed_seconds": round(embed_seconds, 1),
    }, indent=2))
    print(f"Indexed {len(products)} products from MongoDB ({vectors.shape[1]}-dim, {MODEL_NAME}) in {embed_seconds:.1f}s")


if __name__ == "__main__":
    main()
