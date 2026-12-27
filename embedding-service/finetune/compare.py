"""Load the saved adapter from disk and compare it with the original model on the 50 test queries.

    uv run python finetune/compare.py          # writes finetune/results.md

"With price filter" drops products outside the query's price limit before ranking, as the shop's search does with
MongoDB. It is the fairer comparison: no embedding can follow a price limit, since prices aren't in the text.
"""

import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from embedder import QUERY_PREFIX, load_model, product_text  # noqa: E402
from evaluate import K, is_relevant, load_catalog, load_queries  # noqa: E402


def main() -> None:
    catalog, queries = load_catalog(), load_queries()
    relevant = [np.array([is_relevant(p, q["criteria"]) for p in catalog]) for q in queries]
    prices = np.array([p["price"] for p in catalog])
    allowed = [(prices <= q["criteria"].get("max_price", np.inf)) & (prices >= q["criteria"].get("min_price", 0))
               for q in queries]
    scores: dict[str, dict[str, np.ndarray]] = {}
    for name, adapter in (("Original", None), ("Fine-tuned", "finetune/adapter")):
        model = load_model(adapter)
        products = model.encode([product_text(p) for p in catalog], batch_size=128, normalize_embeddings=True)
        asked = model.encode([QUERY_PREFIX + q["query"] for q in queries], normalize_embeddings=True)
        rows = {"plain": [], "filtered": [], "hit": []}
        for v, rel, ok in zip(asked, relevant, allowed, strict=True):
            sims = products @ v
            top, top_ok = np.argsort(-sims)[:K], np.argsort(-np.where(ok, sims, -np.inf))[:K]
            best = min(K, rel.sum())
            rows["plain"].append(rel[top].sum() / best)
            rows["filtered"].append(rel[top_ok].sum() / best)
            rows["hit"].append(rel[top_ok[0]])
        scores[name] = {k: np.array(v, dtype=float) for k, v in rows.items()}
    old, new = scores["Original"], scores["Fine-tuned"]
    # resample the queries: how much could the difference be luck of which 50 were asked?
    rng = np.random.default_rng(1)
    diff = new["filtered"] - old["filtered"]
    low, high = np.percentile([rng.choice(diff, len(diff)).mean() for _ in range(10_000)], [2.5, 97.5])
    config = json.loads((HERE / "adapter" / "config.json").read_text())
    run = json.loads((HERE / "results.json").read_text())
    lines = ["# LoRA fine-tuning of the embedding model", "",
             f"`{config['base_model']}`, rank {config['rank']}: {run['trained_parameters']:,} of "
             f"{run['total_parameters']:,} parameters trained on {config['examples']:,} generated queries in "
             f"{run['train_seconds'] / 60:.0f} minutes on a MacBook. {len(queries)} hand-written test queries, none of "
             f"them in the training data; {len(catalog):,} products.", "",
             "| | Precision@8, vectors only | Precision@8, with price filter | Hit@1, with price filter |",
             "|---|---|---|---|",
             *(f"| {n} | {100 * s['plain'].mean():.1f}% | {100 * s['filtered'].mean():.1f}% | "
               f"{100 * s['hit'].mean():.0f}% |" for n, s in scores.items()), "",
             f"With the price filter, {(diff > 0).sum()} queries got better, {(diff < 0).sum()} got worse and "
             f"{(diff == 0).sum()} stayed the same. Average change {100 * diff.mean():+.1f} points "
             f"(95% interval {100 * low:+.1f} to {100 * high:+.1f}).", "",
             "| Query that changed | Original | Fine-tuned |", "|---|---|---|",
             *(f"| {q['query']} | {100 * a:.0f}% | {100 * b:.0f}% |" for q, a, b in
               sorted(zip(queries, old["filtered"], new["filtered"], strict=True), key=lambda r: r[1] - r[2])
               if a != b)]
    (HERE / "results.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
