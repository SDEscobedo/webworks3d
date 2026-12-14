// Day 3 view: "The land". One stretch of coast, seen twice.
//   The new land (about 2.2 billion years ago): bare grey rock weathering
//   to rust-red, pale gravel bars in braided rivers, boulder fields, a
//   waterfall in its mist, a brown flash flood racing down the survey river
//   to a muddy plume in the sea.
//   The time jump: a burst of light at the portal, then the same coast
//   about 380 million years ago, in the Late Devonian.
//   The first forests: Archaeopteris woods (the first trees with wood and
//   leaves much like ours), Wattieza-like cladoxylopsid groves along the
//   rivers, low early plants on the ground, spore clouds drifting over the
//   canopy, Tiktaalik in the shallows of a river mouth, reefs on the shelf
//   with corals, crinoids, goniatites, fish and an armoured Dunkleosteus.
//   The Kellwasser crisis: runoff colours the sea, a bloom spreads off a
//   river mouth and dead, oxygen-less water creeps out over the shelf,
//   greying the reefs it reaches.
import * as THREE from 'three';
import { lin } from './gfx.js';
import { createFlightView } from './flightView.js';
import { fbm } from './world.js';
import { riverPoint } from './landWorld.js';
import {
    PLANTS, landMaterial, instances, linearize, scatter, merge, xf, tube, blob, cone, leaf, shade,
    bodyGeometry, finPart, createSpecies, createRivers, landLook, lookDirector, landOcean, jumpBurst, portalMarker, smooth,
} from './viewKit.js';

