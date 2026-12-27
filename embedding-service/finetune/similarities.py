"""Similarity of every test query to every product, with the original and the fine-tuned model, for full_search.js.

Also a "nothing fits" cutoff for each model: the score that 99% of the generated dev queries' best hits reach. The
test queries play no part in it."""

import json
import random
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from embedder import QUERY_PREFIX, load_model, product_text  # noqa: E402
from evaluate import ROOT, load_catalog, load_queries  # noqa: E402
from train import key, make_data, same_words  # noqa: E402

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
spec = json.loads((ROOT / "eval" / "queries.json").read_text())
queries = [q["query"] for q in spec["queries"]] + spec["impossible"]
catalog, test = load_catalog(), load_queries()
texts = [product_text(p) for p in catalog]
dev = [q for q, *_ in make_data(catalog, 200, {key(q["criteria"]) for q in test},
                                {same_words(q["query"]) for q in test}, random.Random(99))]
cutoffs = {}
for name, adapter in (("original", None), ("tuned", "finetune/adapter")):
    model = load_model(adapter)
    products = model.encode(texts, batch_size=128, normalize_embeddings=True)
    asked = model.encode([QUERY_PREFIX + q for q in queries], normalize_embeddings=True)
    (asked @ products.T).astype(np.float32).tofile(out / f"{name}.f32")
    best = (model.encode([QUERY_PREFIX + q for q in dev], normalize_embeddings=True) @ products.T).max(axis=1)
    cutoffs[name] = round(float(np.percentile(best, 1)), 3)
(out / "cutoffs.json").write_text(json.dumps(cutoffs))
