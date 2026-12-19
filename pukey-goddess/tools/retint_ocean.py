"""Shift the magenta / wine theme into an abyssal blue / bioluminescent cyan palette.

Only theme colours are remapped (hue rotation in magenta–pink–wine range); the
character illustrations / supplied JPG pixels are never touched. Gold, coral,
orange, lime and already-cool colours keep their hue.
"""
from pathlib import Path
import colorsys
import re

ROOT = Path(__file__).resolve().parent.parent
FILES = [
    "css/style.css",
    "js/app.js",
    "js/data.js",
    "js/art.js",
    "js/effects.js",
    "index.html",
]

HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
RGB_RE = re.compile(r"rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)")


def shift_rgb(r, g, b):
    h, l, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    hd = h * 360.0
    if s < 0.10 or not (270.0 <= hd < 360.0):
        return r, g, b
    # Magenta/purple → ocean blue; wine/pink → cyan/aqua.
    nd = 185.0 + ((360.0 - hd) / 90.0) * 35.0
    rr, gg, bb = colorsys.hls_to_rgb(nd / 360.0, l, s)
    return round(rr * 255), round(gg * 255), round(bb * 255)


def hex_to_rgb(tok):
    h = tok[1:]
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def rgb_to_hex(rgb):
    return "#%02x%02x%02x" % rgb


def transform(text):
    def on_hex(m):
        tok = m.group(0)
        r, g, b = hex_to_rgb(tok)
        nr, ng, nb = shift_rgb(r, g, b)
        if (nr, ng, nb) == (r, g, b):
            return tok
        return rgb_to_hex((nr, ng, nb)) if len(tok) == 7 else rgb_to_hex((nr, ng, nb))

    def on_rgb(m):
        r, g, b = (int(m.group(i)) for i in (1, 2, 3))
        nr, ng, nb = shift_rgb(r, g, b)
        if (nr, ng, nb) == (r, g, b):
            return m.group(0)
        a = m.group(4)
        if m.group(0).startswith("rgba") and a is not None:
            return f"rgba({nr}, {ng}, {nb}, {a})"
        return f"rgb({nr}, {ng}, {nb})" if m.group(0).startswith("rgb(") else f"rgba({nr}, {ng}, {nb}, 1)"

    text = HEX_RE.sub(on_hex, text)
    text = RGB_RE.sub(on_rgb, text)
    return text


def main():
    for rel in FILES:
        p = ROOT / rel
        src = p.read_text(encoding="utf-8")
        out = transform(src)
        p.write_text(out, encoding="utf-8")
        changed = sum(1 for a, b in zip(src.splitlines(), out.splitlines()) if a != b)
        print(f"{rel}: {changed} changed lines")


if __name__ == "__main__":
    main()
