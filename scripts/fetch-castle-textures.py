"""Fetches Linux Castle's scanned PBR textures from Poly Haven into
public/games/linux-castle/textures/ and prepares them for the game.

Every set is CC0 (public domain) from https://polyhaven.com, so it can live in
this repo with no attribution required; the sources are listed in
public/games/linux-castle/textures/SOURCES.md all the same.

For each surface the script downloads the 1K JPG albedo, OpenGL normal map and
ARM map (R ambient occlusion, G roughness, B metalness), checks each file
against Poly Haven's published MD5, then writes three WebP files:

    <surface>-color.webp   albedo with its average colour divided out, so the
                           scene's own palette (each box's instance colour)
                           still sets the hue while the scan adds the detail
    <surface>-normal.webp  normal map, OpenGL convention (+Y up), as three.js expects
    <surface>-orm.webp     the ARM map unchanged (three.js reads AO from R,
                           roughness from G, metalness from B)

Run it after changing a set or a size:

    python3 scripts/fetch-castle-textures.py

Needs Pillow and numpy, and access to api.polyhaven.com and dl.polyhaven.org.
"""
import hashlib
import io
import json
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "games" / "linux-castle" / "textures"

# surface -> (Poly Haven asset, size in px written to the repo)
SETS = {
    "stone": ("sandstone_blocks_05", 1024),
    "flags": ("precast_stone_paving", 1024),
    "roof": ("roof_slates_02", 512),
    "wood": ("wood_planks", 512),
    "ground": ("leafy_grass", 512),
}
MAPS = {"color": "Diffuse", "normal": "nor_gl", "orm": "arm"}
# Poly Haven's API refuses Python's default user agent.
HEADERS = {"User-Agent": "webworks3d-texture-fetch/1.0"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60) as response:
        return response.read()


def fetch(url, md5):
    data = get(url)
    if hashlib.md5(data).hexdigest() != md5:
        raise ValueError(f"MD5 mismatch for {url}")
    image = Image.open(io.BytesIO(data))
    if image.format != "JPEG":
        raise ValueError(f"{url} is not a JPEG")
    return image.convert("RGB")


def neutral_albedo(image):
    """Divide out the scan's average colour so the scene's instance colours tint it.

    Keeps some of the scan's own colour variation, so mortar, moss and stains
    still read as slightly different hues.
    """
    rgb = np.asarray(image, dtype=np.float64) / 255
    linear = rgb ** 2.2
    mean = linear.reshape(-1, 3).mean(axis=0)
    gray = (linear @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    tinted = linear / mean * gray.mean()
    flat = np.repeat(gray, 3, axis=-1)
    mixed = flat * 0.6 + tinted * 0.4
    # Average brightness of about 0.74 in sRGB, close to the old painted masonry.
    mixed *= (0.74 ** 2.2) / mixed.mean()
    return Image.fromarray((np.clip(mixed, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sources = []
    for surface, (asset, size) in SETS.items():
        files = json.loads(get(f"https://api.polyhaven.com/files/{asset}"))
        info = json.loads(get(f"https://api.polyhaven.com/info/{asset}"))
        for name, key in MAPS.items():
            entry = files[key]["1k"]["jpg"]
            image = fetch(entry["url"], entry["md5"])
            if name == "color":
                image = neutral_albedo(image)
            if image.size != (size, size):
                image = image.resize((size, size), Image.LANCZOS)
            quality = {"color": 82, "normal": 84, "orm": 82}[name]
            image.save(OUT / f"{surface}-{name}.webp", quality=quality, method=6)
        width = info["dimensions"][0] / 1000
        authors = ", ".join(info["authors"])
        sources.append(f"| {surface} | [{info['name']}](https://polyhaven.com/a/{asset}) | {authors} | {width:.2f} m | CC0 |")
        print(surface, asset, f"{width:.2f} m")
    (OUT / "SOURCES.md").write_text(
        "# Linux Castle texture sources\n\n"
        "Scanned PBR sets from [Poly Haven](https://polyhaven.com/license), all CC0 (public domain).\n"
        "Fetched and prepared by `scripts/fetch-castle-textures.py` (1K JPG albedo, OpenGL normal and ARM maps).\n\n"
        "| Surface | Poly Haven set | Author | Real size of one tile | License |\n"
        "|:--|:--|:--|:--|:--|\n" + "\n".join(sources) + "\n"
    )
    for path in sorted(OUT.glob("*.webp")):
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