// a seeded random source for the view (the same world looks the same each time)
function rngOf(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- the looks ----------
const LOOKS = {
    // a dusty, pale sky over bare land; the air has some oxygen by now
    land: landLook({ top: 0x5a84b8, hor: 0xcdc4b0, fog: 0xc4b9a4, low: 0xb8ab94, sun: 0xfff0dc, sunEl: 0.7, sunAz: 0.9, cover: 0.3, density: 0.0030,
        deep: 0x1f4a5e, shallow: 0x4e8e88, ground: 0x6e5444, hemiSky: 0xc8d4e4, under: 0x1a4a52, waterFog: 0x1a4650, cloud: 0x9a9690, cloudLit: 0xf6f0e6 }),
    // the Devonian: a clear blue sky over green lowlands
    forest: landLook({ top: 0x3b74c6, hor: 0xaccbe2, fog: 0xa6c0cf, sun: 0xfff6e8, sunEl: 0.8, sunAz: 0.6, cover: 0.42, density: 0.0031,
        deep: 0x194763, shallow: 0x2f8c8a, ground: 0x3a4a2c, hemiSky: 0xb8d4f0, under: 0x174a52, waterFog: 0x15404a }),
    // the Kellwasser crisis: a warm, hazy, close air over a stained sea
    kellwasser: landLook({ top: 0x6a88a2, hor: 0xc4c4a6, fog: 0xb6b898, low: 0xa8a888, sun: 0xffe2b8, sunEl: 0.42, sunAz: 1.4, cover: 0.62, density: 0.0044, exposure: 0.92,
        deep: 0x24423a, shallow: 0x4c7a58, ground: 0x3a4028, hemiSky: 0xc8ccc0, keyK: 1.7, under: 0x2a4a3a, waterFog: 0x22402e, cloud: 0x8a8a80, cloudLit: 0xf0e8d4 }),
};
LOOKS.jump = LOOKS.land;
LOOKS.era0 = LOOKS.land;
LOOKS.era1 = LOOKS.forest;
LOOKS.portal = LOOKS.kellwasser;
LOOKS.outcome = LOOKS.kellwasser;

// ---------- the land's colours, before and after the jump ----------
const C = {
    floor: lin(0x7a7260), floor2: lin(0x5e5a4c), sand: lin(0xcab890), wet: lin(0x7c6e58),
    rock: lin(0x7c7670), rock2: lin(0x5a5550), rust: lin(0xa0482c), rust2: lin(0x7c3a26), gravel: lin(0xb8ac94), crust: lin(0x4a4a34),
    forest: lin(0x2c4420), forest2: lin(0x3e5a26), moss: lin(0x56702e), bank: lin(0x5e4a32), heath: lin(0x6a6a3a), reefSand: lin(0xd8cca8),
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
function landColors(world, sim) {
    const mats = sim.allSites.find((s) => s.id === 'land-mats');
    const near = (x, z) => { const r = world.riverAt(x, z, 26); return r ? Math.max(0, 1 - (r.d - r.w) / 14) : 0; };
    const era0 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 31, 3), m = fbm(x * 0.021, z * 0.021, 32, 3);
        if (h < -0.8) return tmp.copy(C.floor).lerp(C.floor2, n);
        if (h < 0.9) return tmp.copy(C.wet).lerp(C.sand, n * 0.6 * (1 - slope));
        // bare rock, weathered rust-red in bands (the first red beds); gravel by the rivers
        tmp.copy(C.rock).lerp(C.rock2, n * 0.7 + slope * 0.3);
        const red = smooth((m - 0.48) * 5) * (1 - slope * 0.5);
        tmp.lerp(tmp2.copy(C.rust).lerp(C.rust2, n), red * 0.8);
        tmp.lerp(C.gravel, near(x, z) * 0.75 * (1 - slope));
        if (mats) { const d = Math.hypot(x - mats.x, z - mats.z) / 22; if (d < 1) tmp.lerp(C.crust, (1 - d) * (1 - d) * 0.8 * (0.6 + 0.4 * n)); }
        return tmp;
    };
    const era1 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 31, 3), m = fbm(x * 0.03, z * 0.03, 33, 3);
        if (h < -0.8) return tmp.copy(C.floor).lerp(C.reefSand, n * 0.4).lerp(C.floor2, 0.3);
        if (h < 0.9) return tmp.copy(C.bank).lerp(C.sand, n * 0.4 * (1 - slope));
        // forest floor on the low ground, heath higher up, bare rock on the steep and the high
        tmp.copy(C.forest).lerp(C.forest2, n);
        tmp.lerp(C.moss, smooth((m - 0.55) * 4) * 0.5);
        tmp.lerp(C.heath, smooth((h - 22) / 18));
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rust2, smooth((m - 0.5) * 4) * 0.5), Math.max(smooth((slope - 0.45) * 3), smooth((h - 40) / 15)));
        tmp.lerp(C.bank, near(x, z) * 0.6 * (1 - slope));
        return tmp;
    };
    return { era0, era1 };
}

