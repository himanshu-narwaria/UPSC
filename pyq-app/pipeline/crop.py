"""Crop figures listed in data/papers/<key>.json out of the rendered page images.

Usage: python crop.py <key>
Output: data/figures/<file>
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
DATA = ROOT.parent / "data"


def main(key):
    paper = json.loads((DATA / "papers" / f"{key}.json").read_text(encoding="utf-8"))
    out = DATA / "figures"
    out.mkdir(parents=True, exist_ok=True)
    n = 0
    for item in paper["questions"] + paper["passages"]:
        for fig in item.get("figures", []) or []:
            page = Image.open(ROOT / "work" / "pages" / key / f"p{fig['page']:02d}.jpg")
            w, h = page.size
            l, t, r, b = fig["bbox"]
            box = (round(l * w), round(t * h), round(r * w), round(b * h))
            page.crop(box).save(out / fig["file"], optimize=True)
            n += 1
            print("cropped", fig["file"], box)
    print(f"{key}: {n} figures")


if __name__ == "__main__":
    main(sys.argv[1])
