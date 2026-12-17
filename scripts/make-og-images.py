"""Makes the 1200x630 share images (Open Graph / Twitter cards) in public/og/.

Each game's image is its 1200x750 cover (public/games/<game>-cover.webp),
cropped to 1200x630. home.jpg is a 2x2 grid of four covers. Run it after
adding or changing a cover:

    python3 scripts/make-og-images.py

Needs Pillow (pip install pillow). JPEG, because some sites that show link
previews don't read WebP.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
COVERS = ROOT / "public" / "games"
OUT = ROOT / "public" / "og"
W, H = 1200, 630
# How far down the 750px-tall cover the crop starts (default: centered)
TOP = {"peer-review": 40}
# Covers on the home image, in reading order (keep src/seo.js's alt text in step)
HOME = ["six-days", "orbit-slinger", "asteroid-miner", "ascent"]


def save(im, name):
    im.convert("RGB").save(OUT / f"{name}.jpg", "JPEG", quality=85, optimize=True, progressive=True)


def main():
    OUT.mkdir(exist_ok=True)
    for cover in sorted(COVERS.glob("*-cover.webp")):
        name = cover.name[: -len("-cover.webp")]
        im = Image.open(cover)
        if im.size != (1200, 750):
            im = im.resize((1200, 750), Image.LANCZOS)
        top = TOP.get(name, (750 - H) // 2)
        save(im.crop((0, top, W, top + H)), name)

    gap = 6
    cw, ch = (W - gap) // 2, (H - gap) // 2
    grid = Image.new("RGB", (W, H), (8, 12, 28))
    for i, name in enumerate(HOME):
        im = Image.open(COVERS / f"{name}-cover.webp").convert("RGB")
        # scale to the cell's width, then crop the middle to its height
        im = im.resize((cw, round(750 * cw / 1200)), Image.LANCZOS)
        top = (im.height - ch) // 2
        im = im.crop((0, top, cw, top + ch))
        grid.paste(im, ((i % 2) * (cw + gap), (i // 2) * (ch + gap)))
    save(grid, "home")


if __name__ == "__main__":
    main()