// ---------- the forests (after the jump) ----------
function createForests(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 7 + 3);
    const dense = quality.level > 1 ? 1 : 0.55;
    const site = (id) => sim.allSites.find((s) => s.id === id);
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const patch = (x, z) => smooth((fbm(x * 0.012, z * 0.012, 41, 3) - 0.36) * 4);
    const group = new THREE.Group();
    const leafy = landMaterial(a, shared, { sway: 0.012 });
    const stiff = landMaterial(a, shared, { sway: 0.004 });
    const ground = landMaterial(a, shared, { sway: 0.05 });
    const species = [];
    const plant = (kind, mat, items, variants = 3) => {
        // a few variants of each plant, each its own instanced mesh
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (!mine.length) continue;
            const mesh = instances(a, PLANTS[kind](rng), mat, mine);
            group.add(mesh);
            species.push(mesh);
        }
    };
    const green = (lo, hi) => { const c = new THREE.Color(lo).lerp(new THREE.Color(hi), rng()); return c; };
    // Archaeopteris woods on the drier ground
    const arch = scatter(world, rng, Math.round(900 * dense), (x, h, z, sl) => (h > 2.5 && h < 34 && sl < 4.5 && riverD(x, z) > 6 ? patch(x, z) * (1 - sl / 6) : 0), { gap: 4 });
    const a0 = site('archaeopteris');
    if (a0) for (let i = 0; i < 26; i++) { const an = rng() * 6.283, d = 6 + rng() * 26, x = a0.x + Math.cos(an) * d, z = a0.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.8 && riverD(x, z) > 3) arch.push({ x, y: h, z }); }
    plant('archaeopteris', leafy, arch.map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, s: 13 + rng() * 11, sx: 0.9 + rng() * 0.3, color: green(0xd8e8c8, 0xfff8e0) })), 4);
    // cladoxylopsid groves along the rivers
    const clad = scatter(world, rng, Math.round(520 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 0.6 && h < 12 && sl < 4 && d > 2 && d < 26 ? 1 - d / 30 : 0; }, { gap: 3 });
    const c0 = site('cladoxylopsid');
    if (c0) for (let i = 0; i < 30; i++) { const an = rng() * 6.283, d = 3 + rng() * 16, x = c0.x + Math.cos(an) * d, z = c0.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.5 && riverD(x, z) > 1.5) clad.push({ x, y: h, z }); }
    plant('wattieza', stiff, clad.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 7 + rng() * 4.5, color: green(0xe0e0c8, 0xffffff) })), 3);
    // the first seed plants (by the seed site, and here and there)
    const seed = site('seed');
    const ferns = scatter(world, rng, Math.round(160 * dense), (x, h, z, sl) => (h > 1.5 && h < 16 && sl < 3.5 ? 0.3 : 0), { gap: 6 });
    if (seed) for (let i = 0; i < 22; i++) { const an = rng() * 6.283, d = 1.5 + rng() * 9, x = seed.x + Math.cos(an) * d, z = seed.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.6) ferns.push({ x, y: h, z }); }
    plant('seedFern', ground, ferns.map((p) => ({ ...p, yaw: rng() * 6.283, s: 2.6 + rng() * 1.6, color: green(0xd0e0b8, 0xffffff) })), 2);
    // low early plants carpet the ground: tufts of leafless green stems
    const tufts = scatter(world, rng, Math.round(2600 * dense), (x, h, z, sl) => (h > 0.7 && h < 30 && sl < 5 && riverD(x, z) > 1 ? 0.8 : 0), { gap: 2.2 });
    plant('grass', ground, tufts.map((p) => ({ ...p, yaw: rng() * 6.283, s: 0.9 + rng() * 0.9, color: green(0x6a9a40, 0x9ab858) })), 2);
    group.visible = false;
    return { group };
}

// boulders on the bare land (both eras)
function createBoulders(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 13 + 1);
    const items = scatter(world, rng, quality.level > 1 ? 700 : 380, (x, h, z, sl) => (h > 1 && sl > 1.2 ? Math.min(1, sl / 6) : h > 1 ? 0.15 : 0), { gap: 3 });
    const mat = landMaterial(a, shared, { rough: 0.95, side: THREE.FrontSide, flat: true });
    const group = new THREE.Group();
    for (let v = 0; v < 3; v++) {
        const mine = items.filter((_, i) => i % 3 === v).map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, tilt: (rng() - 0.5) * 0.5, s: 0.8 + rng() * 2.4, sy: 0.6 + rng() * 0.4, color: new THREE.Color(0x8a8580).lerp(new THREE.Color(0xa0603e), rng() * 0.5) }));
        group.add(instances(a, PLANTS.rock(rng), mat, mine));
    }
    return { group };
}

