"""Fine-tune the embedding model for this catalog with LoRA, and compare it with the original.

    uv run python finetune/train.py            # writes finetune/adapter/ and finetune/results.{json,md}

Training data is made from the catalog: pick a product, write a shopper's query from some of its fields ("mustard
embroidered kurta for women"), and train the query to land nearer that product than others. The others are the rest
of the batch plus one hard negative per query (same type of garment, but wrong on some other point). Products in the
batch that also fit a query are not counted as wrong answers.

The 50 test queries stay out of it: no training query asks for the same combination of type, colour, audience,
occasion and keywords as a test query, or uses the same words. Trial runs use --dev-only, which scores a separate set of generated
queries (dev) and never the test queries. The catalog itself is shared: this measures the model on the shop it was tuned for, not on others.
"""

import argparse
import json
import random
import re
import sys
import time
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import save_file

from evaluate import is_relevant, load_catalog, load_queries, score
from lora import adapter, add_lora, merge

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from embedder import MODEL_NAME, QUERY_PREFIX, load_model, product_text  # noqa: E402

HERE = Path(__file__).resolve().parent
COLOURS = {"black", "blue", "white", "green", "pink", "red", "navy", "yellow", "grey", "beige", "maroon", "orange",
           "brown", "mustard", "purple", "gold", "olive", "peach", "rust", "cream", "teal", "off white", "lavender",
           "burgundy", "turquoise", "silver", "magenta", "coral", "khaki", "charcoal"}
WORDS = ["floral", "printed", "striped", "embroidered", "solid", "cotton", "silk", "linen", "denim", "sleeveless",
         "a-line", "straight", "anarkali", "skinny", "high-rise", "wide", "flared", "crop", "sequinned", "geometric",
         "checked", "ripped", "slim", "ethnic", "georgette", "chiffon", "velvet", "woven", "hooded", "longline"]
PLURAL = {"top", "saree", "lehenga", "jacket", "skirt", "dupatta", "jumpsuit", "sweatshirt", "kurta", "kurta set",
          "shrug", "kurti", "tunic", "sweater", "blazer", "cardigan", "playsuit", "shirt", "blouse", "dress"}


def key(c: dict) -> tuple:
    """What a query asks for, ignoring price: used to keep test queries out of training."""
    return (c.get("type"), c.get("colour"), c.get("audience"), c.get("occasion"),
            tuple(sorted(c.get("keywords") or c.get("any_keywords") or [])))


def same_words(query: str) -> frozenset:
    """The query's words in any order, without filler: two queries with the same ones ask the same thing."""
    return frozenset(w.removesuffix("s") for w in re.findall(r"[a-z-]+", query.lower())
                     if w not in {"a", "for", "me", "show", "looking", "the", "wear", "occasion", "under", "with"})


def make_query(p: dict, rng: random.Random) -> tuple[str, dict] | None:
    """A query this product answers, and its criteria."""
    kind = p.get("subcategory")
    if not kind or kind not in f"{p['name']} {kind}".lower():
        return None
    text = f"{p['name']} {kind} {p.get('description') or ''}".lower()
    c: dict = {"type": kind}
    colours = [x for x in p.get("features") or [] if x in COLOURS]
    words = [w for w in WORDS if w in text and w not in kind]
    if colours and rng.random() < 0.6:
        c["colour"] = rng.choice(colours)
    if words and rng.random() < 0.6:
        c["keywords"] = rng.sample(words, min(len(words), rng.choice([1, 1, 2])))
    if p.get("targetAudience") and rng.random() < 0.4:
        c["audience"] = rng.choice(p["targetAudience"])
    if p.get("occasions") and rng.random() < 0.2:
        c["occasion"] = rng.choice(p["occasions"])
    if len(c) == 1 or not is_relevant(p, c):
        return None
    noun = kind + ("s" if kind in PLURAL and rng.random() < 0.3 else "")
    q = " ".join([*([c["colour"]] if "colour" in c else []), *c.get("keywords", []), noun])
    if "occasion" in c:
        q += rng.choice([f" for {c['occasion']} wear", f" for a {c['occasion']} occasion"])
    if "audience" in c:
        q += f" for {c['audience']}"
    return rng.choice(["", "", "", "show me a ", "looking for a "]) + q, c


