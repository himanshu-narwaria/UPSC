"""Render an enlarged crop of one page straight from the PDF, for checking small print.

Usage: python zoom.py <key> <page> [left top right bottom]
  key    e.g. 2024-gs
  page   PDF page number (1-based)
  box    fractions of the page (0 to 1); default is the whole page
Output: work/zoom/<key>/pNN-<box>.png   (the path is printed)
"""
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent
SRC = ROOT.parent.parent / "UPSC-Prelims-PYQ"


def main():
    key, page_no = sys.argv[1], int(sys.argv[2])
    box = [float(v) for v in sys.argv[3:7]] if len(sys.argv) >= 7 else [0, 0, 1, 1]
    year, kind = key.split("-")
    name = "GS-Paper-1" if kind == "gs" else "CSAT-Paper-2"
    doc = pymupdf.open(SRC / year / f"UPSC-CSE-Prelims-{year}-{name}.pdf")
    page = doc[page_no - 1]
    r = page.rect
    clip = pymupdf.Rect(
        r.x0 + box[0] * r.width, r.y0 + box[1] * r.height,
        r.x0 + box[2] * r.width, r.y0 + box[3] * r.height,
    )
    # aim for about 1800 px on the crop's long side, capped so tiny crops are not blown up absurdly
    zoom = min(8.0, 1800 / max(clip.width, clip.height))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=clip, colorspace=pymupdf.csGRAY)
    out = ROOT / "work" / "zoom" / key
    out.mkdir(parents=True, exist_ok=True)
    dest = out / f"p{page_no:02d}-{'-'.join(f'{round(v * 100):02d}' for v in box)}.png"
    pix.save(dest)
    print(dest)


if __name__ == "__main__":
    main()