// ---------- the reefs ----------
// One reef: stromatoporoid mounds, tabulate and rugose corals, crinoid
// meadows and sponges on the seabed round a site.
function reefGeometry(world, s, rng) {
    const parts = [];
    const R = s.r * 1.8;
    const at = (d) => { const an = rng() * 6.283, r = Math.sqrt(rng()) * d; const x = Math.cos(an) * r, z = Math.sin(an) * r; return [x, world.height(s.x + x, s.z + z) - s.y, z]; };
    for (let i = 0; i < 26; i++) { // stromatoporoid mounds: layered domes
        const [x, y, z] = at(R), r = 0.8 + rng() * 1.6;
        const g = xf(blob(r, 0xffffff, 1, 0.12, i), { p: [x, y + r * 0.2, z], s: [1, 0.55, 1] });
        parts.push(shade(g, (c, px, py) => c.set(0xd8c098).multiplyScalar(0.8 + 0.2 * Math.sin(py * 9))));
    }
    for (let i = 0; i < 22; i++) { // tabulate corals: flat plates and branching heads
        const [x, y, z] = at(R), col = [0xe8906a, 0xf0b070, 0xc87a8a, 0xe8d080][i % 4];
        if (i % 2) parts.push(xf(blob(0.7 + rng() * 0.6, col, 1, 0.25, i), { p: [x, y + 0.3, z], s: [1.3, 0.45, 1.3] }));
        else for (let b = 0; b < 5; b++) { const an = rng() * 6.283; parts.push(tube([[x, y, z], [x + Math.cos(an) * 0.4, y + 0.6, z + Math.sin(an) * 0.4], [x + Math.cos(an) * 0.6, y + 1.1 + rng() * 0.4, z + Math.sin(an) * 0.6]], [0.12, 0.09, 0.06], 5, col)); }
    }
    for (let i = 0; i < 30; i++) { // rugose (horn) corals: curved cones
        const [x, y, z] = at(R);
        parts.push(xf(cone(0.18, 0.7 + rng() * 0.4, 7, 0xb07a50), { p: [x, y, z], r: [rng() * 0.5, rng() * 6.28, rng() * 0.5] }));
    }
    for (let i = 0; i < 40; i++) { // crinoids: a stalk and a crown of arms
        const [x, y, z] = at(R * 1.1), h = 1.2 + rng() * 1.6, col = [0xd8a0c0, 0xf0d0a0, 0xa0c8c0][i % 3];
        parts.push(tube([[x, y, z], [x + (rng() - 0.5) * 0.3, y + h * 0.5, z + (rng() - 0.5) * 0.3], [x, y + h, z]], [0.05, 0.04, 0.03], 4, 0xc8b8a0));
        for (let k = 0; k < 8; k++) parts.push(xf(leaf(0.45, 0.07, col, { segs: 3, droop: -0.6 }), { p: [x, y + h, z], r: [0, k * 0.785, -0.9] }));
    }
    for (let i = 0; i < 12; i++) { // sponges
        const [x, y, z] = at(R);
        parts.push(tube([[x, y, z], [x, y + 0.6, z], [x, y + 1.0, z]], [0.25, 0.32, 0.36], 7, 0xd8c060));
    }
    return merge(parts);
}
// a goniatite (an early ammonoid): a coiled shell and a tuft of arms
function goniatiteGeometry() {
    const pts = [], radii = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, an = t * Math.PI * 4.2, r = 0.05 + 0.32 * Math.exp(t * 1.2) / Math.exp(1.2); pts.push([Math.cos(an) * r * 0.9, Math.sin(an) * r * 0.9, 0]); radii.push(0.02 + 0.19 * Math.pow(t, 1.3)); }
    const shell = tube(pts, radii, 8, 0xe8d8b8);
    shade(shell, (c, x, y) => c.multiplyScalar(0.75 + 0.25 * Math.sin(Math.atan2(y, x) * 9)));
    const parts = [xf(shell, { r: [0, Math.PI / 2, 0] })];
    for (let k = 0; k < 6; k++) parts.push(xf(leaf(0.3, 0.04, 0xc89a80, { segs: 3, droop: 0.1 }), { p: [0, -0.1, 0.18], r: [0, Math.PI / 2 + (k - 2.5) * 0.15, 0.2] }));
    return merge(parts);
}

