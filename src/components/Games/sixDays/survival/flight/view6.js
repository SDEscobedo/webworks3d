// Day 6 view: "The land fauna". One stretch of land in two ages of mammals.
//   The Miocene grassland (about 12 million years ago): rolling golden-green
//   grass plains under a wide warm sky, gallery woods of broadleaf trees
//   along the rivers. Herds of small three-toed horses and long-legged
//   camels graze; short-legged rhinos wallow at a waterhole; four-tusked
//   gomphotheres browse in the trees; bone-crushing dogs trot the plain;
//   crowned cranes wade; a giant tortoise plods. Far to the west a dark wall
//   of volcanic ash climbs the sky, the light dims and yellows, and grey ash
//   falls and dusts the grass.
//   The time jump: a burst of light, then the same land about 12 million
//   years later.
//   The mammoth steppe (about 20,000 years ago): a cold, dry, open plain of
//   pale straw grass and grey sage under a low sun and a hard blue sky, with
//   snow in the hollows and a few larches by the rivers; along the land's far
//   side the front of an ice sheet stands as a blue-white cliff. Woolly
//   mammoths, woolly rhinos, steppe bison, wild horses, reindeer and cave
//   lions; a hunters' camp with a mammoth-bone hut and a smoking hearth.
//   The blizzard: the sky closes to white, snow drives sideways off the ice,
//   drifts blow along the ground, the land whitens; mammoths huddle round a
//   calf, a fire glows in a shelter, an Arctic fox and a snowy owl sit it out.
//   The last portal: the storm clears to a bright, still sky.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { createFlightView } from './flightView.js';
import { fbm } from './world.js';
import { mixLook } from './view1.js';
import {
    PLANTS, landMaterial, instances, scatter, merge, xf, tube, shade, leaf, blob, cone, linearize,
    bodyGeometry, legPart, hornPart, createSpecies, createRivers, landLook, lookDirector, landOcean, createFall, jumpBurst, portalMarker, smooth,
} from './viewKit.js';

function rngOf(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- the looks ----------
const LOOKS = {
    // the Miocene plains: a warm afternoon, a big sky with fair-weather clouds
    grassland: landLook({ top: 0x3a78c8, hor: 0xd8e4e8, fog: 0xc8d4d0, low: 0xb0b8a8, sun: 0xfff0d0, sunEl: 0.62, sunAz: 2.2, cover: 0.35, density: 0.0021,
        deep: 0x1a4a68, shallow: 0x4a8a80, ground: 0x6a5a34, hemiSky: 0xb8d0e8, hemiK: 1.0, keyK: 2.2, under: 0x1a4a50, waterFog: 0x16404a, cloud: 0x98a2ae, cloudLit: 0xffffff, exposure: 0.95 }),
    // the ash arriving: a dim, yellow-grey light, the sun a pale disc
    grassAsh: landLook({ top: 0x6a6a68, hor: 0xb8a888, fog: 0x9a9080, low: 0x8a8070, sun: 0xffd8a0, sunEl: 0.55, sunAz: 2.2, sunK: 0.45, cover: 0.8, density: 0.0068,
        deep: 0x3a4044, shallow: 0x6a6a60, ground: 0x4a4434, hemiSky: 0xb0a890, hemiK: 0.85, key: 0xffd8a8, keyK: 1.4, under: 0x2a3030, waterFog: 0x2a2e2e, cloud: 0x6a645c, cloudLit: 0xc8b8a0, halo: 0.6, exposure: 1.0 }),
    // the mammoth steppe: cold, dry and clear; a low sun and a hard blue sky
    steppe: landLook({ top: 0x2a5ab0, hor: 0xd8e4f0, fog: 0xc8d4e0, low: 0xa8b4c0, sun: 0xfff0e0, sunEl: 0.32, sunAz: 3.6, cover: 0.25, density: 0.0018,
        deep: 0x1a3a54, shallow: 0x3a6a80, ground: 0x7a7468, hemiSky: 0xb8cce8, hemiK: 1.05, keyK: 2.0, under: 0x163a48, waterFog: 0x123440, cloud: 0x8a96a8, cloudLit: 0xfff4ec, exposure: 0.92 }),
    // the blizzard at its worst: white-out, flat grey light
    blizzard: landLook({ top: 0x8a96a4, hor: 0xd4dce4, fog: 0xc8d0d8, low: 0xbcc4cc, sun: 0xe8eef4, sunEl: 0.35, sunAz: 3.6, sunK: 0.25, cover: 1.0, density: 0.0125,
        deep: 0x3a4650, shallow: 0x5a6a74, ground: 0xb0b8c0, hemiSky: 0xd8e0e8, hemiK: 1.15, key: 0xdce4ec, keyK: 0.9, under: 0x2a3640, waterFog: 0x26323a, cloud: 0xa8b0b8, cloudLit: 0xe8eef4, disk: 0, halo: 0.2, exposure: 1.0 }),
    // the end of the ice age: the storm gone, a bright still sky
    thaw: landLook({ top: 0x3a7ad0, hor: 0xe4ecf4, fog: 0xd8e4ec, low: 0xb8c8d4, sun: 0xfff6ea, sunEl: 0.5, sunAz: 3.2, cover: 0.2, density: 0.0016,
        deep: 0x1a4a68, shallow: 0x4a8aa0, ground: 0x8a8070, hemiSky: 0xc0d8f0, hemiK: 1.1, keyK: 2.2, under: 0x1a4a58, waterFog: 0x16404a, cloud: 0x9aa4b0, cloudLit: 0xffffff, exposure: 0.95 }),
};
LOOKS.jump = LOOKS.grassland;
LOOKS.era0 = LOOKS.grassland;
LOOKS.era1 = LOOKS.steppe;
LOOKS.portal = LOOKS.thaw;
LOOKS.outcome = LOOKS.thaw;

// ---------- the land's colours ----------
const C = {
    floor: lin(0x7a7460), floor2: lin(0x4a5250), sand: lin(0xc8b890), mud: lin(0x6a5838),
    grass: lin(0xa8a050), grass2: lin(0x8a9440), gold: lin(0xc8b468), green: lin(0x6a8a38), soil: lin(0x7a6440), rock: lin(0x8a847a), rock2: lin(0x5e5a54),
    straw: lin(0xb0a47a), straw2: lin(0x8a8470), sage: lin(0x8a9078), tundra: lin(0x7a6a50), snow: lin(0xeef2f6), snow2: lin(0xd0dae4), gravel: lin(0x9a9488),
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
function landColors(world, sim) {
    const near = (x, z) => { const r = world.riverAt(x, z, 30); return r ? Math.max(0, 1 - (r.d - r.w) / 18) : 0; };
    // the Miocene grassland: gold and green grass, greener by the rivers
    const era0 = (x, h, z, slope) => {
        const n = fbm(x * 0.06, z * 0.06, 61, 3), m = fbm(x * 0.018, z * 0.018, 62, 3);
        if (h < -0.6) return tmp.copy(C.floor).lerp(C.floor2, smooth((-h - 3) / 10) + n * 0.2);
        if (h < 0.9) return tmp.copy(C.sand).lerp(C.mud, 0.3 + n * 0.5);
        tmp.copy(C.grass).lerp(C.gold, smooth((m - 0.45) * 3)).lerp(C.grass2, n * 0.4);
        tmp.lerp(C.green, near(x, z) * 0.75);
        tmp.lerp(C.soil, smooth((slope - 0.45) * 3) * 0.5);
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), Math.max(smooth((slope - 0.75) * 3), smooth((h - 30) / 12)) * 0.8);
        return tmp;
    };
    // the mammoth steppe: pale straw grass and grey sage; snow in the hollows,
    // on the high ground and toward the ice
    const era1 = (x, h, z, slope) => {
        const n = fbm(x * 0.06, z * 0.06, 63, 3), m = fbm(x * 0.02, z * 0.02, 64, 3);
        if (h < -0.6) return tmp.copy(C.floor).lerp(C.floor2, smooth((-h - 3) / 10));
        if (h < 0.9) return tmp.copy(C.gravel).lerp(C.mud, n * 0.4);
        tmp.copy(C.straw).lerp(C.straw2, n * 0.6).lerp(C.sage, smooth((m - 0.5) * 3) * 0.6);
        tmp.lerp(C.tundra, near(x, z) * 0.5);
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), smooth((slope - 0.7) * 3) * 0.7);
        const toIce = smooth((sim.iceLz(x, z) + 60) / 50);
        const snow = Math.max(smooth((h - 18) / 10), smooth((n - 0.62) * 6) * 0.8, toIce * 0.9);
        tmp.lerp(tmp2.copy(C.snow).lerp(C.snow2, n), snow * (1 - smooth((slope - 1.2) * 2) * 0.6));
        return tmp;
    };
    return { era0, era1 };
}

