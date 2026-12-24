"""Makes Linux Castle's material textures in public/games/linux-castle/textures/.

Every surface gets three tiling 512x512 maps, all drawn here from seeded noise,
so they carry no third-party license:

    <name>-color.webp   near-neutral albedo; the scene's instance colours tint it
    <name>-normal.webp  tangent-space normal map (OpenGL convention, +Y up)
    <name>-orm.webp     R ambient occlusion, G roughness, B metalness

Surfaces: stone (walls and towers), flags (floor and path flagstones),
roof (overlapping tiles), wood (planks and posts), ground (grass and earth).
Run it after changing a pattern:

    python3 scripts/make-castle-textures.py

Needs numpy and Pillow.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "games" / "linux-castle" / "textures"
N = 512
Y, X = np.mgrid[0:N, 0:N].astype(np.float64)


def blur(field, sigma):
    """Gaussian blur that wraps around the edges, so every map tiles."""
    f = np.fft.fftfreq(N)
    kernel = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(field) * kernel))


def noise(rng, sigma):
    field = blur(rng.standard_normal((N, N)), sigma)
    return field / (np.abs(field).max() + 1e-9)


def fbm(rng, sigmas):
    total = sum(noise(rng, s) / (i + 1) for i, s in enumerate(sigmas))
    return total / np.abs(total).max()


def bricks(rows, cols, offset=0.5):
    """Block ids and the pixel distance to the nearest joint for a running bond."""
    h = N / rows
    w = N / cols
    row = np.floor(Y / h)
    shift = (row % 2) * offset * w
    col = np.floor(((X + shift) % N) / w)
    u = ((X + shift) % N) - col * w
    v = Y - row * h
    edge = np.minimum(np.minimum(u, w - u), np.minimum(v, h - v))
    return row * cols + col, edge, u / w, v / h


def blur_axis(field, sigma_x, sigma_y):
    f = np.fft.fftfreq(N)
    kernel = np.exp(-2 * np.pi ** 2 * ((sigma_x * f[None, :]) ** 2 + (sigma_y * f[:, None]) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(field) * kernel))


def soft_select(edge, line, inside, outside):
    """Blend two fields across a joint over about two pixels, so joints don't stair-step."""
    t = np.clip((edge - line + 1) / 2, 0, 1)
    t = t * t * (3 - 2 * t)
    return outside * (1 - t) + inside * t


def per_block(ids, rng, low, high):
    values = rng.uniform(low, high, int(ids.max()) + 1)
    return values[ids.astype(int)]