// ---------- the animals ----------
// Tiktaalik: a flat, crocodile-like head with eyes on top, a neck, a
// scaly body and lobed front fins with wrist bones
function tiktaalikGeometry() {
    const parts = [
        finPart({ x: 0.16, y: -0.06, z: -0.48, len: 0.42, wid: 0.18, color: 0x6a7048, side: 1, yaw: 0.9, roll: -0.35, sp: 0.28, limb: 0.5, lp: 0 }),
        finPart({ x: -0.16, y: -0.06, z: -0.48, len: 0.42, wid: 0.18, color: 0x6a7048, side: -1, yaw: 0.9, roll: -0.35, sp: 0.28, limb: 0.5, lp: Math.PI }),
        finPart({ x: 0.12, y: -0.05, z: 0.25, len: 0.26, wid: 0.12, color: 0x6a7048, side: 1, yaw: 1.0, roll: -0.3, sp: 0.6, limb: 0.4, lp: Math.PI }),
        finPart({ x: -0.12, y: -0.05, z: 0.25, len: 0.26, wid: 0.12, color: 0x6a7048, side: -1, yaw: 1.0, roll: -0.3, sp: 0.6, limb: 0.4, lp: 0 }),
        // the tail fin, top and bottom
        finPart({ x: 0, y: 0.04, z: 0.95, len: 0.45, wid: 0.22, color: 0x58603c, side: 1, yaw: -Math.PI / 2, vertical: true, sp: 0.95 }),
    ];
    return bodyGeometry({
        len: 2.6, top: 0x5c6a3c, belly: 0xc8c098, spots: 0.35, mottle: 0.12,
        prof: [[0, 0.08, 1.7, 0.45, 0], [0.12, 0.2, 1.5, 0.5, 0.02], [0.24, 0.24, 1.15, 0.7, 0.02], [0.45, 0.22, 1, 0.8, 0], [0.75, 0.12, 0.85, 0.85, 0], [1, 0.03, 0.6, 1.2, 0.02]],
        eyes: [0.1, 0.45, 0.55, 0.035], parts,
    });
}
// Dunkleosteus: a huge armoured fish, bony plates over the head
function dunkleGeometry() {
    const parts = [
        finPart({ x: 0.4, y: -0.2, z: -0.4, len: 1.0, wid: 0.5, color: 0x4a4a48, side: 1, yaw: 1.0, roll: -0.4, sp: 0.35, limb: 0.15 }),
        finPart({ x: -0.4, y: -0.2, z: -0.4, len: 1.0, wid: 0.5, color: 0x4a4a48, side: -1, yaw: 1.0, roll: -0.4, sp: 0.35, limb: 0.15 }),
        finPart({ x: 0, y: 0.55, z: 0.2, len: 0.7, wid: 0.6, color: 0x3a3c40, side: 1, yaw: -Math.PI / 2, vertical: true, sp: 0.5 }),
        finPart({ x: 0, y: 0.1, z: 2.6, len: 1.1, wid: 0.5, color: 0x3a3c40, side: 1, yaw: -Math.PI / 2 - 0.5, vertical: true, sp: 0.97 }),
        finPart({ x: 0, y: 0.0, z: 2.6, len: 0.8, wid: 0.4, color: 0x3a3c40, side: 1, yaw: -Math.PI / 2 + 0.6, vertical: true, sp: 0.97 }),
    ];
    const g = bodyGeometry({
        len: 6, top: 0x464a50, belly: 0xb8b4a8, mottle: 0.08,
        prof: [[0, 0.3, 1, 0.9, -0.05], [0.1, 0.62, 1, 0.95, 0], [0.28, 0.7, 0.95, 1, 0.05], [0.55, 0.5, 0.85, 1, 0], [0.85, 0.2, 0.7, 1, 0.05], [1, 0.08, 0.5, 1, 0.1]],
        eyes: [0.12, 0.8, 0.35, 0.09], parts,
    });
    // the head armour: lighter bony plates over the front third
    return shade(g, (c, x, y, z) => { if (z < -1.0) c.lerp(new THREE.Color(0x8a8478), 0.45 * (0.6 + 0.4 * Math.sin(x * 6 + y * 5))); });
}
// a small reef fish
function fishGeometry() {
    const parts = [finPart({ x: 0, y: 0, z: 0.24, len: 0.15, wid: 0.12, color: 0x8ab0c0, side: 1, yaw: -Math.PI / 2, vertical: true, sp: 0.95 })];
    return bodyGeometry({ len: 0.5, top: 0x58708a, belly: 0xe0e4e0, stripes: 0.25, stripeN: 18, prof: [[0, 0.04, 0.6, 1, 0], [0.3, 0.09, 0.55, 1, 0], [0.8, 0.04, 0.5, 1, 0], [1, 0.015, 0.4, 1, 0]], eyes: [0.12, 0.6, 0.3, 0.012], parts, rings: 10, around: 8 });
}

