"""Embedding + vector search API used by the Node backend.

Run:  uv run uvicorn app:app --port 8001
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from embedder import HNSW_EF_SEARCH, embed_query, load_index, load_model

state = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    state["model"] = load_model()
    state["index"], state["ids"], state["meta"] = load_index()
    state["label_of"] = {product_id: label for label, product_id in enumerate(state["ids"])}
    yield
    state.clear()


app = FastAPI(title="ecom-nlp embedding service", lifespan=lifespan)


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    k: int = Field(default=20, ge=1, le=200)
    # Optional pre-filter: only these product ids may be returned. The HNSW
    # traversal skips everything else, so a strict filter still yields k hits.
    allowed_ids: list[str] | None = None


class EmbedRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=64)


@app.get("/health")
def health():
    meta = state.get("meta", {})
    return {"ok": "index" in state, "products": meta.get("count"), "model": meta.get("model"),
            "ef_search": HNSW_EF_SEARCH}


@app.post("/search")
def search(req: SearchRequest):
    if "index" not in state:
        raise HTTPException(503, "index not loaded")
    query_vector = embed_query(state["model"], req.query)
    if req.allowed_ids is None:
        k = min(req.k, len(state["ids"]))
        labels, distances = state["index"].knn_query(query_vector, k=k)
    else:
        allowed = {state["label_of"][i] for i in req.allowed_ids if i in state["label_of"]}
        if not allowed:
            return {"results": []}
        k = min(req.k, len(allowed))
        labels, distances = state["index"].knn_query(
            query_vector, k=k, filter=lambda label: label in allowed
        )
    # hnswlib's cosine space returns distance = 1 - cosine similarity.
    results = [
        {"id": state["ids"][int(label)], "score": round(1.0 - float(dist), 4)}
        for label, dist in zip(labels[0], distances[0])
    ]
    return {"results": results}


@app.post("/embed")
def embed(req: EmbedRequest):
    vectors = state["model"].encode(req.texts, normalize_embeddings=True)
    return {"vectors": vectors.tolist(), "dim": int(vectors.shape[1])}