def normal_map(height, strength):
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    drow = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    # Image rows run down while texture v runs up, so dh/dv = -dh/drow.
    n = np.stack([-dx, drow, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5) * 255


def occlusion(height, radius, depth):
    cavity = np.clip(blur(height, radius) - height, 0, None)
    return np.clip(1 - cavity * depth, 0.35, 1)


def save(name, color, height, strength, rough, ao_radius, ao_depth, metal=None):
    OUT.mkdir(parents=True, exist_ok=True)
    ao = occlusion(height, ao_radius, ao_depth)
    rgb = np.clip(color * ao[..., None] ** 0.35, 0, 1) * 255
    Image.fromarray(rgb.astype(np.uint8)).save(OUT / f"{name}-color.webp", quality=86, method=6)
    Image.fromarray(normal_map(height, strength).astype(np.uint8)).save(OUT / f"{name}-normal.webp", quality=92, method=6)
    orm = np.stack([ao, np.clip(rough, 0, 1), np.zeros_like(ao) if metal is None else metal], axis=-1) * 255
    Image.fromarray(orm.astype(np.uint8)).save(OUT / f"{name}-orm.webp", quality=90, method=6)


def tint(gray, warm):
    return np.stack([gray * warm[0], gray * warm[1], gray * warm[2]], axis=-1)


def stone():
    # 8 courses of 4 blocks per tile, matching the castle's old painted bond (tile = 3.2 m).
    rng = np.random.default_rng(11)
    ids, edge, u, v = bricks(8, 4)
    # Ragged block outlines and chipped arrises instead of machine-cut edges.
    edge = edge + fbm(rng, [3, 7]) * 2.4
    mortar = 3.0
    bevel = np.clip((edge - mortar) / 9, 0, 1)
    face = np.sin(bevel * np.pi / 2) ** 0.8
    chips = fbm(rng, [1, 2.5, 7])
    dome = 1 - ((u - 0.5) ** 2 + (v - 0.5) ** 2) * per_block(ids, rng, 0.2, 0.9)
    tilt = per_block(ids, rng, -0.2, 0.2) * (u - 0.5) + per_block(ids, rng, -0.2, 0.2) * (v - 0.5)
    height = soft_select(edge, mortar, face * (0.75 + 0.25 * dome + tilt) + chips * 0.08, -0.45 + noise(rng, 1.5) * 0.08)
    tone = per_block(ids, rng, 0.74, 0.98)
    stain = np.clip(fbm(rng, [25, 60]), 0, None) * 0.1
    streaks = np.clip(blur_axis(rng.standard_normal((N, N)), 3, 40) * 12, -1, 1) * 0.03
    grain = fbm(rng, [0.8, 2.5]) * 0.06 + streaks - stain
    gray = soft_select(edge, mortar, tone + grain - np.clip(-chips, 0, None) * 0.06, 0.74 + grain * 0.5)
    rough = soft_select(edge, mortar, 0.84 + chips * 0.07 + per_block(ids, rng, -0.05, 0.05), 0.98)
    save("stone", tint(gray, (1, 0.955, 0.89)), height, 5, rough, 5, 1.6)


def flags():
    # 5 x 5 flagstones per tile (tile = 4.8 m), worn smooth in the middle.
    rng = np.random.default_rng(23)
    ids, edge, u, v = bricks(5, 5)
    edge = edge + fbm(rng, [3, 8]) * 2.8
    joint = 2.6
    bevel = np.clip((edge - joint) / 9, 0, 1) ** 0.5
    wear = noise(rng, 40) * 0.15
    pits = np.clip(fbm(rng, [1, 2.5]) - 0.45, 0, None) * 0.9
    tilt = per_block(ids, rng, -0.18, 0.18) * (u - 0.5) + per_block(ids, rng, -0.18, 0.18) * (v - 0.5)
    height = soft_select(edge, joint, bevel * 0.7 + tilt * 0.3 + wear - pits, -0.3)
    tone = per_block(ids, rng, 0.82, 0.98)
    gray = soft_select(edge, joint, tone + fbm(rng, [1, 4, 25]) * 0.05 - pits * 0.25, 0.7)
    rough = soft_select(edge, joint, 0.74 + noise(rng, 30) * 0.08 + pits * 0.3, 0.95)
    save("flags", tint(gray, (1, 0.975, 0.935)), height, 5.5, rough, 6, 2.2)


def roof():
    # Overlapping tiles: courses run along v (the ridge), each tile laps the one below in u.
    rng = np.random.default_rng(37)
    courses, per = 8, 6
    cw = N / courses
    course = np.floor(X / cw)
    t = (X - course * cw) / cw
    shift = (course % 2) * 0.5 * (N / per)
    tile = np.floor(((Y + shift) % N) / (N / per))
    s = (((Y + shift) % N) / (N / per)) - tile
    ids = course * per + tile
    gap = np.minimum(s, 1 - s) * (N / per)
    lap = t ** 0.8
    height = np.where(gap < 2.2, lap * 0.4 - 0.3, lap + per_block(ids, rng, -0.1, 0.1) + fbm(rng, [1, 3]) * 0.06)
    gray = per_block(ids, rng, 0.78, 0.96) - (1 - t) * 0.1 + fbm(rng, [1.5, 12]) * 0.05
    gray = np.where(gap < 2.2, 0.5, gray)
    rough = 0.8 + fbm(rng, [2, 10]) * 0.08
    save("roof", tint(gray, (1, 0.98, 0.95)), height, 6.5, rough, 5, 2.6)


def wood():
    # Four planks per tile (tile = 1.6 m) with grain along v.
    rng = np.random.default_rng(53)
    planks = 4
    pw = N / planks
    plank = np.floor(X / pw)
    across = X - plank * pw
    seam = np.minimum(across, pw - across)
    warp = noise(rng, 70) * 22 + per_block(plank, rng, 0, 40)
    rings = np.sin((X + warp) * 0.42 + noise(rng, 50) * 2)
    fibers = blur_axis(rng.standard_normal((N, N)), 0.7, 30)
    streak = fibers / np.abs(fibers).max() * 1.4 + noise(rng, 3) * 0.1
    knot_field = noise(rng, 14)
    height = np.where(seam < 2, -0.6, rings * 0.08 + streak * 0.12 + np.clip(knot_field - 0.7, 0, None))
    gray = 0.86 + rings * 0.05 + streak * 0.08 + per_block(plank, rng, -0.06, 0.06) - np.clip(knot_field - 0.7, 0, None) * 0.6
    gray = np.where(seam < 2, 0.55, gray)
    rough = 0.72 + streak * 0.05
    save("wood", tint(gray, (1, 0.96, 0.9)), height, 4.5, rough, 4, 2.0)


def ground():
    # Grass and earth (tile = 9 m): soft tufts with a few bare patches.
    rng = np.random.default_rng(71)
    tufts = fbm(rng, [0.7, 1.6, 4])
    bare = np.clip(noise(rng, 45) - 0.35, 0, None) * 1.6
    height = tufts * (1 - bare) * 0.5 + fbm(rng, [12, 30]) * 0.3
    gray = 0.84 + tufts * 0.08 + fbm(rng, [20, 60]) * 0.06
    color = tint(gray, (0.97, 1, 0.9))
    earth = tint(0.9 + tufts * 0.04, (1.06, 0.98, 0.85))
    color = color * (1 - bare[..., None]) + earth * bare[..., None]
    rough = 0.96 - bare * 0.08
    save("ground", color, height, 3.5, rough, 4, 1.5)


if __name__ == "__main__":
    for make in (stone, flags, roof, wood, ground):
        make()
    for path in sorted(OUT.glob("*.webp")):
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")