export function createDay3View(a, scene, camera, sim, renderer, quality) {
    const world = sim.world;
    const dir = lookDirector(sim, LOOKS);
    const look = dir.look;
    const cols = landColors(world, sim);
    const ocean3 = landOcean();
    const terrU = { uEra: { value: sim.era } };
    const Ri = world.rivers.indexOf(sim.R);
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        noVents: true,
        ownLife: true,
        ocean: ocean3.ext,
        terrain: { uniforms: terrU, colorAt: (x, h, z, sl) => cols.era0(x, h, z, sl), colorAtB: (x, h, z, sl) => cols.era1(x, h, z, sl), maxSegs: quality.level > 1 ? 190 : 130 },
        create({ smoke, glow, shared, sources }) {
            const group = new THREE.Group();
            scene.add(group);
            const site = (id) => sim.allSites.find((s) => s.id === id);

            // ---------- rivers, the waterfall, the flood ----------
            const rivers = createRivers(a, world, shared);
            rivers.u.uFloodR.value = Ri;
            group.add(rivers.group);
            const falls = site('falls');
            const mist = falls ? { kind: 'steam', x: falls.x, y: Math.max(0.3, falls.y - 2), z: falls.z, r: 3, rate: 5, alpha: 0.26, color: 0xe8eef0 } : null;
            if (mist) sources.push(mist);
            ocean3.setMouths(sim.mouths);

            // ---------- the land ----------
            const boulders = createBoulders(a, sim, shared, quality);
            group.add(boulders.group);
            const forests = createForests(a, sim, shared, quality);
            group.add(forests.group);

            // ---------- reefs and the sea's animals ----------
            const rng = rngOf(sim.seed * 3 + 11);
            const reefs = ['reef', 'last-reef'].map(site).filter(Boolean).map((s) => {
                const mat = landMaterial(a, shared, { sway: 0.03, rough: 0.8 });
                const mesh = new THREE.Mesh(a.track(linearize(reefGeometry(world, s, rng))), mat);
                mesh.position.set(s.x, s.y, s.z);
                mesh.visible = false;
                group.add(mesh);
                return { s, mesh, mat, dead: 0 };
            });
            const fish = createSpecies(a, shared, fishGeometry(), 60, { swim: 1, rate: 7 });
            const dunk = createSpecies(a, shared, dunkleGeometry(), 2, { swim: 0.7, rate: 1.4, sheen: 0.3 });
            const gon = createSpecies(a, shared, goniatiteGeometry(), 16, { flap: 0.3, rate: 1.5 });
            const tikG = tiktaalikGeometry();
            const tik = createSpecies(a, shared, tikG, 3, { swim: 0.8, flap: 0.4, rate: 1.8 });
            group.add(fish.mesh, dunk.mesh, gon.mesh, tik.mesh);
            const fishParams = Array.from({ length: 60 }, (_, i) => ({ reef: i % 2, r: 6 + rng() * 10, h: 1 + rng() * 2.5, sp: 0.25 + rng() * 0.2, ph: rng() * 6.283 }));
            const gonParams = Array.from({ length: 16 }, (_, i) => ({ reef: i % 2, an: rng() * 6.283, r: 3 + rng() * 9, h: 1.5 + rng() * 2, ph: rng() * 6.283 }));

            // ---------- era state ----------
            let era = -1;
            const setEra = (e) => {
                era = e;
                terrU.uEra.value = e;
                forests.group.visible = e === 1;
                reefs.forEach((r) => { r.mesh.visible = e === 1; });
                rivers.u.uMudK.value = e === 1 ? 0.18 : 0;
                // forests hold their soils: clearer rivers, a light stain at the mouths
                ocean3.setPatch(2, sim.R.mouth.x, sim.R.mouth.z, 40, e === 1 ? 0.35 : 0, 0x6a6040);
            };
            setEra(sim.era);
            let plumeK = 0, bloomK = 0;
            const plume = site('plume'), bloom = site('bloom'), spores = site('spores'), tk = site('tiktaalik');
            const front = new THREE.Vector3();
            return {
                event(e) {
                    if (e.type === 'jump') jumpBurst(glow, sim.craft);
                    if (e.type === 'flooded') {
                        const q = site(e.id);
                        if (q) for (let i = 0; i < 30; i++) smoke.emit({ x: q.x + (Math.random() - 0.5) * 8, y: q.y + 0.5, z: q.z + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 3, life: 2.5, size: 3, grow: 2, color: 0x8a6a44, alpha: 0.5, drag: 0.5 });
                    }
                },
                prepare(dt) {
                    if (sim.era !== era) setEra(sim.era);
                    // the haze is set fresh each frame from the act's own look (the tint below must not build up)
                    if (!dir.update(dt)) { const L = LOOKS[sim.phase] || LOOKS[`era${sim.era}`]; look.fogColor.copy(L.fogColor); }
                    // in the dead water's reach, the light is dimmer and greener low over the sea
                    if (sim.phase === 'kellwasser' && sim.deadAt(sim.craft.x, sim.craft.z)) look.fogColor.lerp(new THREE.Color(0x9a9a80), 0.15);
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    // ---------- the flood ----------
                    const fl = sim.phase === 'land' || sim.phase === 'jump' ? sim.flood : -1;
                    rivers.u.uFlood.value = era === 0 ? fl : -1;
                    if (era === 0 && fl > 0 && fl < 1) {
                        const q = riverPoint(sim.R, fl);
                        front.set(q.x, Math.max(q.bed + 1, 0.4), q.z);
                        if (front.distanceTo(cp) < 260) {
                            const n = Math.round(14 * quality.particles);
                            for (let i = 0; i < n; i++) {
                                const s = (Math.random() - 0.5) * 2;
                                smoke.emit({ x: front.x - q.dz * s * q.w * 0.7, y: front.y + Math.random(), z: front.z + q.dx * s * q.w * 0.7, vx: q.dx * 6 + (Math.random() - 0.5) * 2, vz: q.dz * 6 + (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 3, life: 1.6 + Math.random(), size: 2 + Math.random() * 2, grow: 2.2, color: Math.random() < 0.5 ? 0x8c6c48 : 0xd8d0c4, alpha: 0.45, drag: 0.8 });
                            }
                        }
                    }
                    // the plume in the sea grows once the flood reaches the mouth
                    const wantPlume = era === 0 && fl >= 0.9 ? 1 : 0;
                    plumeK += (wantPlume - plumeK) * Math.min(1, dt * 0.25);
                    if (plume) ocean3.setPatch(0, plume.x, plume.z, 30 + 40 * plumeK, plumeK, 0x9a7448);
                    // the bloom, in the crisis
                    const wantBloom = sim.phase === 'kellwasser' || sim.phase === 'portal' || sim.phase === 'outcome' ? 1 : 0;
                    bloomK += (wantBloom - bloomK) * Math.min(1, dt * 0.2);
                    if (bloom) ocean3.setPatch(1, bloom.x, bloom.z, 34 + 30 * bloomK, bloomK, 0x7ab040);
                    ocean3.uniforms.uDeadR.value = sim.anoxR || 0;
                    if (mist) mist.rate = era === 0 && falls.gone ? 1.5 : 5;
                    // ---------- spores over the canopy ----------
                    if (era === 1 && spores && Math.hypot(spores.x - cp.x, spores.z - cp.z) < 240 && Math.random() < dt * 14 * quality.particles) {
                        const an = Math.random() * 6.283, r = Math.random() * 8;
                        smoke.emit({ x: spores.x + Math.cos(an) * r, y: spores.y + (Math.random() - 0.5) * 6, z: spores.z + Math.sin(an) * r, vx: (Math.random() - 0.5) * 1.2, vz: (Math.random() - 0.5) * 1.2, vy: 0.2, life: 6, size: 4 + Math.random() * 3, grow: 1.6, color: 0xe8d070, alpha: 0.22, drag: 0.2 });
                        if (Math.random() < 0.5) glow.emit({ x: spores.x + Math.cos(an) * r, y: spores.y + (Math.random() - 0.5) * 5, z: spores.z + Math.sin(an) * r, vx: (Math.random() - 0.5), vz: (Math.random() - 0.5), vy: 0.1, life: 3, size: 0.18, color: 0xfff0a0, alpha: 0.6, drag: 0.1 });
                    }
                    // ---------- reefs and their animals ----------
                    reefs.forEach((r, ri) => {
                        r.dead += ((r.s.gone ? 1 : 0) - r.dead) * Math.min(1, dt * 0.3);
                        r.mat.color.setRGB(1, 1, 1).lerp(new THREE.Color(0.55, 0.52, 0.5), r.dead);
                        const alive = era === 1 && !r.s.gone && r.mesh.visible;
                        fishParams.forEach((f, i) => {
                            if (f.reef !== ri) return;
                            if (!alive) { fish.hide(i); return; }
                            const an = t * f.sp + f.ph;
                            const x = r.s.x + Math.cos(an) * f.r, z = r.s.z + Math.sin(an) * f.r;
                            const y = Math.min(-0.6, world.height(x, z) + f.h + Math.sin(t * 0.7 + f.ph) * 0.4);
                            fish.set(i, x, y, z, Math.atan2(-Math.sin(an), -Math.cos(an)), 1, 1);
                        });
                        gonParams.forEach((g, i) => {
                            if (g.reef !== ri) return;
                            if (!alive) { gon.hide(i); return; }
                            const x = r.s.x + Math.cos(g.an + t * 0.03) * g.r, z = r.s.z + Math.sin(g.an + t * 0.03) * g.r;
                            gon.set(i, x, Math.min(-0.8, world.height(x, z) + g.h + Math.sin(t * 0.9 + g.ph) * 0.3), z, g.an + t * 0.03, 1.2, 1);
                        });
                        if (!alive) { dunk.hide(ri); return; }
                        const an = t * 0.06 * (ri ? -1 : 1) + ri * 2, rr = r.s.r * 2.4;
                        const x = r.s.x + Math.cos(an) * rr, z = r.s.z + Math.sin(an) * rr;
                        const vx = -Math.sin(an) * (ri ? -1 : 1), vz = Math.cos(an) * (ri ? -1 : 1);
                        dunk.set(ri, x, Math.min(-1.5, world.height(x, z) + 2.4), z, Math.atan2(vx, -vz), 1, 0.6);
                    });
                    fish.commit(); gon.commit(); dunk.commit();
                    // ---------- Tiktaalik in the shallows ----------
                    for (let i = 0; i < 3; i++) {
                        if (era !== 1 || !tk) { tik.hide(i); continue; }
                        const off = [[0, 0], [4, 3], [-3, 5]][i];
                        const an = (tk.ang || 0) * (i === 1 ? -1.3 : 1) + i;
                        const x = tk.x + off[0] + (i ? Math.cos(an) * 2 : 0), z = tk.z + off[1] + (i ? Math.sin(an) * 2 : 0);
                        const yaw = Math.atan2(-Math.sin(an) * (i === 1 ? -1 : 1), -Math.cos(an) * (i === 1 ? -1 : 1));
                        tik.set(i, x, Math.min(-0.25, world.height(x, z) + 0.25), z, yaw, i ? 0.85 : 1, 0.5);
                    }
                    tik.commit();
                },
                markers(add) {
                    // the flood's front, while it runs
                    if (era === 0 && sim.flood > 0 && sim.flood < 1) add(front.x, front.y + 4, front.z, 'site', '#c08a4a', 'Flood front');
                    portalMarker(sim, add);
                },
            };
        },
    });
}