// the land's live cover: grey ash in the grassland, snow in the blizzard
const TERRAIN_DECL = /* glsl */ `
    uniform float uCover;
    uniform vec3 uCoverC;
    ${NOISE_GLSL}
`;
const TERRAIN_COLOR = /* glsl */ `{
    if (uCover > 0.0) {
        float landK = smoothstep(0.3, 1.2, vWPos.y);
        float n = fbm(vWPos.xz * 0.05);
        float up = smoothstep(0.45, 0.95, vWN.y);
        float k = clamp(uCover * (0.55 + 0.9 * n) * (0.35 + 0.65 * up) * 1.3, 0.0, 1.0) * landK;
        diffuseColor.rgb = mix(diffuseColor.rgb, uCoverC * (0.85 + 0.3 * fbm(vWPos.xz * 0.35)), k);
    }
}`;

// plants dusted by the ash or whitened by the snow
const COVER = { uCov6: { value: 0 }, uCov6C: { value: new THREE.Color(1, 1, 1) } };
function coverMaterial(a, shared, opts) {
    const m = landMaterial(a, shared, opts);
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
        base(sh, r);
        Object.assign(sh.uniforms, COVER);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform float uCov6; uniform vec3 uCov6C;`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                if (uCov6 > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, uCov6C, uCov6 * 0.6);`);
    };
    return m;
}

// ---------- the plants ----------
function createGrassland(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 7 + 9);
    const dense = quality.level > 1 ? 1 : 0.55;
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const group = new THREE.Group();
    const trees = coverMaterial(a, shared, { sway: 0.012 });
    const low = coverMaterial(a, shared, { sway: 0.09 });
    const plant = (kind, m, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, PLANTS[kind](rng), m, mine));
        }
    };
    // gallery woods along the rivers, a scatter of lone trees on the plain
    const bl = scatter(world, rng, Math.round(520 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 1 && h < 26 && sl < 3.5 && d > 2.5 ? (d < 26 ? 1 - d / 30 : 0.03) : 0; }, { gap: 5 });
    plant('broadleaf', trees, bl.map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, s: 7 + rng() * 7, sx: 1.2 + rng() * 0.5, sy: 0.85, color: new THREE.Color(0xa8c088).lerp(new THREE.Color(0xd8d8a0), rng()) })), 4);
    // the grass: tufts everywhere on the open plain, taller and greener by water
    const gr = scatter(world, rng, Math.round(9000 * dense), (x, h, z, sl) => (h > 0.9 && h < 30 && sl < 3.5 ? 0.85 : 0), { gap: 1.3 });
    plant('grass', low, gr.map((p) => { const wet = smooth(1 - riverD(p.x, p.z) / 25); return { ...p, y: p.y - 0.05, yaw: rng() * 6.283, s: 0.7 + rng() * 0.5 + wet * 0.5, sx: 1.4, color: new THREE.Color(0xd8c878).lerp(new THREE.Color(0xa8c070), wet * 0.8 + rng() * 0.25) }; }), 3);
    const sh = scatter(world, rng, Math.round(700 * dense), (x, h, z, sl) => (h > 1 && h < 24 && sl < 4 ? 0.35 : 0), { gap: 3 });
    plant('shrub', low, sh.map((p) => ({ ...p, yaw: rng() * 6.283, s: 1 + rng() * 1.4, color: new THREE.Color(0x8a9a5a).lerp(new THREE.Color(0xb0a868), rng()) })), 2);
    return { group };
}
function createSteppe(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 11 + 4);
    const dense = quality.level > 1 ? 1 : 0.55;
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const farIce = (x, z) => !sim.underIce(x, z);
    const group = new THREE.Group();
    const trees = coverMaterial(a, shared, { sway: 0.01 });
    const low = coverMaterial(a, shared, { sway: 0.12 });
    const plant = (kind, m, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, PLANTS[kind](rng), m, mine));
        }
    };
    // a few larches in the shelter of the river valleys
    const con = scatter(world, rng, Math.round(160 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 1.2 && h < 16 && sl < 3 && d > 2 && d < 22 && farIce(x, z) ? 0.6 : 0; }, { gap: 6 });
    plant('conifer', trees, con.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 5 + rng() * 5, sx: 0.7, color: new THREE.Color(0x8a9a78).lerp(new THREE.Color(0xb0b090), rng()) })), 2);
    // pale, dry grass and grey sage over the whole steppe
    const gr = scatter(world, rng, Math.round(8000 * dense), (x, h, z, sl) => (h > 0.9 && h < 24 && sl < 3.5 && farIce(x, z) ? 0.8 : 0), { gap: 1.4 });
    plant('grass', low, gr.map((p) => ({ ...p, y: p.y - 0.05, yaw: rng() * 6.283, s: 0.45 + rng() * 0.4, sx: 1.6, color: new THREE.Color(0xe0d4a8).lerp(new THREE.Color(0xb8b498), rng()) })), 3);
    const sh = scatter(world, rng, Math.round(1100 * dense), (x, h, z, sl) => (h > 0.9 && h < 22 && sl < 4 && farIce(x, z) ? 0.5 : 0), { gap: 2.4 });
    plant('shrub', low, sh.map((p) => ({ ...p, yaw: rng() * 6.283, s: 0.6 + rng() * 0.8, sy: 0.7, color: new THREE.Color(0x9aa090).lerp(new THREE.Color(0xb8b8a8), rng()) })), 2);
    // boulders the ice left behind
    const rk = scatter(world, rng, Math.round(160 * dense), (x, h, z, sl) => (h > 1 && h < 30 ? 0.4 : 0), { gap: 6 });
    plant('rock', trees, rk.map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, s: 0.8 + rng() * 2.2, sy: 0.7, color: new THREE.Color(0xa09a90).lerp(new THREE.Color(0x707070), rng()) })), 2);
    return { group };
}

