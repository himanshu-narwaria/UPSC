"""Draw the app icons (the green tile with a white tick, same as the browser-tab icon) for the installable app.

Writes  public/icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
Usage:  python make_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
GREEN = (27, 107, 74, 255)
SS = 4  # draw large, shrink for smooth edges


def icon(size, radius_share, scale):
    """radius_share: corner radius as a share of the tile; scale: size of the tick against the browser-tab icon."""
    n = size * SS
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * radius_share), fill=GREEN)
    # the tick of the 32-unit favicon (M9 16.5 l5 5 9-11), scaled about the centre
    pt = lambda x, y: (n / 2 + (x - 16) / 32 * n * scale, n / 2 + (y - 16) / 32 * n * scale)  # noqa: E731
    w = int(3.2 / 32 * n * scale)
    pts = [pt(9, 16.5), pt(14, 21.5), pt(23, 10.5)]
    d.line(pts, fill="white", width=w, joint="curve")
    for x, y in pts:
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill="white")
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    icon(192, 0.22, 1.0).save(OUT / "icon-192.png")
    icon(512, 0.22, 1.0).save(OUT / "icon-512.png")
    # maskable: full-bleed colour, tick kept inside the safe zone
    icon(512, 0.0, 0.8).save(OUT / "icon-maskable-512.png")
    # iOS rounds the corners itself and shows transparency as black
    icon(180, 0.0, 0.95).save(OUT / "apple-touch-icon.png")
    print("icons ->", OUT)


if __name__ == "__main__":
    main()
