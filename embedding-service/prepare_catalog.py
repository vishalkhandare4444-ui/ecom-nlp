"""Build data/catalog.json.gz from the Myntra "Fashion Dataset.csv".

The CSV (14,330 Myntra listings: name, price, colour, brand, image, rating,
description and a dict of product attributes) is the same file the VShop
ecommerce backend seeds its MongoDB from. Every row is mapped onto the fields of
models/Product.js, plus `sku` (the Myntra product id).

Usage:  uv run python prepare_catalog.py [path-or-url-of-the-csv]
"""

import ast
import gzip
import html
import io
import json
import re
import sys
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "catalog.json.gz"
DEFAULT_SOURCE = (
    "https://raw.githubusercontent.com/VaibhavKhandare/ecommerce/main/Fashion%20Dataset.csv"
)

COLOURS = [
    "off white", "black", "white", "blue", "navy", "red", "maroon", "pink", "green", "olive",
    "yellow", "mustard", "orange", "peach", "purple", "lavender", "grey", "beige", "brown",
    "cream", "gold", "silver", "teal", "turquoise", "magenta", "rust", "coral", "khaki",
    "burgundy", "multi",
]
AUDIENCES = ["women", "men", "girls", "boys", "unisex"]

# Garment type, checked in this order; the first one found in the product name
# (before any "with ..." add-on) becomes the subcategory.
GARMENTS = [
    "lehenga", "saree", "dress material", "co-ords", "jumpsuit", "playsuit", "kurti",
    "kurta", "tunic", "dress", "jeans", "trousers", "palazzos", "leggings", "shorts", "skirt",
    "sweatshirt", "sweater", "cardigan", "shrug", "blazer", "jacket", "coat", "t-shirt",
    "top", "shirt", "blouse", "dupatta",
]
SET_BOTTOMS = r"(palazzos?|trousers?|pyjamas?|churidar|salwar|sharara|skirt|leggings|dupatta|patiala)"

# Other names for the same garment type.
GARMENT_ALIASES = {
    "suit": "kurta set", "salwar": "kurta set", "gown": "gown", "tee": "t-shirt",
    "camisole": "camisole", "tank": "top", "kaftan": "kurta", "anarkali": "kurta",
}

OCCASION_MAP = {"traditional": "ethnic"}
ATTRIBUTE_FEATURES = [
    "Print or Pattern Type", "Pattern", "Fabric", "Sleeve Length", "Neck", "Fit", "Length",
    "Ornamentation",
]


def clean_text(value) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = html.unescape(str(value))
    text = re.sub(r"<br\s*/?>", ". ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def has_word(text: str, word: str) -> bool:
    return re.search(rf"(^|[^a-z]){re.escape(word)}s?([^a-z]|$)", text) is not None


def find_colours(text: str) -> list:
    low = text.lower()
    found = [c for c in COLOURS if has_word(low, c)]
    return [c for c in found if c != "white"] if "off white" in found else found


def garment_of(name: str) -> str:
    low = name.lower()
    if re.search(rf"\bkurta\b.*\b(with|&|and)\b.*\b{SET_BOTTOMS}", low):
        return "kurta set"
    head = re.split(r"\bwith\b", low)[0]
    for garment in GARMENTS:
        stem = garment[:-1] if garment.endswith("s") and garment not in ("dress", "jeans", "shorts") else garment
        if has_word(head, stem) or has_word(head, garment):
            return garment
    found = next((g for g in GARMENTS if has_word(low, g)), "")
    return found or next((t for alias, t in GARMENT_ALIASES.items() if has_word(head, alias)), "")


def audience_of(name: str) -> list:
    low = name.lower().replace("women's", "women").replace("men's", "men")
    found = [a for a in AUDIENCES if has_word(low, a)]
    # The dataset is Myntra's women's section: 9,059 names say "Women" and only
    # 8 say "Men", so a name without a gender word is a women's product.
    return found[:1] or ["women"]


def attributes_of(raw) -> dict:
    try:
        value = ast.literal_eval(raw) if isinstance(raw, str) else {}
        return value if isinstance(value, dict) else {}
    except (ValueError, SyntaxError):
        return {}


def to_product(row) -> dict:
    name = clean_text(row["name"])
    attrs = attributes_of(row["p_attributes"])
    usable = lambda key: str(attrs.get(key, "")).strip() not in ("", "NA", "nan")

    occasions = set()
    if usable("Occasion"):
        occasion = attrs["Occasion"].strip().lower()
        occasions.add(OCCASION_MAP.get(occasion, occasion))
    if usable("Wedding"):
        occasions.add("festive")

    features = find_colours(f"{row['colour']} {name}")
    features += [str(attrs[key]).strip().lower() for key in ATTRIBUTE_FEATURES if usable(key)]

    image = str(row["img"] or "").strip()
    return {
        "sku": str(int(float(row["p_id"]))),
        "name": name,
        "description": clean_text(row["description"])[:600],
        "category": "clothing",
        "subcategory": garment_of(name),
        "price": round(float(row["price"])),
        "brand": clean_text(row["brand"]),
        "features": sorted(set(features)),
        "useCases": [],
        "occasions": sorted(occasions),
        "targetAudience": audience_of(name),
        "searchKeywords": [],
        "inStock": True,
        "rating": round(float(row["avg_rating"]), 1) if pd.notna(row["avg_rating"]) else 0,
        "reviewCount": int(float(row["ratingCount"])) if pd.notna(row["ratingCount"]) else 0,
        "imageUrl": image.replace("http://", "https://", 1),
        "source": "myntra-fashion-dataset",
    }


def load_csv(source: str) -> pd.DataFrame:
    if re.match(r"https?://", source):
        return pd.read_csv(io.BytesIO(requests.get(source, timeout=300).content))
    return pd.read_csv(source)


def main() -> None:
    source = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SOURCE
    df = load_csv(source)
    df = df[pd.to_numeric(df["p_id"], errors="coerce").notna()]
    df = df[pd.to_numeric(df["price"], errors="coerce") > 0]
    df = df.drop_duplicates("p_id")

    products = [to_product(row) for _, row in df.iterrows()]
    products = [p for p in products if p["name"]]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8") as fh:
        json.dump(products, fh, ensure_ascii=False)
    print(f"Wrote {len(products)} products to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