// the front of the ice sheet: a blue-white cliff with a rising, crevassed top
function iceSheetGeometry(seed) {
    const NX = 150, NZ = 44, W = 1000, D = 700;
    const pos = [], col = [], idx = [];
    const white = new THREE.Color(0xf2f6fa), blue = new THREE.Color(0x9cc4dc), deep = new THREE.Color(0x6a9ab8), grey = new THREE.Color(0xb8c0c4), c = new THREE.Color();
    const front = (x) => Math.sin(x * 0.021 + seed) * 14 + Math.sin(x * 0.073 + seed * 2) * 5;
    for (let j = 0; j <= NZ; j++) {
        for (let i = 0; i <= NX; i++) {
            const x = (i / NX - 0.5) * W;
            const f = front(x);
            // rows packed toward the cliff
            const zz = -12 + (D + 12) * Math.pow(j / NZ, 1.7);
            const into = zz - f;
            const cliff = smooth(into / 7);
            const n = fbm(x * 0.03 + 9, zz * 0.03 + 3, 65, 3);
            const end = smooth((W / 2 - Math.abs(x)) / 120);
            let y = -10 + cliff * (58 + Math.min(into, 260) * 0.12 + n * 10) * end;
            // crevasses: shallow trenches across the top
            const cr = Math.max(0, Math.sin(x * 0.18 + zz * 0.05 + n * 4) - 0.85) * 18;
            if (into > 10) y -= cr;
            pos.push(x, y, zz);
            // the cliff face: blue, banded with dirty layers; the top: white
            const face = cliff > 0.05 && cliff < 0.97;
            if (face) {
                c.copy(blue).lerp(deep, 0.4 + 0.4 * Math.sin(y * 0.9 + n * 6));
                if (Math.sin(y * 2.3 + x * 0.02) > 0.82) c.lerp(grey, 0.5);
            } else c.copy(white).lerp(blue, cr > 0 ? 0.6 : n * 0.15);
            col.push(c.r, c.g, c.b);
        }
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return linearize(g);
}

// a hut of mammoth bones: a dome of hides over a frame of tusks and bones,
// a ring of stacked jaws round its base, a low doorway
function hutGeometry(rng) {
    const parts = [];
    const dome = xf(blob(2.6, 0x7a5a3e, 2, 0.08, 5), { p: [0, 0.3, 0], s: [1, 0.72, 1] });
    shade(dome, (c, x, y, z) => c.multiplyScalar(0.8 + 0.25 * Math.sin(x * 3 + z * 2.4) * Math.sin(y * 4)));
    parts.push(dome);
    // jaws and long bones stacked round the base
    for (let k = 0; k < 34; k++) {
        const an = (k / 34) * 6.283, r = 2.6 + rng() * 0.25;
        if (Math.abs(Math.atan2(Math.sin(an), Math.cos(an)) + Math.PI / 2) < 0.35) continue; // the doorway
        parts.push(xf(blob(0.42, 0xe0d4b8, 1, 0.3, k), { p: [Math.cos(an) * r, 0.25 + (k % 2) * 0.35, Math.sin(an) * r], s: [1.4, 0.5, 0.8], r: [0, -an, 0] }));
    }
    // tusks arched over the doorway and up the dome
    for (const s of [-1, 1]) {
        parts.push(tube([[s * 0.9, 0, -2.6], [s * 0.9, 1.4, -2.75], [s * 0.4, 2.3, -2.4], [s * 0.05, 2.55, -2.1]], [0.14, 0.12, 0.09, 0.05], 6, 0xe8dcc4));
        parts.push(tube([[s * 2.2, 0, 1.2], [s * 1.9, 1.6, 1.0], [s * 1.0, 2.4, 0.6]], [0.12, 0.1, 0.05], 6, 0xe0d4bc));
    }
    // the doorway: a dark opening
    parts.push(xf(blob(0.75, 0x1a1410, 1, 0.05, 2), { p: [0, 0.6, -2.45], s: [1, 1.2, 0.4] }));
    return linearize(merge(parts));
}

// ---------- the animals ----------
// four legs at body fractions fs (front) and bs (back); a trotting gait
function legs4(L, fs, bs, xs, legH, r, color, hoof, knee = 0.08) {
    const parts = [];
    for (const [sp, lp0, k] of [[fs, 0, knee], [bs, Math.PI, -knee]]) {
        for (const s of [-1, 1]) parts.push(legPart({ x: s * xs, y: 0, z: -L / 2 + sp * L, foot: -legH, r, color, sp, lp: lp0 + (s > 0 ? Math.PI : 0), knee: k, hoof }));
    }
    return parts;
}
const tail = (L, y, len, r, color, tuft) => {
    const z = L / 2;
    const out = [hornPart([[0, y, z - 0.05], [0, y - len * 0.45, z + len * 0.25], [0, y - len, z + len * 0.3]], [r, r * 0.8, r * 0.5], color, 1, 0.35)];
    if (tuft) out.push(xf(blob(r * 2.2, tuft, 1, 0.3, 4), { p: [0, y - len, z + len * 0.3], s: [1, 1.4, 1] }));
    return out;
};
// shaggy hair: strands hanging from the flanks and belly
function fringe(L, z0, z1, xs, y, len, color, n, rng) {
    const out = [];
    for (let i = 0; i < n; i++) {
        const z = z0 + (z1 - z0) * (i / (n - 1)) + (rng() - 0.5) * 0.1;
        for (const s of [-1, 1]) {
            const g = leaf(len * (0.8 + rng() * 0.4), 0.5 * L / n * 2.2, color, { segs: 3, droop: 0.05, shape: (t) => 1 - t * 0.6 });
            out.push(xf(g, { p: [s * xs, y, z], r: [0, Math.PI / 2, -Math.PI / 2 + s * 0.15] }));
        }
    }
    return out;
}
// a small three-toed horse (like Cormohipparion), dun with a dark mane
function horseGeometry({ L = 1.9, legH = 0.8, top = 0xa88058, belly = 0xd8c4a0, mane = 0x3a2a1e, stripes = 0 } = {}) {
    const parts = [...legs4(L, 0.36, 0.8, 0.13, legH, 0.055, top, 0x2a2018), ...tail(L, 0.08, 0.55, 0.05, mane)];
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.05, 0.7, -L / 2 + 0.2], [s * 0.06, 0.82, -L / 2 + 0.19]], [0.03, 0.01], top, 0.1));
    const g = bodyGeometry({
        len: L, top, belly, mottle: 0.05, stripes, stripeN: 14,
        prof: [[0, 0.07, 0.8, 1.1, 0.5], [0.08, 0.1, 0.75, 1.25, 0.6], [0.16, 0.1, 0.8, 1.2, 0.56], [0.28, 0.13, 0.75, 1.5, 0.3], [0.42, 0.25, 1, 1.1, 0.04], [0.62, 0.26, 1, 1.05, 0.02], [0.84, 0.25, 1, 1.1, 0.05], [1, 0.06, 1, 1, 0.06]],
        eyes: [0.1, 0.8, 0.35, 0.02], parts, rings: 18,
    });
    // the dark mane along the top of the neck, the dark muzzle
    return shade(g, (c, x, y, z) => { const sp = (z + L / 2) / L; if (sp > 0.12 && sp < 0.4 && y > 0.2 + (0.4 - sp) * 1.4 && Math.abs(x) < 0.05) c.set(mane); if (sp < 0.04) c.multiplyScalar(0.45); });
}
// a long-legged camel (like Procamelus): a long neck, no hump yet
function camelGeometry() {
    const L = 2.6, legH = 1.35, top = 0xc4a072, belly = 0xe0ccaa;
    const parts = [...legs4(L, 0.33, 0.8, 0.17, legH, 0.06, top, 0x4a3a2a, 0.12), ...tail(L, 0.08, 0.4, 0.04, top)];
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.06, 1.18, -L / 2 + 0.16], [s * 0.07, 1.28, -L / 2 + 0.17]], [0.03, 0.01], top, 0.1));
    return bodyGeometry({
        len: L, top, belly, mottle: 0.06,
        prof: [[0, 0.06, 0.8, 1.1, 0.98], [0.07, 0.1, 0.8, 1.1, 1.06], [0.13, 0.1, 0.8, 1.1, 1.0], [0.22, 0.1, 0.8, 1.2, 0.7], [0.32, 0.14, 0.8, 1.3, 0.25], [0.45, 0.3, 1, 1.15, 0.05], [0.65, 0.32, 1, 1.1, 0.08], [0.85, 0.28, 1, 1.1, 0.05], [1, 0.05, 1, 1, 0.05]],
        eyes: [0.09, 0.8, 0.35, 0.022], parts, rings: 20,
    });
}
// Teleoceras: a short-legged, barrel-bodied rhino with one small nose horn
function teleocerasGeometry() {
    const L = 3.7, legH = 0.62, top = 0x7a6c60, belly = 0x9a8c7c;
    const parts = [...legs4(L, 0.3, 0.78, 0.5, legH, 0.17, top, 0x3a342e, 0.04), ...tail(L, 0.25, 0.4, 0.05, top)];
    parts.push(hornPart([[0, 0.38, -L / 2 + 0.12], [0, 0.55, -L / 2 + 0.08], [0, 0.66, -L / 2 + 0.12]], [0.08, 0.05, 0.01], 0x5a4e44, 0.05));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.16, 0.62, -L / 2 + 0.55], [s * 0.2, 0.78, -L / 2 + 0.58]], [0.06, 0.02], top, 0.15));
    return bodyGeometry({
        len: L, top, belly, mottle: 0.1, spots: 0.05,
        prof: [[0, 0.18, 0.9, 1, 0.15], [0.08, 0.3, 0.9, 1.05, 0.25], [0.16, 0.36, 0.95, 1.05, 0.3], [0.25, 0.48, 1, 1, 0.2], [0.42, 0.68, 1.1, 0.95, 0.12], [0.62, 0.7, 1.1, 0.95, 0.1], [0.85, 0.55, 1, 1, 0.12], [1, 0.1, 1, 1, 0.15]],
        eyes: [0.12, 0.85, 0.35, 0.035], parts, rings: 18,
    });
}
// a gomphothere: an elephant relative with four tusks, a long lower jaw and a trunk
function gomphothereGeometry() {
    const L = 4.2, legH = 1.7, top = 0x6e625a, belly = 0x8a7e72;
    const parts = [...legs4(L, 0.3, 0.75, 0.55, legH, 0.27, top, 0x4a4038, 0.03), ...tail(L, 0.3, 0.9, 0.05, top)];
    const z0 = -L / 2;
    // upper tusks, curving down and forward
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.28, 0.1, z0 + 0.15], [s * 0.34, -0.5, z0 - 0.25], [s * 0.3, -0.9, z0 - 0.75]], [0.09, 0.07, 0.03], 0xe4d8bc, 0.05));
    // the long lower jaw with its short, flat tusks
    parts.push(hornPart([[0, -0.15, z0 + 0.3], [0, -0.55, z0 - 0.2], [0, -0.75, z0 - 0.75]], [0.2, 0.15, 0.1], top, 0.05));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.06, -0.75, z0 - 0.7], [s * 0.07, -0.8, z0 - 1.0]], [0.05, 0.03], 0xe4d8bc, 0.05));
    // the trunk lying along the jaw
    parts.push(hornPart([[0, 0.2, z0 + 0.05], [0, -0.3, z0 - 0.4], [0, -0.7, z0 - 0.9], [0, -1.1, z0 - 1.0]], [0.16, 0.12, 0.09, 0.06], top, 0.05, 0.25));
    for (const s of [-1, 1]) parts.push(xf(leaf(0.75, 0.7, 0x5e544c, { segs: 3, droop: 0.2 }), { p: [s * 0.45, 0.65, z0 + 0.55], r: [0, s > 0 ? 0.4 : Math.PI - 0.4, s * 0.25] }));
    return bodyGeometry({
        len: L, top, belly, mottle: 0.08,
        prof: [[0, 0.32, 0.85, 1, 0.3], [0.1, 0.55, 0.9, 1.1, 0.5], [0.2, 0.62, 1, 1.1, 0.35], [0.4, 0.92, 1, 1.08, 0.15], [0.62, 0.95, 1.05, 1.05, 0.1], [0.85, 0.75, 1, 1.05, 0.05], [1, 0.12, 1, 1, 0.1]],
        eyes: [0.1, 0.85, 0.4, 0.04], parts, rings: 18,
    });
}
// a dog: a bone-crushing dog (Aelurodon) or, small and white, an Arctic fox
function dogGeometry({ L = 1.5, legH = 0.52, top = 0x8a6a4a, belly = 0xc8ac88, head = 1, bushy = 0, ears = 0.07, mottle = 0.1 } = {}) {
    const parts = [...legs4(L, 0.33, 0.78, 0.1 * L / 1.5, legH, 0.045 * L / 1.5, top, null, 0.1)];
    parts.push(hornPart([[0, 0.1 * L, L / 2 - 0.05], [0, 0.02 * L, L / 2 + 0.25 * L], [0, -0.1 * L, L / 2 + 0.42 * L]], [0.05 * L * (1 + bushy * 2), 0.07 * L * (1 + bushy * 1.5), 0.03 * L * (1 + bushy)], top, 1, 0.3));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.06 * L, 0.3 * L, -L / 2 + 0.17 * L], [s * 0.07 * L, 0.3 * L + ears * L, -L / 2 + 0.15 * L]], [0.035 * L, 0.006], top, 0.1));
    return bodyGeometry({
        len: L, top, belly, mottle,
        prof: [[0, 0.035 * L, 0.8, 0.9, 0.18 * L], [0.07, 0.07 * L * head, 0.9, 1, 0.2 * L], [0.15, 0.1 * L * head, 1, 1, 0.22 * L], [0.25, 0.08 * L, 1, 1.2, 0.12 * L], [0.38, 0.14 * L, 1, 1.15, 0.02 * L], [0.6, 0.12 * L, 1, 1.1, 0.02 * L], [0.85, 0.12 * L, 1, 1.05, 0.03 * L], [1, 0.03 * L, 1, 1, 0.05 * L]],
        eyes: [0.1, 0.75, 0.4, 0.012 * L], parts, rings: 16,
    });
}
// a crowned crane: grey body, a black-and-white wing, a golden crest of bristles
function craneGeometry() {
    const parts = [];
    for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.07, y: 0, z: 0.05, foot: -0.95, r: 0.022, color: 0x2a2a2a, sp: 0.5, lp: s > 0 ? Math.PI : 0, knee: -0.08 }));
    // the long neck up to the head
    parts.push(hornPart([[0, 0.08, -0.2], [0, 0.4, -0.3], [0, 0.66, -0.26]], [0.06, 0.04, 0.035], 0x6a6e74, 0.05));
    parts.push(xf(blob(0.065, 0x1a1a1a, 1, 0.05, 2), { p: [0, 0.72, -0.28], s: [0.9, 1, 1.2] }));
    parts.push(xf(blob(0.04, 0xf0f0f0, 1, 0.05, 3), { p: [0, 0.71, -0.31], s: [1.3, 0.8, 0.8] }));
    parts.push(xf(blob(0.025, 0xc8302a, 1, 0.05, 4), { p: [0, 0.65, -0.3] }));
    parts.push(hornPart([[0, 0.7, -0.34], [0, 0.68, -0.39], [0, 0.66, -0.42]], [0.015, 0.01, 0.003], 0x2a2a2a, 0.05));
    for (let k = 0; k < 14; k++) {
        const an = (k / 14) * 6.283;
        parts.push(hornPart([[0, 0.77, -0.27], [Math.cos(an) * 0.06, 0.86, -0.27 + Math.sin(an) * 0.06], [Math.cos(an) * 0.1, 0.9, -0.27 + Math.sin(an) * 0.1]], [0.006, 0.006, 0.004], 0xe8c050, 0.05));
    }
    const g = bodyGeometry({
        len: 0.85, top: 0x7a7e84, belly: 0x8a8e94,
        prof: [[0, 0.07, 1, 1, 0.05], [0.2, 0.14, 1, 1.1, 0.02], [0.5, 0.16, 1, 1.05, 0], [0.8, 0.12, 1, 0.9, 0], [1, 0.03, 1.4, 0.5, -0.03]],
        parts, rings: 12, around: 10,
    });
    // the white wing panel and the dark tail
    return shade(g, (c, x, y, z) => { if (z > 0.1 && Math.abs(x) > 0.1 && y > -0.05) c.set(0xf0ece4); if (z > 0.36) c.set(0x3a3020); });
}
// a giant land tortoise
function tortoiseGeometry() {
    const parts = [...legs4(1.2, 0.3, 0.7, 0.34, 0.12, 0.09, 0x6a6448, null, 0)];
    const shell = xf(blob(0.6, 0x6a6040, 1, 0.04, 6), { p: [0, 0.18, 0], s: [0.85, 0.62, 1] });
    shade(shell, (c, x, y, z) => { const k = Math.abs(Math.sin(x * 7.5)) * Math.abs(Math.sin(z * 6.5)); c.multiplyScalar(0.7 + 0.5 * k); if (y < 0.05) c.set(0x4a4430); });
    parts.push(shell);
    parts.push(hornPart([[0, 0.05, -0.45], [0, 0.12, -0.65], [0, 0.18, -0.78]], [0.09, 0.08, 0.08], 0x7a7458, 0.05));
    return bodyGeometry({ len: 0.4, top: 0x6a6448, belly: 0x8a8460, prof: [[0, 0.05, 1, 1, 0], [1, 0.05, 1, 1, 0]], parts, rings: 4, around: 6 });
}
// a woolly mammoth: a domed head, a high shoulder, a sloping back, long
// spiralling tusks, small ears and a coat of long dark hair
function mammothGeometry(rng) {
    const L = 4.4, legH = 1.85, top = 0x6a4228, belly = 0x4a2c1a;
    const parts = [...legs4(L, 0.3, 0.76, 0.55, legH, 0.3, top, 0x2a1c14, 0.02), ...tail(L, -0.05, 0.6, 0.05, 0x3a2414, 0x2a1810)];
    const z0 = -L / 2;
    // the tusks: out, down, then curling up and in
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.28, 0.25, z0 + 0.2], [s * 0.5, -0.55, z0 - 0.35], [s * 0.78, -0.75, z0 - 1.05], [s * 0.72, -0.25, z0 - 1.6], [s * 0.4, 0.2, z0 - 1.7]], [0.12, 0.11, 0.09, 0.06, 0.02], 0xe8dcc0, 0.05));
    // the trunk, hanging and curling forward at the tip
    parts.push(hornPart([[0, 0.45, z0 + 0.08], [0, -0.2, z0 - 0.2], [0, -0.95, z0 - 0.25], [0, -1.45, z0 - 0.1], [0, -1.6, z0 - 0.3]], [0.22, 0.17, 0.12, 0.08, 0.06], 0x4a2c1a, 0.05, 0.2));
    for (const s of [-1, 1]) parts.push(xf(leaf(0.35, 0.32, 0x3a2414, { segs: 2, droop: 0.2 }), { p: [s * 0.5, 0.85, z0 + 0.45], r: [0, s > 0 ? 0.3 : Math.PI - 0.3, s * 0.4] }));
    // the hair: a long skirt along the flanks and belly
    parts.push(...fringe(L, z0 + 0.8, z0 + L - 0.5, 0.75, -0.25, 1.05, 0x3a2414, 9, rng));
    parts.push(...fringe(L, z0 + 0.4, z0 + 0.9, 0.45, 0.2, 0.8, 0x4a2e1c, 3, rng));
    const g = bodyGeometry({
        len: L, top, belly, mottle: 0.12,
        prof: [[0, 0.28, 0.9, 1, 0.45], [0.06, 0.55, 0.85, 1.3, 0.75], [0.15, 0.6, 0.95, 1.25, 0.65], [0.27, 0.98, 1, 1.18, 0.42], [0.5, 0.98, 1.05, 1.05, 0.12], [0.75, 0.82, 1, 1.05, -0.08], [0.94, 0.42, 1, 1, -0.08], [1, 0.08, 1, 1, -0.05]],
        eyes: [0.1, 0.85, 0.35, 0.04], parts, rings: 20, around: 12,
    });
    // streaks of hair down the body
    return shade(g, (c, x, y, z) => c.multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(x * 23 + z * 7)) * (0.6 + 0.4 * Math.sin(y * 9))));
}
// a woolly rhinoceros: a hump of muscle at the shoulders, a long flattened
// front horn swept forward, a second smaller horn, a shaggy brown coat
function woollyRhinoGeometry(rng) {
    const L = 3.6, legH = 0.95, top = 0x7a5c3e, belly = 0x5a4028;
    const parts = [...legs4(L, 0.3, 0.78, 0.45, legH, 0.17, top, 0x2a1e14, 0.04), ...tail(L, 0.2, 0.45, 0.05, top, 0x3a2818)];
    const z0 = -L / 2;
    parts.push(hornPart([[0, 0.05, z0 + 0.05], [0, 0.5, z0 - 0.2], [0, 0.85, z0 - 0.6], [0, 1.0, z0 - 1.0]], [0.13, 0.1, 0.06, 0.01], 0x3a3028, 0.05));
    parts.push(hornPart([[0, 0.22, z0 + 0.45], [0, 0.45, z0 + 0.4], [0, 0.55, z0 + 0.35]], [0.08, 0.05, 0.01], 0x3a3028, 0.05));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.15, 0.48, z0 + 0.8], [s * 0.18, 0.66, z0 + 0.82]], [0.05, 0.015], top, 0.12));
    parts.push(...fringe(L, z0 + 0.8, z0 + L - 0.4, 0.62, -0.25, 0.5, 0x5a4028, 8, rng));
    const g = bodyGeometry({
        len: L, top, belly, mottle: 0.12,
        prof: [[0, 0.16, 0.9, 1, -0.05], [0.08, 0.3, 0.9, 1.05, 0.1], [0.17, 0.38, 0.95, 1.05, 0.25], [0.3, 0.68, 1, 1.15, 0.28], [0.52, 0.72, 1.05, 1.02, 0.1], [0.78, 0.62, 1, 1.02, 0.08], [1, 0.1, 1, 1, 0.12]],
        eyes: [0.12, 0.85, 0.35, 0.03], parts, rings: 18,
    });
    return shade(g, (c, x, y, z) => c.multiplyScalar(0.85 + 0.25 * Math.abs(Math.sin(x * 19 + z * 8))));
}
// a steppe bison: a big shaggy hump and head, wide curved horns, a lean rump
function bisonGeometry(rng) {
    const L = 2.9, legH = 1.05, top = 0x5a3a24, belly = 0x3a2416;
    const parts = [...legs4(L, 0.3, 0.8, 0.28, legH, 0.09, 0x4a3020, 0x1a1410, 0.06), ...tail(L, 0.15, 0.55, 0.04, 0x4a3020, 0x2a1a10)];
    const z0 = -L / 2;
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.2, 0.35, z0 + 0.32], [s * 0.55, 0.42, z0 + 0.3], [s * 0.7, 0.62, z0 + 0.2], [s * 0.62, 0.8, z0 + 0.12]], [0.07, 0.05, 0.03, 0.01], 0x2a2420, 0.05));
    // the beard and the shaggy fore-quarters
    parts.push(...fringe(L, z0 + 0.25, z0 + 1.2, 0.32, -0.15, 0.5, 0x2e1c10, 5, rng));
    const g = bodyGeometry({
        len: L, top, belly, mottle: 0.1,
        prof: [[0, 0.16, 0.9, 1.05, 0.0], [0.08, 0.3, 0.95, 1.1, 0.15], [0.18, 0.4, 1, 1.15, 0.2], [0.32, 0.62, 1, 1.25, 0.28], [0.52, 0.52, 1, 1.05, 0.05], [0.78, 0.42, 0.9, 1.05, 0.02], [1, 0.08, 1, 1, 0.05]],
        eyes: [0.1, 0.85, 0.3, 0.025], parts, rings: 18,
    });
    // dark fore-quarters, a lighter tawny back half
    return shade(g, (c, x, y, z) => { const sp = (z + L / 2) / L; c.lerp(new THREE.Color(0x8a6440), smooth((sp - 0.45) * 4) * 0.55); });
}
// a cave lion: tawny, no mane, a tuft on the tail
function lionGeometry() {
    const L = 2.2, legH = 0.85, top = 0xc8a676, belly = 0xe4d4b4;
    const parts = [...legs4(L, 0.33, 0.8, 0.17, legH, 0.08, top, null, 0.1)];
    parts.push(hornPart([[0, 0.12, L / 2 - 0.05], [0, -0.1, L / 2 + 0.4], [0, -0.35, L / 2 + 0.7], [0, -0.3, L / 2 + 0.85]], [0.045, 0.04, 0.035, 0.03], top, 1, 0.3));
    parts.push(xf(blob(0.07, 0x3a2a1a, 1, 0.3, 4), { p: [0, -0.3, L / 2 + 0.88] }));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.11, 0.42, -L / 2 + 0.36], [s * 0.13, 0.5, -L / 2 + 0.37]], [0.05, 0.02], top, 0.1));
    return bodyGeometry({
        len: L, top, belly, mottle: 0.04,
        prof: [[0, 0.08, 0.9, 0.9, 0.25], [0.06, 0.15, 1, 1, 0.3], [0.14, 0.18, 1, 1.05, 0.3], [0.24, 0.16, 1, 1.2, 0.18], [0.38, 0.26, 1, 1.15, 0.03], [0.62, 0.22, 1, 1.1, 0.0], [0.85, 0.22, 1, 1.05, 0.04], [1, 0.06, 1, 1, 0.06]],
        eyes: [0.1, 0.75, 0.4, 0.02], parts, rings: 18,
    });
}
// a reindeer: grey-brown with a pale neck, long branching antlers
function reindeerGeometry() {
    const L = 1.9, legH = 0.95, top = 0x7a6a58, belly = 0xd8d0c0;
    const parts = [...legs4(L, 0.35, 0.8, 0.13, legH, 0.05, top, 0x2a2420, 0.08), ...tail(L, 0.12, 0.18, 0.04, 0xe8e4dc)];
    const z0 = -L / 2;
    for (const s of [-1, 1]) {
        const base = [s * 0.06, 0.66, z0 + 0.2];
        parts.push(hornPart([base, [s * 0.18, 0.95, z0 + 0.35], [s * 0.24, 1.25, z0 + 0.2], [s * 0.2, 1.42, z0 - 0.05]], [0.025, 0.02, 0.015, 0.008], 0xd8ccb0, 0.05));
        parts.push(hornPart([[s * 0.17, 0.92, z0 + 0.33], [s * 0.25, 1.05, z0 + 0.45]], [0.015, 0.006], 0xd8ccb0, 0.05));
        parts.push(hornPart([[s * 0.23, 1.2, z0 + 0.22], [s * 0.34, 1.3, z0 + 0.25]], [0.012, 0.005], 0xd8ccb0, 0.05));
        parts.push(hornPart([[s * 0.06, 0.7, z0 + 0.2], [s * 0.04, 0.78, z0 - 0.02], [s * 0.02, 0.75, z0 - 0.1]], [0.015, 0.012, 0.006], 0xd8ccb0, 0.05));
    }
    const g = bodyGeometry({
        len: L, top, belly, mottle: 0.06,
        prof: [[0, 0.07, 0.8, 1, 0.45], [0.08, 0.1, 0.8, 1.1, 0.55], [0.16, 0.1, 0.8, 1.15, 0.52], [0.28, 0.15, 0.85, 1.4, 0.3], [0.42, 0.24, 1, 1.1, 0.04], [0.65, 0.24, 1, 1.05, 0.02], [0.86, 0.23, 1, 1.05, 0.05], [1, 0.05, 1, 1, 0.06]],
        eyes: [0.1, 0.8, 0.35, 0.02], parts, rings: 18,
    });
    // the pale neck and flank
    return shade(g, (c, x, y, z) => { const sp = (z + L / 2) / L; if (sp > 0.18 && sp < 0.42) c.lerp(new THREE.Color(0xe8e2d4), 0.7); });
}
// a snowy owl sitting: white with dark flecks, yellow eyes
function owlGeometry() {
    const body = xf(blob(0.28, 0xf2f0ea, 1, 0.08, 3), { p: [0, 0.3, 0], s: [0.85, 1.2, 0.8] });
    shade(body, (c, x, y, z) => { if (Math.sin(x * 40) * Math.sin(y * 37 + z * 20) > 0.7) c.set(0x3a3a34); });
    const head = xf(blob(0.17, 0xf4f2ec, 1, 0.05, 5), { p: [0, 0.68, -0.02] });
    const parts = [body, head];
    for (const s of [-1, 1]) parts.push(xf(blob(0.03, 0xe8c030, 1, 0, 2), { p: [s * 0.07, 0.7, -0.17] }));
    parts.push(xf(cone(0.025, 0.06, 5, 0x2a2a2a), { p: [0, 0.65, -0.18], r: [-Math.PI / 2 - 0.3, 0, 0] }));
    return merge(parts);
}
// a person in sewn hides: legs, a hooded coat, arms
function personGeometry(coat = 0x7a5a3a) {
    const parts = [];
    for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.1, y: 0.85, z: 0, foot: 0, r: 0.075, color: 0x4a3a2a, sp: 0.6, lp: s > 0 ? Math.PI : 0, knee: 0.05 }));
    parts.push(hornPart([[0, 0.8, 0], [0, 1.15, 0], [0, 1.45, 0]], [0.19, 0.21, 0.17], coat, 0.5));
    for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.24, y: 1.4, z: 0, foot: 0.85, r: 0.06, color: coat, sp: 0.4, lp: s > 0 ? 0 : Math.PI, knee: -0.1 }));
    parts.push(xf(blob(0.13, 0xc89a78, 1, 0.05, 3), { p: [0, 1.62, -0.02] }));
    // the fur-edged hood
    parts.push(xf(blob(0.17, 0xb8a888, 1, 0.2, 7), { p: [0, 1.66, 0.04], s: [1, 1, 0.9] }));
    const g = merge(parts);
    // so the walker treats y = 0 as the feet: species set() places the origin at the ground
    return g;
}

