"""Build data/catalog.json from two public Myntra product datasets.

Sources (both on Hugging Face):
  - Gssmc/myntra_dataset (MIT): size variants, deduplicated by product_id
  - gatech-scheller-ai-in-business/myntra-products (Apache-2.0)

Every record is mapped onto the fields of models/Product.js, plus a stable
`sku` (the Myntra product id), which the vector index and the evaluation use
as the product key.

Usage:  uv run python prepare_catalog.py
"""

import html
import io
import json
import re
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "catalog.json"

GSSMC_URL = (
    "https://huggingface.co/datasets/Gssmc/myntra_dataset/resolve/"
    "refs%2Fconvert%2Fparquet/default/train/0000.parquet"
)
GATECH_URL = (
    "https://huggingface.co/datasets/gatech-scheller-ai-in-business/"
    "myntra-products/resolve/main/assignment_1_data.csv"
)

AUDIENCES = ["women", "men", "girls", "boys", "unisex"]
COLOURS = [
    "black", "white", "blue", "navy", "red", "maroon", "pink", "green", "olive",
    "yellow", "mustard", "orange", "peach", "purple", "lavender", "grey", "beige",
    "brown", "cream", "off white", "gold", "silver", "teal", "turquoise", "magenta",
    "rust", "coral", "khaki", "burgundy", "multi",
]
OCCASION_WORDS = {
    "festive": "festive", "wedding": "festive", "party": "party", "casual": "casual",
    "daily": "daily", "ethnic": "ethnic", "formal": "formal", "work": "work",
    "office": "work", "fusion": "fusion", "lounge": "lounge", "sports": "sports",
}


def clean_text(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = html.unescape(str(value))
    text = re.sub(r"<br\s*/?>", ". ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def find_colours(text: str) -> list:
    low = f" {text.lower()} "
    return [c for c in COLOURS if f" {c} " in low or f" {c}," in low or f"{c}-" in low]


def find_occasions(text: str) -> list:
    low = text.lower()
    return sorted({tag for word, tag in OCCASION_WORDS.items() if re.search(rf"\b{word}\b", low)})


def find_audience(text: str) -> list:
    low = text.lower()
    return [a for a in AUDIENCES if re.search(rf"\b{a}\b", low)][:1]


def spec_map(spec: str) -> dict:
    out = {}
    for part in clean_text(spec).split("|"):
        if ":" in part:
            key, val = part.split(":", 1)
            out[key.strip().lower()] = val.strip()
    return out


def load_gssmc() -> list:
    raw = requests.get(GSSMC_URL, timeout=120).content
    df = pd.read_parquet(io.BytesIO(raw))
    df = df[pd.to_numeric(df["product_id"], errors="coerce").notna()]
    df = df.drop_duplicates("product_id")
    products = []
    for row in df.itertuples(index=False):
        specs = spec_map(row.specifications)
        type_path = str(row.type or "").split("/")
        name = clean_text(row.title)
        description = clean_text(row.product_details or row.body)
        colour_text = f"{row.dominant_color or ''} {row.actual_color or ''} {name}"
        features = find_colours(colour_text)
        for key in ("print or pattern type", "sleeve length", "neck", "fabric"):
            if specs.get(key):
                features.append(specs[key].lower())
        if row.dominant_material:
            features.append(str(row.dominant_material).lower())
        occasions = find_occasions(specs.get("occasion", "")) or find_occasions(f"{name} {description}")
        products.append({
            "sku": str(int(float(row.product_id))),
            "name": name,
            "description": description[:1200],
            "category": (type_path[0] or "clothing").lower(),
            "subcategory": clean_text(row.product_type).lower(),
            "price": round(float(row.variant_price)),
            "brand": clean_text(row.brand),
            "features": sorted(set(f for f in features if f)),
            "useCases": [],
            "occasions": occasions,
            "targetAudience": [str(row.ideal_for).lower()] if row.ideal_for else find_audience(name),
            "searchKeywords": [],
            "inStock": str(row.is_in_stock).strip().lower() == "in stock",
            "source": "Gssmc/myntra_dataset",
        })
    return products


def load_gatech() -> list:
    raw = requests.get(GATECH_URL, timeout=120).content
    df = pd.read_csv(io.BytesIO(raw))
    df = df.drop_duplicates("Product_id")
    products = []
    for row in df.itertuples(index=False):
        name = clean_text(row.name)
        description = clean_text(row.description)
        slug = re.search(r"myntra\.com/([^/]+)/", str(row.URL))
        subcategory = slug.group(1).replace("-", " ") if slug else ""
        products.append({
            "sku": str(int(row.Product_id)),
            "name": name,
            "description": description[:1200],
            "category": "clothing",
            "subcategory": subcategory,
            "price": round(float(row.price)),
            "brand": clean_text(row.BrandName),
            "features": find_colours(name),
            "useCases": [],
            "occasions": find_occasions(f"{name} {description}"),
            "targetAudience": find_audience(name),
            "searchKeywords": [],
            "inStock": True,
            "source": "gatech-scheller-ai-in-business/myntra-products",
        })
    return products


def main() -> None:
    catalog = {}
    for product in load_gssmc() + load_gatech():
        if product["name"] and product["price"] > 0 and product["sku"] not in catalog:
            catalog[product["sku"]] = product
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(list(catalog.values()), ensure_ascii=False, indent=1))
    print(f"Wrote {len(catalog)} products to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