def make_data(catalog: list[dict], n: int, banned: set, banned_words: set, rng: random.Random) -> list[tuple[str, dict, int, int]]:
    """(query, criteria, index of a product that fits, index of one of the same type that doesn't)."""
    by_type: dict[str, list[int]] = {}
    for i, p in enumerate(catalog):
        by_type.setdefault(p.get("subcategory") or "", []).append(i)
    out = []
    while len(out) < n:
        # a type first, then a product, so the many tops don't crowd out the few kurtis
        i = rng.choice(by_type[rng.choice(list(by_type))])
        made = make_query(catalog[i], rng)
        if made is None or key(made[1]) in banned or same_words(made[0]) in banned_words:
            continue
        wrong = [j for j in rng.sample(by_type[made[1]["type"]], min(12, len(by_type[made[1]["type"]])))
                 if not is_relevant(catalog[j], made[1])]
        if wrong:
            out.append((*made, i, wrong[0]))
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--examples", type=int, default=12_000)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--lr", type=float, default=5e-4)
    parser.add_argument("--rank", type=int, default=8)
    parser.add_argument("--alpha", type=int, default=16)
    parser.add_argument("--temperature", type=float, default=0.05)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--dev-only", action="store_true", help="for choosing settings: don't touch the test queries")
    args = parser.parse_args()
    rng = random.Random(args.seed)
    torch.manual_seed(args.seed)

    catalog, test = load_catalog(), load_queries()
    texts = [product_text(p) for p in catalog]
    banned = {key(q["criteria"]) for q in test}
    words = {same_words(q["query"]) for q in test}
    dev_rng = random.Random(99)
    dev = [{"query": q, "criteria": c} for q, c, _, _ in make_data(catalog, 200, banned, words, dev_rng)]
    data = make_data(catalog, args.examples, banned | {key(q["criteria"]) for q in dev},
                     words | {same_words(q["query"]) for q in dev}, rng)
    assert not {same_words(q) for q, *_ in data} & words

    model = load_model()
    encoder = model[0].auto_model

    def vectors(items: list[str]) -> np.ndarray:
        return model.encode(items, batch_size=128, normalize_embeddings=True)

    def measure() -> dict:
        products = vectors(texts)
        sets = {"dev": dev} if args.dev_only else {"dev": dev, "test": test}
        return {n: score(vectors([QUERY_PREFIX + q["query"] for q in qs]), products, qs, catalog)
                for n, qs in sets.items()}

    before = measure()
    trainable = add_lora(encoder, args.rank, args.alpha)
    count, total = sum(p.numel() for p in trainable), sum(p.numel() for p in encoder.parameters())
    print(f"training {count:,} of {total:,} parameters ({100 * count / total:.1f}%) on {len(data)} examples, "
          f"{model.device}")

    def embed(items: list[str]) -> torch.Tensor:
        batch = model.tokenizer(items, padding=True, truncation=True, max_length=192, return_tensors="pt")
        hidden = encoder(**batch.to(model.device)).last_hidden_state[:, 0]  # bge uses the [CLS] vector
        return torch.nn.functional.normalize(hidden, dim=-1)

    steps = len(data) // args.batch
    optimizer = torch.optim.AdamW(trainable, lr=args.lr, weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimizer, args.lr, total_steps=steps, pct_start=0.1)
    encoder.train()
    start, losses = time.time(), []
    for step in range(steps):
        batch = data[step * args.batch:(step + 1) * args.batch]
        products = [i for _, _, i, _ in batch] + [j for *_, j in batch]
        scores = embed([QUERY_PREFIX + q for q, *_ in batch]) @ embed([texts[i] for i in products]).T
        # another product in the batch that also fits the query is not a wrong answer
        fits = torch.tensor([[k != row and is_relevant(catalog[i], c) for k, i in enumerate(products)]
                             for row, (_, c, *_) in enumerate(batch)], device=scores.device)
        scores = (scores / args.temperature).masked_fill(fits, float("-inf"))
        loss = torch.nn.functional.cross_entropy(scores, torch.arange(len(batch), device=scores.device))
        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(trainable, 1.0)
        optimizer.step()
        schedule.step()
        losses.append(loss.item())
        if step % 50 == 0 or step == steps - 1:
            print(f"step {step}/{steps} loss {np.mean(losses[-50:]):.3f} {time.time() - start:.0f}s", flush=True)
    seconds = time.time() - start
    encoder.eval()
    weights = adapter(encoder)
    merge(encoder)
    after = measure()
    for name in before:
        print(name, *(f"{k} {before[name][k]:.3f} -> {after[name][k]:.3f}" for k in
                      ("precision_at_8", "precision_no_price", "hit_at_1")), sep="\n  ")
    if args.dev_only:
        return
    (HERE / "adapter").mkdir(exist_ok=True)
    save_file(weights, HERE / "adapter" / "adapter.safetensors")
    config = {"base_model": MODEL_NAME, "rank": args.rank, "alpha": args.alpha, "examples": len(data),
              "batch": args.batch, "lr": args.lr, "temperature": args.temperature, "seed": args.seed}
    (HERE / "adapter" / "config.json").write_text(json.dumps(config, indent=2) + "\n")
    (HERE / "results.json").write_text(json.dumps(
        {"config": config, "trained_parameters": count, "total_parameters": total, "train_seconds": round(seconds),
         "before": before, "after": after}, indent=1) + "\n")
    print(f"adapter: {(HERE / 'adapter' / 'adapter.safetensors').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