// the ash cloud from the west: a dark, billowing wall climbing the sky, unfogged
function createAshWall(a) {
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { uTime: { value: 0 }, uK: { value: 0 } },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
            ${NOISE_GLSL}
            varying vec2 vUv; uniform float uTime, uK;
            void main() {
                float h = vUv.y;
                float top = 0.2 + 0.7 * uK;
                float n = fbm(vec2(vUv.x * 7.0 + uTime * 0.01, h * 3.5 - uTime * 0.015));
                float n2 = fbm(vec2(vUv.x * 19.0, h * 9.0 + uTime * 0.02));
                float edge = top + (n - 0.5) * 0.3;
                float a = (1.0 - smoothstep(edge - 0.1, edge, h)) * (1.0 - smoothstep(0.32, 0.5, abs(vUv.x - 0.5)));
                // lit billows on top, dark underneath
                float lit = smoothstep(edge - 0.25, edge, h) * n2;
                vec3 c = mix(vec3(0.24, 0.22, 0.2), vec3(0.66, 0.6, 0.52), clamp(lit * 1.4 + n * 0.25, 0.0, 1.0));
                gl_FragColor = vec4(c, a * clamp(uK * 3.0, 0.0, 1.0) * 0.96);
            }`,
    }));
    const mesh = new THREE.Mesh(a.track(new THREE.PlaneGeometry(1, 1)), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    mesh.visible = false;
    return { mesh, mat };
}

export function createDay6View(a, scene, camera, sim, renderer, quality) {
    const world = sim.world;
    const dir = lookDirector(sim, LOOKS);
    const look = dir.look;
    const cols = landColors(world, sim);
    const ocean6 = landOcean();
    const terrU = { uEra: { value: sim.era }, uCover: { value: 0 }, uCoverC: { value: new THREE.Color(1, 1, 1) } };
    COVER.uCov6.value = 0;
    const ASH_C = lin(0xa8a49c), SNOW_C = lin(0xf2f6fa);
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        noVents: true,
        ownLife: true,
        ocean: ocean6.ext,
        terrain: { uniforms: terrU, decl: TERRAIN_DECL, color: TERRAIN_COLOR, colorAt: (x, h, z, sl) => cols.era0(x, h, z, sl), colorAtB: (x, h, z, sl) => cols.era1(x, h, z, sl), maxSegs: quality.level > 1 ? 190 : 130 },
        create({ smoke, glow, shared }) {
            const group = new THREE.Group();
            scene.add(group);
            const site = (id) => sim.allSites.find((s) => s.id === id);
            const rng = rngOf(sim.seed * 5 + 17);

            const rivers = createRivers(a, world, shared, { clear: 0x3a6070, mud: 0x6a5a3a });
            group.add(rivers.group);
            const grass = createGrassland(a, sim, shared, quality);
            const steppe = createSteppe(a, sim, shared, quality);
            group.add(grass.group, steppe.group);

            // ---------- the ice sheet ----------
            const iceMat = landMaterial(a, shared, { sway: 0, rough: 0.35 });
            const ice = new THREE.Mesh(a.track(iceSheetGeometry(sim.seed % 97)), iceMat);
            const ia = Math.atan2(sim.iceP.z - sim.main.z, sim.iceP.x - sim.main.x);
            ice.position.set(sim.iceP.x, 0, sim.iceP.z);
            ice.rotation.y = Math.atan2(Math.cos(ia), Math.sin(ia));
            group.add(ice);

            // ---------- the huts ----------
            const hutMat = coverMaterial(a, shared, { sway: 0 });
            const huts = [];
            for (const id of ['hunters', 'hut']) {
                const s = site(id);
                if (!s) continue;
                const m = new THREE.Mesh(a.track(hutGeometry(rng)), hutMat);
                m.position.set(s.x + 4, world.height(s.x + 4, s.z) - 0.2, s.z);
                m.rotation.y = rng() * 6.283;
                group.add(m);
                huts.push({ m, s, hearth: { x: s.x - 2, z: s.z + 2 } });
            }

            // ---------- the animals ----------
            const horse = createSpecies(a, shared, horseGeometry(), 6, { walk: 1, rate: 3.2 });
            const camel = createSpecies(a, shared, camelGeometry(), 4, { walk: 1, rate: 2.2 });
            const tele = createSpecies(a, shared, teleocerasGeometry(), 5, { walk: 1, rate: 2 });
            const gomph = createSpecies(a, shared, gomphothereGeometry(), 3, { walk: 1, rate: 1.4 });
            const dog = createSpecies(a, shared, dogGeometry(), 3, { walk: 1, rate: 3.6 });
            const crane = createSpecies(a, shared, craneGeometry(), 4, { walk: 1, rate: 2.4 });
            const tort = createSpecies(a, shared, tortoiseGeometry(), 2, { walk: 1, rate: 1.2 });
            const mam = createSpecies(a, shared, mammothGeometry(rng), 11, { walk: 1, rate: 1.3 });
            const wrh = createSpecies(a, shared, woollyRhinoGeometry(rng), 2, { walk: 1, rate: 1.8 });
            const bison = createSpecies(a, shared, bisonGeometry(rng), 8, { walk: 1, rate: 2.2 });
            const whorse = createSpecies(a, shared, horseGeometry({ L: 2.2, legH: 0.95, top: 0xb08c5a, belly: 0xe0cca4, mane: 0x2a1e14, stripes: 0.06 }), 7, { walk: 1, rate: 3 });
            const lion = createSpecies(a, shared, lionGeometry(), 3, { walk: 1, rate: 2.6 });
            const deer = createSpecies(a, shared, reindeerGeometry(), 8, { walk: 1, rate: 3 });
            const fox = createSpecies(a, shared, dogGeometry({ L: 0.75, legH: 0.24, top: 0xf2f2ec, belly: 0xffffff, head: 1.1, bushy: 1, ears: 0.05, mottle: 0.02 }), 2, { walk: 1, rate: 5 });
            const owl = createSpecies(a, shared, owlGeometry(), 1, {});
            const people = createSpecies(a, shared, personGeometry(), 5, { walk: 1, rate: 3.4 });
            const all = [horse, camel, tele, gomph, dog, crane, tort, mam, wrh, bison, whorse, lion, deer, fox, owl, people];
            all.forEach((sp) => group.add(sp.mesh));
            const herd = (n, rr) => Array.from({ length: n }, (_, i) => ({ dx: (rng() - 0.5) * rr, dz: (rng() - 0.5) * rr, ph: rng() * 6.283, sp: 0.8 + rng() * 0.4, s: 0.88 + rng() * 0.24, i }));
            const H = {
                horse: herd(6, 16), camel: herd(4, 14), tele: herd(5, 14), gomph: herd(3, 14), dog: herd(3, 8), crane: herd(4, 8), tort: herd(2, 4),
                mam: herd(6, 22), wrh: herd(2, 8), bison: herd(8, 22), whorse: herd(7, 18), lion: herd(3, 8), deer: herd(8, 20), fox: herd(1, 0), people: herd(4, 10),
            };
            // the young: smaller members in each herd
            H.mam[5].s = 0.5; H.horse[5].s = 0.6; H.bison[7].s = 0.55; H.deer[7].s = 0.6;
            const prev = new Map();
            const visible = (s) => s && !s.gone && !s.hidden && s.era === sim.era;
            const walker = (sp, list, s, legH, scale = 1, off = 0) => list.forEach((h, i) => {
                if (!visible(s)) { sp.hide(i + off); return; }
                const run = s.running ? 1 : 0;
                const x = s.x + h.dx + Math.sin(sim.t * 0.07 * h.sp + h.ph) * 2, z = s.z + h.dz + Math.cos(sim.t * 0.06 * h.sp + h.ph) * 2;
                const key = sp.mesh.id * 100 + i + off, p = prev.get(key) || { x, z, yaw: h.ph };
                const vx = x - p.x, vz = z - p.z, v = Math.hypot(vx, vz);
                const yaw = v > 1e-4 ? Math.atan2(vx, -vz) : p.yaw;
                const ny = p.yaw + Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * (run ? 0.3 : 0.1);
                prev.set(key, { x, z, yaw: ny });
                const k = scale * h.s;
                sp.set(i + off, x, Math.max(0, world.height(x, z)) + legH * k, z, ny, k, Math.min(1, v * 60 * (run ? 0.6 : 1.5) + 0.2));
            });

            // ---------- the ash cloud, the ash fall, the snow ----------
            const ashWall = createAshWall(a);
            scene.add(ashWall.mesh);
            const ashS = site('ashcloud');
            const ashDir = new THREE.Vector2(ashS ? ashS.x - sim.main.x : -1, ashS ? ashS.z - sim.main.z : 0).normalize();
            const ashFall = createFall(a, quality, { color: 0xb8b0a4, size: 0.25, speed: 1.4, n: 1200 });
            const snow = createFall(a, quality, { color: 0xf6f8fa, size: 0.38, speed: 3.5, n: 2000 });
            group.add(ashFall.points, snow.points);

            let era = -1;
            const setEra = (e) => {
                era = e;
                terrU.uEra.value = e;
                grass.group.visible = e === 0;
                steppe.group.visible = e === 1;
                ice.visible = e === 1;
                huts.forEach((h) => { h.m.visible = e === 1; });
                rivers.u.uMudK.value = e === 0 ? 0.15 : 0.3;
                terrU.uCoverC.value.copy(e === 0 ? ASH_C : SNOW_C);
                COVER.uCov6C.value.copy(e === 0 ? ASH_C : SNOW_C);
                ocean6.setPatch(0, 0, 0, 1, 0, 0x8a8a80);
            };
            setEra(sim.era);
            let lastEnvStep = -1;
            return {
                event(e) {
                    if (e.type === 'jump') jumpBurst(glow, sim.craft);
                    if (e.type === 'bolt') {
                        // dust kicked up as the herd runs
                        for (let i = 0; i < 24; i++) smoke.emit({ x: e.x + (Math.random() - 0.5) * 10, y: world.height(e.x, e.z) + 0.6, z: e.z + (Math.random() - 0.5) * 10, vx: (e.tx - e.x) * 0.04 + (Math.random() - 0.5) * 2, vz: (e.tz - e.z) * 0.04 + (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, life: 2.2, size: 1.6, grow: 2.4, color: era === 0 ? 0xc8b890 : 0xe8ecf0, alpha: 0.5, drag: 0.6 });
                    }
                },
                prepare(dt) {
                    if (sim.era !== era) setEra(sim.era);
                    const moving = dir.update(dt);
                    // the grassland dims under the ash; the steppe whites out in the blizzard
                    if (sim.phase === 'grassland') { mixLook(look, LOOKS.grassland, LOOKS.grassAsh, smooth(sim.ash * 1.2)); const st = Math.floor(sim.ash * 10); if (st !== lastEnvStep) { lastEnvStep = st; look.envVersion++; } }
                    else if (sim.phase === 'blizzard') { mixLook(look, LOOKS.steppe, LOOKS.blizzard, smooth(Math.min(1, 0.25 + sim.blizzard * 1.1))); const st = Math.floor(sim.blizzard * 10); if (st !== lastEnvStep) { lastEnvStep = st; look.envVersion++; } }
                    else if (!moving) { const L = LOOKS[sim.phase] || LOOKS[`era${sim.era}`]; look.fogColor.copy(L.fogColor); look.fogDensity = L.fogDensity; look.exposure = L.exposure; }
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    // ---------- the Miocene plains ----------
                    walker(horse, H.horse, site('horses'), 0.8);
                    walker(camel, H.camel, site('camels'), 1.35);
                    walker(tele, H.tele, site('teleoceras'), 0.62);
                    walker(gomph, H.gomph, site('gomphothere'), 1.7);
                    walker(dog, H.dog, site('aelurodon'), 0.52);
                    walker(crane, H.crane, site('crane'), 0.95);
                    walker(tort, H.tort, site('tortoise'), 0.12, 1.4);
                    // ---------- the mammoth steppe ----------
                    walker(mam, H.mam, site('mammoths'), 1.85);
                    walker(wrh, H.wrh, site('woollyrhino'), 0.95);
                    walker(bison, H.bison, site('bison'), 1.05);
                    walker(whorse, H.whorse, site('wildhorses'), 0.95);
                    walker(lion, H.lion, site('cavelion'), 0.85);
                    walker(deer, H.deer, site('reindeer'), 0.95);
                    // the hunters round their camp
                    const camp = site('hunters');
                    H.people.forEach((h, i) => {
                        if (!visible(camp) || sim.phase === 'blizzard') { people.hide(i); return; }
                        const an = t * 0.05 * h.sp + h.ph, r = 4 + (i % 2) * 3;
                        const busy = Math.sin(t * 0.2 + h.ph) > 0.2;
                        const x = camp.x - 2 + Math.cos(an) * r, z = camp.z + 2 + Math.sin(an) * r;
                        people.set(i, x, Math.max(0, world.height(x, z)), z, busy ? -an : -an + Math.PI / 2, 1, busy ? 0 : 0.7);
                    });
                    people.hide(4);
                    // ---------- the blizzard ----------
                    // the huddle: grown mammoths in a ring facing out, a calf in the middle
                    const hd = site('huddle');
                    for (let i = 0; i < 5; i++) {
                        if (!visible(hd)) { mam.hide(6 + i); continue; }
                        if (i === 4) { mam.set(10, hd.x, world.height(hd.x, hd.z) + 1.85 * 0.5, hd.z, 0.4, 0.5, 0.1); continue; }
                        const an = (i / 4) * 6.283 + 0.3, x = hd.x + Math.cos(an) * 3.2, z = hd.z + Math.sin(an) * 3.2;
                        mam.set(6 + i, x, world.height(x, z) + 1.85, z, Math.atan2(Math.cos(an), -Math.sin(an)), 1, 0.05 + 0.05 * Math.sin(t + i));
                    }
                    const fx = site('arcticfox');
                    if (visible(fx)) { const x = fx.x + Math.sin(t * 0.3) * 1.5, z = fx.z; fox.set(0, x, world.height(x, z) + 0.24 * 1.2, z, Math.cos(t * 0.3) > 0 ? Math.PI / 2 : -Math.PI / 2, 1.2, 0.6); } else fox.hide(0);
                    fox.hide(1);
                    const ow = site('snowyowl');
                    if (visible(ow)) owl.set(0, ow.x, world.height(ow.x, ow.z) + 0.1, ow.z, Math.sin(t * 0.4) * 1.2, 1.4, 0); else owl.hide(0);
                    all.forEach((sp) => sp.commit());

                    // ---------- the hearths ----------
                    for (const h of huts) {
                        if (era !== 1 || (h.s.id === 'hut' && h.s.hidden)) continue;
                        if (Math.hypot(h.hearth.x - cp.x, h.hearth.z - cp.z) > 220) continue;
                        const y = world.height(h.hearth.x, h.hearth.z);
                        if (Math.random() < dt * 14 * quality.particles) glow.emit({ x: h.hearth.x + (Math.random() - 0.5) * 0.6, y: y + 0.3, z: h.hearth.z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 0.5, vz: (Math.random() - 0.5) * 0.5, vy: 1.5 + Math.random() * 1.5, life: 0.7, size: 0.5 + Math.random() * 0.4, color: Math.random() < 0.6 ? 0xffa040 : 0xffe0a0, alpha: 1, drag: 0.5 });
                        if (Math.random() < dt * 3 * quality.particles) smoke.emit({ x: h.hearth.x, y: y + 1.2, z: h.hearth.z, vx: 0.6 + sim.blizzard * 4, vz: 0.3, vy: 1.6 + Math.random(), life: 6, size: 1.2, grow: 2.2, color: 0x8a8480, alpha: 0.35, drag: 0.2, lift: 0.2 });
                    }

                    // ---------- the ash ----------
                    const ash = sim.phase === 'grassland' ? sim.ash : 0;
                    ashWall.mesh.visible = era === 0 && ash > 0;
                    if (ashWall.mesh.visible) {
                        const D = 1300;
                        ashWall.mesh.position.set(cp.x + ashDir.x * D, 260, cp.z + ashDir.y * D);
                        ashWall.mesh.scale.set(2000, 760, 1);
                        ashWall.mesh.lookAt(cp.x, 260, cp.z);
                        ashWall.mat.uniforms.uK.value = Math.min(1, ash * 1.6);
                        ashWall.mat.uniforms.uTime.value = t;
                    }
                    ashFall.update(dt, cp, era === 0 ? smooth((ash - 0.25) * 1.6) * 0.85 : 0, { x: -ashDir.x * 1.5, z: -ashDir.y * 1.5 });
                    // ---------- the snow ----------
                    const bz = sim.phase === 'blizzard' ? sim.blizzard : 0;
                    const wind = 2 + bz * 16;
                    snow.update(dt, cp, era === 1 && sim.phase === 'blizzard' ? 0.3 + 0.65 * smooth(bz * 1.5) : 0, { x: sim.windDir.x * wind, z: sim.windDir.z * wind });
                    // drifting snow blown along the ground
                    if (bz > 0.15 && Math.random() < dt * 8 * bz * quality.particles) {
                        const an = Math.random() * 6.283, r = 8 + Math.random() * 60, x = cp.x + Math.cos(an) * r, z = cp.z + Math.sin(an) * r, hgt = world.height(x, z);
                        if (hgt > 0.5) smoke.emit({ x, y: hgt + 0.5, z, vx: sim.windDir.x * wind * 0.8, vz: sim.windDir.z * wind * 0.8, vy: 0.4, life: 2.5, size: 2.2, grow: 2.4, color: 0xf4f6f8, alpha: 0.45, drag: 0.1 });
                    }
                    // the cover on the land and the plants
                    const cover = era === 0 ? smooth((ash - 0.3) * 1.5) * 0.9 : smooth(bz * 1.3) * 0.85;
                    terrU.uCover.value = cover;
                    COVER.uCov6.value = cover;
                },
                markers(add) {
                    portalMarker(sim, add);
                },
            };
        },
    });
}
