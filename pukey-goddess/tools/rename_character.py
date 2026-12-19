"""Bulk rename of user-facing character strings after swapping the character art."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["index.html", "js/app.js", "js/data.js", "js/engine.js", "css/style.css"]
REPLACEMENTS = [
    ("梵·醺儿", "鲸汐·米露"),
    ("梵 · 醺儿", "鲸汐·米露"),
    ("梵诡", "鲸诡"),
    ("梵的祝福", "米露的祝福"),
    ("梵", "米露"),
    ("FEMME SOULE", "MIRU · WHALE MAID"),
    ("FEMME'S DECEPTION", "MIRU'S WHALE TRICK"),
    ("Femme's Deception", "Miru's Whale Trick"),
    ("Femme's Blessing", "Miru's Blessing"),
    ("FEMME'S BLESSING", "MIRU'S BLESSING"),
]

for rel in FILES:
    p = ROOT / rel
    text = p.read_text(encoding="utf-8")
    for old, new in REPLACEMENTS:
        text = text.replace(old, new)
    p.write_text(text, encoding="utf-8")
    print("renamed in", rel)
