"""Create transparent in-game character cutouts from the user-supplied JPG set.

The artwork is not repainted: this only flood-fills the uniform white background
from the image borders and softens the alpha edge. Interior whites (blouse,
frills, face, apron) remain part of the original image.
"""
from collections import deque
from pathlib import Path
import shutil
import sys

from PIL import Image, ImageFilter
import numpy as np

SRC = Path(r"D:\github下载(也许不是）\deepseek-whale-girl-assets\成人体型精选")
OUT = Path(__file__).resolve().parent.parent / "assets" / "characters"
ORIG = OUT / "src"

# semantic name -> supplied file
SET = {
    "calm": "C13.jpg",
    "wink": "C20.jpg",
    "laugh": "C11.jpg",
    "cheer": "C81.jpg",
    "blush": "C14.jpg",
    "cry": "C79.jpg",
    "shock": "C18.jpg",
    "angry": "C16.jpg",
    "pout": "C85.jpg",
    "confident": "C83.jpg",
    "full_smile": "C03.jpg",
    "full_wave": "C24.jpg",
    "full_pose": "C22.jpg",
    "full_clasp": "C26.jpg",
    "sit_soft": "C28.jpg",
    "sit_smile": "P4.jpg",
}


def is_bg(pixel):
    r, g, b = int(pixel[0]), int(pixel[1]), int(pixel[2])
    hi = max(r, g, b)
    lo = min(r, g, b)
    return lo >= 232 and (hi - lo) <= 24


def cutout(src: Path, dst: Path):
    im = Image.open(src).convert("RGB")
    arr = np.asarray(im)
    h, w = arr.shape[:2]
    near = (arr.min(axis=2) >= 232) & ((arr.max(axis=2).astype(int) - arr.min(axis=2).astype(int)) <= 24)
    bg = np.zeros((h, w), dtype=bool)
    q = deque()

    def seed(x, y):
        if near[y, x] and not bg[y, x]:
            bg[y, x] = True
            q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)
    while q:
        x, y = q.popleft()
        if x > 0:
            seed(x - 1, y)
        if x + 1 < w:
            seed(x + 1, y)
        if y > 0:
            seed(x, y - 1)
        if y + 1 < h:
            seed(x, y + 1)

    mask_img = Image.fromarray((bg * 255).astype(np.uint8), "L")
    # Blur the background mask slightly for a soft, sticker-like edge.
    soft = mask_img.filter(ImageFilter.GaussianBlur(0.55))
    alpha = Image.fromarray(255 - np.asarray(soft), "L")
    rgba = im.convert("RGBA")
    rgba.putalpha(alpha)
    rgba.save(dst, optimize=True)
    return int(bg.sum()), (w, h)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    ORIG.mkdir(parents=True, exist_ok=True)
    for name, filename in SET.items():
        src = SRC / filename
        if not src.exists():
            print("missing", src)
            continue
        shutil.copyfile(src, ORIG / filename)
        count, size = cutout(src, OUT / f"{name}.png")
        print(f"{name:12s} <- {filename:8s} {size[0]}x{size[1]}  cutout-bg pixels={count}")

    # QA contact sheet over the new deep-sea palette.
    names = ["calm", "wink", "laugh", "cheer", "blush", "cry", "shock", "angry", "pout", "confident"]
    cell = 260
    sheet = Image.new("RGB", (cell * 5, cell * 2), "#081a2b")
    for i, name in enumerate(names):
        im = Image.open(OUT / f"{name}.png").convert("RGBA")
        im.thumbnail((cell - 20, cell - 20))
        x = (i % 5) * cell + (cell - im.width) // 2
        y = (i // 5) * cell + (cell - im.height) // 2
        sheet.paste(im, (x, y), im)
    qa = Path(__file__).resolve().parent / "cutout-preview.png"
    sheet.save(qa)
    print("QA preview:", qa)


if __name__ == "__main__":
    main()
