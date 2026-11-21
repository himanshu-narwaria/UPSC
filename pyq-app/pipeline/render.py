"""Render every page of every paper to a grayscale JPEG for reading.

Usage: python render.py [paper-key ...]      e.g. python render.py 2024-gs
Output: work/pages/<year>-<paper>/pNN.jpg   (NN = PDF page number, 1-based)
"""
import sys
from pathlib import Path

import pymupdf
from PIL import Image

ROOT = Path(__file__).resolve().parent
SRC = ROOT.parent.parent / "UPSC-Prelims-PYQ"
OUT = ROOT / "work" / "pages"
TARGET_W = 1400  # px for a portrait page


def papers():
    for year_dir in sorted(SRC.iterdir()):
        if not year_dir.is_dir():
            continue
        for pdf in sorted(year_dir.glob("*.pdf")):
            kind = "gs" if "GS-Paper-1" in pdf.name else "csat"
            yield f"{year_dir.name}-{kind}", pdf


def render(key, pdf):
    out = OUT / key
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(pdf)
    for i, page in enumerate(doc, start=1):
        w, h = page.rect.width, page.rect.height
        target = TARGET_W * (2 if w > h else 1)  # landscape sheets hold two pages
        zoom = target / w
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        img.save(out / f"p{i:02d}.jpg", quality=72, optimize=True)
    print(key, len(doc), "pages")


if __name__ == "__main__":
    want = set(sys.argv[1:])
    for key, pdf in papers():
        if not want or key in want:
            render(key, pdf)
