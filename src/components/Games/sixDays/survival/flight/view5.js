// Day 5 view: "Swarms in the waters, flying creatures". One coast in two
// ages of reptiles.
//   The Jurassic lagoon (about 150 million years ago): a bright, dry
//   archipelago of pale limestone islands with low conifers and cycad-like
//   shrubs over warm turquoise shallows. A silver bait ball of small fish
//   turns under the surface; ichthyosaurs circle and lunge below it, long-
//   tailed Rhamphorhynchus dive on it from above, and it shrinks as they
//   feed. Ammonites drift over a sponge reef; a plesiosaur cruises the open
//   sea; Archaeopteryx and Compsognathus run on the islands; a still lagoon
//   lies milky and salty behind the reef.
//   The time jump: a burst of light, then the same coast about 82 million
//   years later.
//   The last dinosaurs (about 68 million years ago): a green coastal plain
//   with flowering forest by the rivers; Triceratops and Edmontosaurus
//   herds, a Tyrannosaurus, two Quetzalcoatlus walking on the plain, a
//   mosasaur in the sea.
//   The impact (66.0 million years ago): far over the sea a fireball and its
//   column climb above the horizon; glowing ejecta streak down across the
//   sky, the sky turns orange and red as it heats, embers fall, the ground
//   and the forest scorch and catch fire in patches. Small survivors keep
//   to burrows and water.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { createFlightView } from './flightView.js';
import { fbm } from './world.js';
import { mixLook } from './view1.js';
import {
    PLANTS, landMaterial, instances, scatter, merge, xf, tube, shade, leaf, blob, cone, linearize,
    bodyGeometry, finPart, legPart, hornPart, createSpecies, createRivers, landLook, lookDirector, landOcean, createFall, jumpBurst, portalMarker, smooth,
} from './viewKit.js';

function rngOf(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- the looks ----------
const LOOKS = {
    // the Jurassic lagoon: a high, hot sun; clear air; turquoise shallows
    lagoon: landLook({ top: 0x2a6ec0, hor: 0xc8e0ec, fog: 0xb8d4e0, low: 0x9cc0cc, sun: 0xfff6e0, sunEl: 1.05, sunAz: 0.9, cover: 0.22, density: 0.0022,
        deep: 0x0c4a78, shallow: 0x3cc0c0, ground: 0x8a8068, hemiSky: 0xb8d8f0, hemiK: 1.0, keyK: 2.2, under: 0x0e5a6a, waterFog: 0x0c4a58, cloud: 0x9aa8b8, cloudLit: 0xffffff, exposure: 0.95 }),
    // the end of the Cretaceous: warm, humid, a softer haze over green land
    cretaceous: landLook({ top: 0x3a72b0, hor: 0xd0dcc8, fog: 0xbccab8, low: 0x9aac98, sun: 0xfff0d8, sunEl: 0.7, sunAz: 1.6, cover: 0.45, density: 0.0030,
        deep: 0x16486a, shallow: 0x3a8a88, ground: 0x4a4430, hemiSky: 0xb8d0e0, hemiK: 0.95, keyK: 2.0, under: 0x164650, waterFog: 0x123c46, cloud: 0x8e98a2, cloudLit: 0xf8f4ec }),
    // the impact, at its start: the same afternoon, a strange glow far off
    impact: landLook({ top: 0x5a6a90, hor: 0xe8b890, fog: 0xc8a890, low: 0xa08878, sun: 0xffe0c0, sunEl: 0.6, sunAz: 1.6, cover: 0.5, density: 0.0034,
        deep: 0x1a3a54, shallow: 0x3a6a70, ground: 0x4a3a2a, hemiSky: 0xc8b0a0, hemiK: 0.9, keyK: 1.8, under: 0x1a3a40, waterFog: 0x16323a, cloud: 0x7a6a64, cloudLit: 0xffc8a0 }),
    // the sky at its hottest: a red-orange glow under a dark, debris-filled sky
    impactHot: landLook({ top: 0x2a0e0a, hor: 0xff7a30, fog: 0x9a4a2a, low: 0x7a3a22, sun: 0xff9a50, sunEl: 0.35, sunAz: 1.6, sunK: 0.35, cover: 0.85, density: 0.0062,
        deep: 0x2a1a1a, shallow: 0x5a3a2a, ground: 0x2a1a12, hemiSky: 0xff8a50, hemiK: 0.8, key: 0xff7a3a, keyK: 1.3, under: 0x2a1a14, waterFog: 0x24140e, cloud: 0x3a1a12, cloudLit: 0xff8a40, disk: 0, halo: 0.9, exposure: 1.05 }),
};
LOOKS.jump = LOOKS.lagoon;
LOOKS.era0 = LOOKS.lagoon;
LOOKS.era1 = LOOKS.cretaceous;
LOOKS.portal = LOOKS.impactHot;
LOOKS.outcome = LOOKS.impactHot;

// ---------- the land's colours ----------
const C = {
    floor: lin(0xc8c0a0), floor2: lin(0x8a9a8a), sand: lin(0xe8dcb8), lime: lin(0xd8d0b8), lime2: lin(0xb8b098), scrub: lin(0x7a7a4a), scrub2: lin(0x9a8a58),
    mud: lin(0x5a4a34), green: lin(0x4a6a2a), green2: lin(0x5e7a30), fern: lin(0x3a5a24), soil: lin(0x6a5434), rock: lin(0x8a847a), rock2: lin(0x5e5a54), bank: lin(0x6a5a40),
    floorB: lin(0x6a6a5a), floorB2: lin(0x4a4e48),
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
function landColors(world, sim) {
    const lagoon = sim.allSites.find((s) => s.id === 'lagoon'), reef = sim.allSites.find((s) => s.id === 'spongereef');
    const near = (x, z) => { const r = world.riverAt(x, z, 26); return r ? Math.max(0, 1 - (r.d - r.w) / 14) : 0; };
    // the Jurassic islands: white limestone and sand, dry scrub, bright shallows
    const era0 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 51, 3), m = fbm(x * 0.022, z * 0.022, 52, 3);
        if (h < -0.6) {
            // pale carbonate sand in the shallows, darker on the deep floor
            tmp.copy(C.sand).lerp(C.floor, n * 0.5).lerp(C.floor2, smooth((-h - 6) / 10));
            if (reef) { const d = Math.hypot(x - reef.x, z - reef.z) / 22; if (d < 1) tmp.lerp(tmp2.set(0xc8a860).convertSRGBToLinear(), (1 - d) * 0.6 * n); }
            if (lagoon) { const d = Math.hypot(x - lagoon.x, z - lagoon.z) / 26; if (d < 1) tmp.lerp(C.lime, (1 - d) * 0.8); }
            return tmp;
        }
        if (h < 1.2) return tmp.copy(C.sand).lerp(C.lime, n * 0.4);
        tmp.copy(C.lime).lerp(C.lime2, n).lerp(tmp2.copy(C.scrub).lerp(C.scrub2, n), smooth((m - 0.4) * 3) * 0.75 * (1 - slope));
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), smooth((slope - 0.6) * 3) * 0.6);
        return tmp;
    };
    // the Cretaceous plain: green, wet soil by the rivers, sandy beaches
    const era1 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 53, 3), m = fbm(x * 0.03, z * 0.03, 54, 3);
        if (h < -0.6) return tmp.copy(C.floorB).lerp(C.floorB2, n);
        if (h < 1.0) return tmp.copy(C.sand).lerp(C.mud, n * 0.6);
        tmp.copy(C.green).lerp(C.green2, n).lerp(C.fern, smooth((m - 0.5) * 4) * 0.5);
        tmp.lerp(C.soil, smooth((h - 22) / 14) * 0.6);
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), Math.max(smooth((slope - 0.5) * 3), smooth((h - 34) / 12)));
        tmp.lerp(C.bank, near(x, z) * 0.5 * (1 - slope));
        return tmp;
    };
    return { era0, era1 };
}

// the land's live shading in the impact: scorched patches, fires glowing in them
const TERRAIN_DECL = /* glsl */ `
    uniform float uHeat;
    ${NOISE_GLSL}
`;
const TERRAIN_COLOR = /* glsl */ `{
    if (uEra > 0.5 && uHeat > 0.0) {
        float landK = smoothstep(0.4, 1.4, vWPos.y);
        float n = fbm(vWPos.xz * 0.03);
        float scorch = smoothstep(1.0 - uHeat * 0.9, 1.15 - uHeat * 0.9, n);
        vec3 ash = mix(vec3(0.03, 0.025, 0.02), vec3(0.12, 0.09, 0.06), fbm(vWPos.xz * 0.4));
        diffuseColor.rgb = mix(diffuseColor.rgb, ash, scorch * landK * 0.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.7, 0.45), uHeat * landK * 0.5);
        // the burning edge of each scorched patch
        float edge = smoothstep(1.0 - uHeat * 0.9 - 0.05, 1.0 - uHeat * 0.9, n) * (1.0 - scorch);
        float flick = 0.6 + 0.4 * sin(uTime * 6.0 + vWPos.x * 0.7) * sin(uTime * 4.3 + vWPos.z * 0.9);
        totalEmissiveRadiance += vec3(1.0, 0.32, 0.05) * edge * landK * flick * 2.2;
    }
}`;

// plants that brown and scorch as the sky heats
const HEAT = { uHeat5: { value: 0 } };
function heatMaterial(a, shared, opts) {
    const m = landMaterial(a, shared, opts);
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
        base(sh, r);
        Object.assign(sh.uniforms, HEAT);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform float uHeat5;
                float hh21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                if (uHeat5 > 0.0) {
                    float hn = hh21(floor(vWPosL.xz * 0.15));
                    float brown = uHeat5 * (0.35 + 0.65 * hn);
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.18, 0.07) * (0.6 + 0.6 * hh21(floor(vWPosL.xz * 2.0 + vWPosL.y))), brown * 0.75);
                    float burn = step(1.0 - uHeat5 * 0.22, hn);
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.025, 0.02), burn * 0.8);
                    totalEmissiveRadiance += vec3(1.0, 0.35, 0.06) * burn * smoothstep(0.4, 0.9, uHeat5) * step(0.6, hh21(floor(vWPosL.xz * 1.3 + vWPosL.y * 0.7))) * 1.6;
                }`);
    };
    return m;
}

// ---------- the plants ----------
function createIslands(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 7 + 5);
    const dense = quality.level > 1 ? 1 : 0.55;
    const group = new THREE.Group();
    const mat = landMaterial(a, shared, { sway: 0.03 });
    const low = landMaterial(a, shared, { sway: 0.06 });
    const plant = (kind, m, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, PLANTS[kind](rng), m, mine));
        }
    };
    const patch = (x, z) => smooth((fbm(x * 0.02, z * 0.02, 55, 3) - 0.35) * 3);
    // low conifers (like Brachyphyllum), sparse on the dry limestone
    const con = scatter(world, rng, Math.round(360 * dense), (x, h, z, sl) => (h > 1.4 && h < 26 && sl < 3.5 ? patch(x, z) * 0.8 : 0), { gap: 4 });
    plant('conifer', mat, con.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 4 + rng() * 4, sx: 1.3, color: new THREE.Color(0x9aa888).lerp(new THREE.Color(0xc8c8a0), rng()) })), 3);
    // cycad-like bennettitaleans and scrub
    const cy = scatter(world, rng, Math.round(700 * dense), (x, h, z, sl) => (h > 1.2 && h < 22 && sl < 4 ? 0.5 * patch(x, z) + 0.2 : 0), { gap: 2.6 });
    plant('cycad', low, cy.map((p) => ({ ...p, yaw: rng() * 6.283, s: 1.6 + rng() * 1.6, color: new THREE.Color(0xb0b888).lerp(new THREE.Color(0xd8d0a0), rng()) })), 2);
    const sh = scatter(world, rng, Math.round(900 * dense), (x, h, z, sl) => (h > 1.2 && h < 26 && sl < 4.5 ? 0.45 : 0), { gap: 2.2 });
    plant('shrub', low, sh.map((p) => ({ ...p, yaw: rng() * 6.283, s: 0.8 + rng() * 1.2, color: new THREE.Color(0x8a8a5a).lerp(new THREE.Color(0xb0a068), rng()) })), 2);
    return { group };
}
function createPlain(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 11 + 6);
    const dense = quality.level > 1 ? 1 : 0.55;
    const site = (id) => sim.allSites.find((s) => s.id === id);
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const patch = (x, z) => smooth((fbm(x * 0.012, z * 0.012, 57, 3) - 0.32) * 4);
    const group = new THREE.Group();
    const trees = heatMaterial(a, shared, { sway: 0.015 });
    const low = heatMaterial(a, shared, { sway: 0.06 });
    const plant = (kind, m, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, PLANTS[kind](rng), m, mine));
        }
    };
    const near = (s, n, rmin, rmax, list) => { if (s) for (let i = 0; i < n; i++) { const an = rng() * 6.283, d = rmin + rng() * (rmax - rmin), x = s.x + Math.cos(an) * d, z = s.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.8) list.push({ x, y: h, z }); } };
    // flowering trees, thickest by the rivers
    const bl = scatter(world, rng, Math.round(900 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 1 && h < 26 && sl < 4 && d > 2 ? Math.max(patch(x, z) * 0.7, d < 30 ? 1 - d / 34 : 0) : 0; }, { gap: 4.5 });
    near(site('flowers'), 30, 3, 26, bl);
    plant('broadleaf', trees, bl.map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, s: 9 + rng() * 9, sx: 1 + rng() * 0.4, color: new THREE.Color(0xb8d0a0).lerp(new THREE.Color(0xffffff), rng()) })), 4);
    // conifers on the higher ground
    const con = scatter(world, rng, Math.round(280 * dense), (x, h, z, sl) => (h > 12 && h < 40 && sl < 4 ? 0.7 : 0), { gap: 6 });
    plant('conifer', trees, con.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 12 + rng() * 10, color: new THREE.Color(0xb0c0a8) })), 2);
    // flowering shrubs: white and pink blossom near the flowering forest
    const fl = [];
    near(site('flowers'), 70, 2, 30, fl);
    const fl2 = scatter(world, rng, Math.round(400 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 1 && h < 18 && sl < 3.5 && d > 1 && d < 30 ? 0.6 : 0; }, { gap: 3 });
    plant('shrub', low, [...fl, ...fl2].map((p) => ({ ...p, yaw: rng() * 6.283, s: 1.2 + rng() * 1.4, color: rng() < 0.5 ? new THREE.Color(0xffd0e0) : new THREE.Color(0xfff4f0) })), 2);
    // cycads and tree ferns in the understorey, ferns as the ground cover (there is no grass yet)
    const cy = scatter(world, rng, Math.round(500 * dense), (x, h, z, sl) => (h > 1 && h < 20 && sl < 4 ? 0.4 * patch(x, z) + 0.15 : 0), { gap: 3.5 });
    plant('cycad', low, cy.map((p) => ({ ...p, yaw: rng() * 6.283, s: 2 + rng() * 2.5, color: new THREE.Color(0xc0d8a8) })), 2);
    const fe = scatter(world, rng, Math.round(2000 * dense), (x, h, z, sl) => (h > 0.8 && h < 26 && sl < 4.5 ? 0.6 : 0), { gap: 2.4 });
    plant('seedFern', low, fe.map((p) => ({ ...p, yaw: rng() * 6.283, s: 1.4 + rng() * 1.4, color: new THREE.Color(0xa8c090).lerp(new THREE.Color(0xe0f0c8), rng()) })), 2);
    return { group };
}
// the sponge reef: mounds of pale sponges and microbial crusts, with glass-sponge vases
function reefGeometry(rng) {
    const parts = [];
    for (let k = 0; k < 14; k++) {
        const an = rng() * 6.283, d = Math.sqrt(rng()) * 8;
        parts.push(xf(blob(1 + rng() * 1.8, rng() < 0.5 ? 0xd8c890 : 0xc8b078, 1, 0.3, k), { p: [Math.cos(an) * d, 0.3, Math.sin(an) * d], s: [1, 0.55, 1] }));
    }
    for (let k = 0; k < 26; k++) {
        const an = rng() * 6.283, d = Math.sqrt(rng()) * 9, h = 0.6 + rng() * 1.6;
        const v = cone(0.35 + rng() * 0.3, h, 9, rng() < 0.5 ? 0xe8e0c0 : 0xd8b888, true);
        // a vase: flip the cone so it opens upward
        xf(v, { r: [Math.PI, 0, 0], p: [0, h, 0] });
        parts.push(xf(v, { p: [Math.cos(an) * d, 0.4, Math.sin(an) * d] }));
    }
    return linearize(merge(parts));
}

// ---------- the animals ----------
const tailFin = (z, len, wid, color, up = 1) => finPart({ x: 0, y: 0, z, len, wid, color, side: 1, yaw: -Math.PI / 2 - 0.5 * up, vertical: true, sp: 0.97 });
// a small silvery schooling fish (like Leptolepides)
function baitFishGeometry() {
    const parts = [tailFin(0.15, 0.08, 0.07, 0xc8d8e0, 0.6), tailFin(0.15, 0.08, 0.07, 0xc8d8e0, -0.6)];
    return bodyGeometry({ len: 0.32, top: 0x3a5a7a, belly: 0xf4f8fc, stripes: 0.2, stripeN: 6, prof: [[0, 0.02, 0.5, 1, 0], [0.25, 0.04, 0.45, 1, 0], [0.75, 0.025, 0.4, 1, 0], [1, 0.008, 0.3, 1, 0]], eyes: [0.1, 0.6, 0.3, 0.008], parts, rings: 8, around: 7 });
}
// an ichthyosaur: dolphin-shaped, long snout, big eye, crescent tail, flippers
function ichthyosaurGeometry() {
    const parts = [
        finPart({ x: 0.18, y: -0.12, z: -0.45, len: 0.55, wid: 0.16, color: 0x3a4a5a, side: 1, yaw: 0.9, roll: -0.4, sp: 0.3, limb: 0.35 }),
        finPart({ x: -0.18, y: -0.12, z: -0.45, len: 0.55, wid: 0.16, color: 0x3a4a5a, side: -1, yaw: 0.9, roll: -0.4, sp: 0.3, limb: 0.35 }),
        finPart({ x: 0.12, y: -0.1, z: 0.25, len: 0.3, wid: 0.1, color: 0x3a4a5a, side: 1, yaw: 1.0, roll: -0.4, sp: 0.6, limb: 0.3 }),
        finPart({ x: -0.12, y: -0.1, z: 0.25, len: 0.3, wid: 0.1, color: 0x3a4a5a, side: -1, yaw: 1.0, roll: -0.4, sp: 0.6, limb: 0.3 }),
        finPart({ x: 0, y: 0.25, z: -0.1, len: 0.35, wid: 0.3, color: 0x2a3a4a, side: 1, yaw: -Math.PI / 2, vertical: true, sp: 0.45 }),
        tailFin(1.35, 0.55, 0.22, 0x2a3a4a, 1.1), tailFin(1.35, 0.45, 0.2, 0x2a3a4a, -1.1),
    ];
    return bodyGeometry({
        len: 3, top: 0x34485e, belly: 0xd8dcd8, mottle: 0.05,
        prof: [[0, 0.025, 0.8, 1, -0.02], [0.12, 0.06, 0.9, 1, 0], [0.2, 0.18, 1, 1, 0.02], [0.4, 0.3, 1, 1.12, 0], [0.62, 0.24, 0.9, 1.1, 0], [0.86, 0.08, 0.7, 1, 0], [1, 0.04, 0.5, 1, 0]],
        eyes: [0.19, 0.75, 0.3, 0.06], parts,
    });
}
// a plesiosaur: a long neck, small head, broad body, four big flippers
function plesiosaurGeometry() {
    const fl = (x, z, side, sp, lp) => finPart({ x, y: -0.15, z, len: 1.3, wid: 0.38, color: 0x4a5a64, side, yaw: 1.1, roll: -0.25, sp, limb: 0.45, lp, shape: (t) => Math.sin(Math.PI * Math.min(1, t * 1.05)) * (1 - t * 0.4) });
    const parts = [fl(0.45, 0.1, 1, 0.55, 0), fl(-0.45, 0.1, -1, 0.55, 0), fl(0.4, 1.4, 1, 0.78, Math.PI), fl(-0.4, 1.4, -1, 0.78, Math.PI)];
    return bodyGeometry({
        len: 5.5, top: 0x4a5e6a, belly: 0xd0d0c0, mottle: 0.08,
        prof: [[0, 0.06, 1, 1, 0], [0.03, 0.11, 1, 0.9, 0], [0.06, 0.08, 1, 1, 0], [0.3, 0.14, 1, 1, 0], [0.42, 0.42, 1.3, 0.75, 0], [0.7, 0.45, 1.3, 0.75, 0], [0.88, 0.16, 1, 1, 0], [1, 0.04, 1, 1, 0]],
        eyes: [0.03, 0.8, 0.4, 0.025], parts,
    });
}
// a mosasaur: a huge marine lizard with a long jaw and a down-turned tail fluke
function mosasaurGeometry() {
    const fl = (x, z, side, sp, lp) => finPart({ x, y: -0.3, z, len: 1.2, wid: 0.4, color: 0x34444a, side, yaw: 1.0, roll: -0.3, sp, limb: 0.3, lp });
    const parts = [fl(0.5, -2.2, 1, 0.28, 0), fl(-0.5, -2.2, -1, 0.28, 0), fl(0.4, 0.3, 1, 0.52, Math.PI), fl(-0.4, 0.3, -1, 0.52, Math.PI),
        finPart({ x: 0, y: -0.1, z: 4.6, len: 1.2, wid: 0.6, color: 0x2a3a40, side: 1, yaw: -Math.PI / 2 + 0.6, vertical: true, sp: 0.97 })];
    return bodyGeometry({
        len: 11, top: 0x34444c, belly: 0xc8c8b8, mottle: 0.06,
        prof: [[0, 0.12, 1.1, 0.8, -0.05], [0.08, 0.35, 1.05, 0.85, 0], [0.13, 0.48, 1, 0.95, 0.05], [0.3, 0.8, 1, 1.05, 0], [0.5, 0.75, 0.95, 1.1, 0], [0.75, 0.42, 0.7, 1.2, 0], [1, 0.08, 0.4, 1.6, -0.05]],
        eyes: [0.1, 0.8, 0.45, 0.07], parts,
    });
}
// Rhamphorhynchus: a long-tailed pterosaur, narrow wings, a diamond tail vane
function rhamphGeometry() {
    const wing = (side) => finPart({ x: 0.04 * side, y: 0.03, z: -0.1, len: 0.62, wid: 0.2, color: 0x7a4a2e, side, yaw: 1.35, roll: 0, droop: -0.05, sp: 0.3, limb: 0.8, shape: (t) => (1 - t) * 0.8 + 0.2 * Math.sin(Math.PI * t) });
    const parts = [wing(1), wing(-1),
        finPart({ x: 0, y: 0, z: 0.42, len: 0.1, wid: 0.09, color: 0x6a3a22, side: 1, yaw: -Math.PI / 2, vertical: true, sp: 1, shape: (t) => 1 - Math.abs(t - 0.5) * 2 })];
    return bodyGeometry({
        len: 0.95, top: 0x6a4a30, belly: 0xc8a878,
        prof: [[0, 0.006, 1, 1, -0.01], [0.1, 0.03, 0.8, 1, 0], [0.16, 0.035, 0.9, 1, 0.01], [0.22, 0.02, 1, 1, 0.01], [0.3, 0.06, 1, 1, 0], [0.42, 0.05, 1, 1, 0], [0.5, 0.012, 1, 1, 0], [1, 0.006, 1, 1, 0]],
        eyes: [0.14, 0.7, 0.4, 0.008], parts, rings: 16, around: 7,
    });
}
// Archaeopteryx: feathered, dark wings folded, a long feathered bony tail, legs
function archaeopteryxGeometry() {
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(finPart({ x: 0.04 * s, y: 0.03, z: -0.05, len: 0.26, wid: 0.12, color: 0x1e1c1c, side: s, yaw: 2.4, roll: 0.3, droop: 0.1, sp: 0.35, limb: 0 }));
        parts.push(legPart({ x: s * 0.03, y: -0.02, z: 0.02, foot: -0.14, r: 0.012, color: 0x5a4a3a, sp: 0.45, lp: s > 0 ? Math.PI : 0, knee: 0.3 }));
    }
    // the feathered tail: a vane along the bony tail
    parts.push(finPart({ x: 0, y: 0.0, z: 0.08, len: 0.22, wid: 0.08, color: 0x3a3028, side: 1, yaw: -Math.PI / 2 + 0.1, droop: 0, sp: 0.8, limb: 0, shape: (t) => 0.6 + 0.4 * t }));
    return bodyGeometry({
        len: 0.32, top: 0x4a3e32, belly: 0x8a7a62, mottle: 0.1,
        prof: [[0, 0.008, 1, 1, 0.04], [0.08, 0.02, 0.9, 1, 0.05], [0.16, 0.014, 1, 1, 0.04], [0.3, 0.04, 1, 1.1, 0], [0.5, 0.035, 1, 1, 0], [0.62, 0.012, 1, 1, 0], [1, 0.006, 1, 1, 0]],
        eyes: [0.08, 0.7, 0.4, 0.005], parts, rings: 14, around: 7,
    });
}
// a small biped dinosaur: Compsognathus, the early modern bird, and (scaled) others
function bipedGeometry({ len, top, belly, hip = 0.12, leg = 0.28, head = 1, arms = true, stripes = 0 }) {
    const L = len;
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(legPart({ x: s * hip * 0.5, y: 0, z: -L * 0.05, foot: -leg, r: hip * 0.22, color: top, sp: 0.45, lp: s > 0 ? Math.PI : 0, knee: -0.2 }));
        if (arms) parts.push(legPart({ x: s * hip * 0.45, y: -hip * 0.2, z: -L * 0.2, foot: -hip * 0.9, r: hip * 0.08, color: top, sp: 0.3, lp: s > 0 ? 0 : Math.PI, knee: 0.4 }));
    }
    return bodyGeometry({
        len: L, top, belly, stripes, stripeN: 20, mottle: 0.08,
        prof: [[0, 0.025 * L * head, 0.8, 1, 0.04 * L], [0.07, 0.05 * L * head, 0.85, 1, 0.05 * L], [0.14, 0.035 * L, 1, 1, 0.04 * L], [0.22, 0.05 * L, 1, 1, 0.015 * L], [0.38, 0.1 * L, 1, 1.1, 0], [0.5, 0.09 * L, 1, 1.05, 0], [0.7, 0.035 * L, 1, 1, 0], [1, 0.006 * L, 1, 1, 0]],
        eyes: [0.06, 0.75, 0.4, 0.008 * L * head + 0.004], parts,
    });
}
// a bird of the modern kind (like Asteriornis): a round body, short tail, wings folded
function birdGeometry() {
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(finPart({ x: 0.06 * s, y: 0.03, z: 0.0, len: 0.2, wid: 0.1, color: 0x6a5a48, side: s, yaw: 2.6, roll: 0.25, droop: 0.05, sp: 0.4, limb: 0 }));
        parts.push(legPart({ x: s * 0.035, y: -0.05, z: 0.03, foot: -0.16, r: 0.012, color: 0xc89a5a, sp: 0.5, lp: s > 0 ? Math.PI : 0, knee: -0.3 }));
    }
    parts.push(hornPart([[0, 0.1, -0.17], [0, 0.09, -0.22], [0, 0.08, -0.25]], [0.016, 0.01, 0.004], 0xd8a850, 0.05));
    return bodyGeometry({
        len: 0.34, top: 0x6a5a48, belly: 0xd8ccb0, mottle: 0.12,
        prof: [[0, 0.035, 1, 1, 0.09], [0.12, 0.04, 1, 1, 0.09], [0.24, 0.035, 1, 1, 0.05], [0.4, 0.08, 1, 1, 0], [0.65, 0.075, 1, 1, 0], [0.85, 0.03, 1.4, 0.5, 0.02], [1, 0.01, 1.6, 0.4, 0.03]],
        eyes: [0.08, 0.8, 0.35, 0.007], parts, rings: 12, around: 8,
    });
}
// Tyrannosaurus: a massive head, small arms, two huge legs, a long balancing tail
function tyrannosaurGeometry() {
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(legPart({ x: s * 0.75, y: 0, z: -0.3, foot: -2.7, r: 0.38, color: 0x6a4a34, sp: 0.46, lp: s > 0 ? Math.PI : 0, knee: -0.22 }));
        parts.push(legPart({ x: s * 0.55, y: -0.4, z: -2.3, foot: -1.1, r: 0.07, color: 0x6a4a34, sp: 0.3, lp: 0, knee: 0.5 }));
    }
    const g = bodyGeometry({
        len: 11.5, top: 0x6a4c36, belly: 0xc8ac88, stripes: 0.15, stripeN: 30, mottle: 0.1,
        prof: [[0, 0.3, 0.75, 1.25, -0.15], [0.05, 0.55, 0.8, 1.25, -0.05], [0.11, 0.6, 0.95, 1.1, 0.05], [0.16, 0.45, 1, 1, 0.1], [0.3, 0.85, 1, 1.15, 0], [0.45, 0.95, 1, 1.05, 0.05], [0.7, 0.45, 1, 1, 0.12], [1, 0.05, 1, 1, 0.1]],
        eyes: [0.08, 0.65, 0.55, 0.06], parts,
    });
    // pale teeth along the jaw line
    return shade(g, (c, x, y, z) => { if (z < -4.6 && z > -5.6 && Math.abs(y + 0.3) < 0.07 && Math.sin(z * 30) > 0.3) c.set(0xf0e8d0); });
}
// Triceratops: a beak, three horns, a bony frill, a barrel body on four legs
function triceratopsGeometry() {
    const parts = [];
    for (const [z, sp, lp, r, foot] of [[-1.3, 0.35, 0, 0.3, -1.6], [1.4, 0.62, Math.PI, 0.36, -1.75]]) for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.75, y: 0, z, foot, r, color: 0x6a5a40, sp, lp: lp + (s > 0 ? Math.PI : 0), knee: 0.08 }));
    // brow horns and the nose horn
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.32, 0.45, -2.9], [s * 0.36, 0.75, -3.5], [s * 0.3, 0.9, -4.1]], [0.12, 0.07, 0.02], 0xe8dcc0, 0.12));
    parts.push(hornPart([[0, 0.1, -3.85], [0, 0.3, -4.1], [0, 0.4, -4.2]], [0.09, 0.05, 0.01], 0xe8dcc0, 0.08));
    // the frill: a wide plate standing behind the head
    const frill = leaf(2.6, 2.2, 0x8a6a4a, { segs: 6, droop: 0, shape: (t) => Math.sqrt(Math.max(0, Math.sin(Math.PI * t))) });
    shade(frill, (c, x, y, z) => { const d = Math.hypot(x - 1.3, z) / 1.2; if (d > 0.82) c.set(0x5a3a28); else c.lerp(new THREE.Color(0xb07a4a), 0.4 * Math.sin(d * 9) ** 2); });
    xf(frill, { r: [Math.PI / 2, 0, 0] });
    xf(frill, { r: [0.55, 0, 0], p: [-1.3, 0.6, -2.55] });
    parts.push(frill);
    return bodyGeometry({
        len: 8.4, top: 0x6e5c40, belly: 0xb8a47e, mottle: 0.12, spots: 0.08,
        prof: [[0, 0.16, 0.7, 1.1, -0.35], [0.06, 0.4, 0.85, 1.1, -0.15], [0.13, 0.6, 0.9, 1, 0.05], [0.2, 0.62, 1, 1, 0.05], [0.4, 1.05, 1.1, 1, 0.1], [0.62, 1.1, 1.1, 1, 0.15], [0.82, 0.5, 1, 1, 0.1], [1, 0.08, 1, 1, 0.05]],
        eyes: [0.12, 0.85, 0.55, 0.05], parts,
    });
}
// Edmontosaurus: a duck-billed head, long hind legs, a heavy tail
function edmontosaurGeometry() {
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(legPart({ x: s * 0.55, y: 0, z: 0.3, foot: -2.1, r: 0.28, color: 0x5a6040, sp: 0.5, lp: s > 0 ? Math.PI : 0, knee: -0.15 }));
        parts.push(legPart({ x: s * 0.45, y: -0.2, z: -1.6, foot: -1.9, r: 0.14, color: 0x5a6040, sp: 0.35, lp: s > 0 ? 0 : Math.PI, knee: 0.1 }));
    }
    return bodyGeometry({
        len: 9.5, top: 0x5e6a44, belly: 0xc8c09a, stripes: 0.2, stripeN: 24, mottle: 0.1,
        prof: [[0, 0.16, 1.5, 0.55, 0.15], [0.05, 0.22, 1.1, 0.8, 0.25], [0.1, 0.3, 0.9, 1, 0.3], [0.18, 0.32, 1, 1, 0.15], [0.35, 0.75, 1, 1.15, 0], [0.5, 0.82, 1, 1.15, 0.05], [0.72, 0.42, 0.9, 1.3, 0.1], [1, 0.06, 0.7, 1.4, 0.1]],
        eyes: [0.08, 0.85, 0.45, 0.04], parts,
    });
}
// Quetzalcoatlus on the ground: walking on folded wings and hind legs, a long
// stiff neck held up, a huge pointed beak and a crest
function quetzalcoatlusGeometry() {
    const parts = [];
    for (const s of [-1, 1]) {
        parts.push(legPart({ x: s * 0.4, y: 0.2, z: -0.2, foot: -2.4, r: 0.12, color: 0x8a7a6a, sp: 0.62, lp: s > 0 ? Math.PI : 0, knee: 0.3 }));
        parts.push(legPart({ x: s * 0.25, y: -0.1, z: 0.6, foot: -1.6, r: 0.08, color: 0x8a7a6a, sp: 0.85, lp: s > 0 ? 0 : Math.PI, knee: -0.2 }));
        // the folded wing membrane along the arm
        parts.push(xf(leaf(1.4, 0.5, 0x6a5a50, { segs: 4, droop: 0.4 }), { p: [s * 0.4, 0.2, -0.1], r: [0, s > 0 ? -1.7 : 1.7 + Math.PI, s * 1.1] }));
    }
    // the beak and the crest
    parts.push(hornPart([[0, 3.0, -2.6], [0, 2.8, -3.4], [0, 2.5, -4.3]], [0.16, 0.09, 0.01], 0xd8c8a8, 0.02));
    parts.push(hornPart([[0, 3.15, -2.5], [0, 3.45, -2.2], [0, 3.55, -2.0]], [0.06, 0.04, 0.01], 0xc85a3a, 0.02));
    return bodyGeometry({
        len: 3.4, top: 0xd8d0c4, belly: 0xf0ece4,
        prof: [[0, 0.22, 0.9, 1.1, 3.0], [0.08, 0.18, 1, 1, 2.8], [0.2, 0.13, 1, 1, 2.1], [0.4, 0.15, 1, 1, 1.0], [0.55, 0.38, 1.1, 1, 0.3], [0.8, 0.32, 1, 1, 0.15], [1, 0.05, 1, 1, 0.1]],
        eyes: [0.04, 0.9, 0.4, 0.035], parts, rings: 22,
    });
}
// a multituberculate: a small, furry, rodent-like mammal
function multiGeometry() {
    const parts = [];
    for (const [z, sp, lp] of [[-0.05, 0.3, 0], [0.06, 0.6, Math.PI]]) for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.03, y: 0, z, foot: -0.04, r: 0.01, color: 0x6a5040, sp, lp: lp + (s > 0 ? Math.PI : 0), knee: 0.2 }));
    parts.push(hornPart([[0, 0.01, 0.1], [0, 0.0, 0.16], [0, -0.02, 0.24]], [0.008, 0.006, 0.003], 0x6a5040, 0.95, 0.5));
    return bodyGeometry({ len: 0.22, top: 0x7a5a40, belly: 0xc8b090, mottle: 0.1, prof: [[0, 0.012, 1, 1, 0], [0.15, 0.03, 1, 1, 0.01], [0.3, 0.04, 1, 1, 0], [0.7, 0.045, 1.1, 1, 0], [1, 0.015, 1, 1, 0]], eyes: [0.1, 0.7, 0.4, 0.006], parts, rings: 10, around: 8 });
}
// a crocodile: low, long jaws, a ridged back, short sprawling legs
function crocodileGeometry() {
    const parts = [];
    for (const [z, sp, lp] of [[-0.9, 0.28, 0], [0.4, 0.48, Math.PI]]) for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.32, y: 0, z, foot: -0.22, r: 0.06, color: 0x4a5034, sp, lp: lp + (s > 0 ? Math.PI : 0), knee: 0.1 }));
    const g = bodyGeometry({
        len: 4, top: 0x4a5434, belly: 0xb8b490, stripes: 0.3, stripeN: 40, mottle: 0.12,
        prof: [[0, 0.05, 1.4, 0.5, 0], [0.12, 0.1, 1.3, 0.55, 0], [0.18, 0.14, 1.2, 0.7, 0.02], [0.35, 0.28, 1.25, 0.6, 0], [0.5, 0.26, 1.2, 0.6, 0], [0.75, 0.12, 0.8, 1, 0], [1, 0.02, 0.5, 1.4, 0]],
        eyes: [0.16, 0.6, 0.8, 0.025], parts,
    });
    return g;
}
// a freshwater turtle: a domed shell, head and flippers out
function turtleGeometry() {
    const parts = [];
    for (const [z, sp] of [[-0.15, 0.3], [0.15, 0.7]]) for (const s of [-1, 1]) parts.push(finPart({ x: s * 0.16, y: -0.02, z, len: 0.14, wid: 0.07, color: 0x5a6040, side: s, yaw: 0.9, roll: -0.2, sp, limb: 0.5, lp: s > 0 ? 0 : Math.PI }));
    const shell = xf(blob(0.25, 0x4a4a30, 1, 0.06, 3), { p: [0, 0.03, 0], s: [0.85, 0.4, 1] });
    shade(shell, (c, x, y, z) => c.multiplyScalar(0.8 + 0.3 * Math.sin(x * 30) * Math.sin(z * 26)));
    parts.push(shell);
    return bodyGeometry({ len: 0.6, top: 0x6a6a48, belly: 0xc8c098, prof: [[0, 0.03, 1, 1, 0.02], [0.12, 0.04, 1, 1, 0.01], [0.25, 0.08, 1.5, 0.6, 0], [0.75, 0.08, 1.5, 0.6, 0], [1, 0.015, 1, 1, 0]], eyes: [0.05, 0.7, 0.4, 0.008], parts, rings: 12, around: 8 });
}
// an ammonite: a ribbed coiled shell with a ring of arms
function ammoniteGeometry() {
    const pts = [], radii = [];
    for (let i = 0; i <= 50; i++) { const t = i / 50, an = t * Math.PI * 5, r = 0.04 + 0.34 * Math.exp(t * 1.4) / Math.exp(1.4); pts.push([Math.cos(an) * r, Math.sin(an) * r, 0]); radii.push(0.015 + 0.17 * Math.pow(t, 1.4)); }
    const shell = tube(pts, radii, 9, 0xe0c890);
    // ribs and a brown banding
    shade(shell, (c, x, y, z) => { const an = Math.atan2(y, x); c.multiplyScalar(0.7 + 0.3 * Math.abs(Math.sin(an * 14 + Math.hypot(x, y) * 30))); if (Math.sin(an * 3) > 0.6) c.lerp(new THREE.Color(0x8a5a3a), 0.35); });
    const parts = [xf(shell, { r: [0, Math.PI / 2, 0] })];
    for (let k = 0; k < 8; k++) parts.push(xf(leaf(0.28, 0.03, 0xc8907a, { segs: 3, droop: 0.15 }), { p: [0, -0.18, 0.2], r: [0, Math.PI / 2 + (k - 3.5) * 0.12, 0.15 + (k % 2) * 0.15] }));
    return merge(parts);
}

// the fireball and its column on the horizon: a glowing billboard, unfogged
function createFireball(a) {
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uRise: { value: 0 } },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
            ${NOISE_GLSL}
            varying vec2 vUv; uniform float uTime, uK, uRise;
            void main() {
                vec2 p = vUv - vec2(0.5, 0.0);
                // the fireball's dome at the horizon
                float r = length(p * vec2(1.0, 1.6));
                float dome = exp(-r * r * 30.0);
                // the column of hot ejecta climbing above it, ragged at its edges
                float h = vUv.y;
                float w = 0.05 + 0.12 * h * uRise;
                float n = fbm(vec2(p.x * 9.0, h * 5.0 - uTime * 0.15));
                float col = (1.0 - smoothstep(w * 0.3, w, abs(p.x) + (n - 0.5) * 0.08)) * (1.0 - smoothstep(uRise - 0.2, uRise + 0.05, h)) * (0.5 + 0.5 * n);
                // a wide glow on the sky round it
                float halo = exp(-r * r * 4.0) * 0.5;
                vec3 c = vec3(1.0, 0.55, 0.18) * col * 1.4 + vec3(1.0, 0.85, 0.55) * dome * 2.2 + vec3(1.0, 0.4, 0.15) * halo;
                gl_FragColor = vec4(c * uK, 1.0);
            }`,
    }));
    const mesh = new THREE.Mesh(a.track(new THREE.PlaneGeometry(1, 1)), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    mesh.visible = false;
    return { mesh, mat };
}

export function createDay5View(a, scene, camera, sim, renderer, quality) {
    const world = sim.world;
    const dir = lookDirector(sim, LOOKS);
    const look = dir.look;
    const cols = landColors(world, sim);
    const ocean5 = landOcean();
    const terrU = { uEra: { value: sim.era }, uHeat: { value: 0 } };
    HEAT.uHeat5.value = 0;
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        noVents: true,
        ownLife: true,
        ocean: ocean5.ext,
        terrain: { uniforms: terrU, decl: TERRAIN_DECL, color: TERRAIN_COLOR, colorAt: (x, h, z, sl) => cols.era0(x, h, z, sl), colorAtB: (x, h, z, sl) => cols.era1(x, h, z, sl), maxSegs: quality.level > 1 ? 190 : 130 },
        create({ smoke, glow, shared }) {
            const group = new THREE.Group();
            scene.add(group);
            const site = (id) => sim.allSites.find((s) => s.id === id);
            const rng = rngOf(sim.seed * 5 + 13);

            const rivers = createRivers(a, world, shared, { clear: 0x2e5a50, mud: 0x5a4a30 });
            group.add(rivers.group);
            const isles = createIslands(a, sim, shared, quality);
            const plain = createPlain(a, sim, shared, quality);
            group.add(isles.group, plain.group);

            // ---------- the sponge reef ----------
            const rs = site('spongereef');
            let reef = null;
            if (rs) {
                reef = new THREE.Mesh(a.track(reefGeometry(rng)), landMaterial(a, shared, { sway: 0.01, rough: 0.9 }));
                reef.position.set(rs.x, world.height(rs.x, rs.z) - 0.3, rs.z);
                group.add(reef);
            }
            // the lagoon: milky, salty water; the bait ball darkens and ripples the sea over it
            const lg = site('lagoon');

            // ---------- the animals ----------
            const NB = 150;
            const bait = createSpecies(a, shared, baitFishGeometry(), NB, { swim: 1, rate: 11, sheen: 0.8 });
            const ichy = createSpecies(a, shared, ichthyosaurGeometry(), 3, { swim: 0.8, flap: 0.3, rate: 2.2, sheen: 0.3 });
            const rham = createSpecies(a, shared, rhamphGeometry(), 4, { flap: 1, rate: 6 });
            const arch = createSpecies(a, shared, archaeopteryxGeometry(), 3, { walk: 1, rate: 7 });
            const comp = createSpecies(a, shared, bipedGeometry({ len: 1, top: 0x8a7a4a, belly: 0xd8c898, hip: 0.12, leg: 0.28, stripes: 0.2 }), 3, { walk: 1, rate: 6 });
            const amm = createSpecies(a, shared, ammoniteGeometry(), 14, { flap: 0.3, rate: 1.5, sheen: 0.4 });
            const ples = createSpecies(a, shared, plesiosaurGeometry(), 2, { swim: 0.2, flap: 0.6, rate: 0.9 });
            const trik = createSpecies(a, shared, triceratopsGeometry(), 5, { walk: 1, rate: 1.4 });
            const edmo = createSpecies(a, shared, edmontosaurGeometry(), 7, { walk: 1, rate: 1.4 });
            const trex = createSpecies(a, shared, tyrannosaurGeometry(), 1, { walk: 1, rate: 1.1 });
            const quet = createSpecies(a, shared, quetzalcoatlusGeometry(), 2, { walk: 1, rate: 1.8 });
            const mosa = createSpecies(a, shared, mosasaurGeometry(), 1, { swim: 0.6, flap: 0.3, rate: 0.9, sheen: 0.2 });
            const mult = createSpecies(a, shared, multiGeometry(), 3, { walk: 1, rate: 9 });
            const croc = createSpecies(a, shared, crocodileGeometry(), 2, { swim: 0.3, walk: 1, rate: 1.6 });
            const turt = createSpecies(a, shared, turtleGeometry(), 4, { flap: 0.6, rate: 2 });
            const bird = createSpecies(a, shared, birdGeometry(), 5, { walk: 1, rate: 6 });
            const all = [bait, ichy, rham, arch, comp, amm, ples, trik, edmo, trex, quet, mosa, mult, croc, turt, bird];
            all.forEach((sp) => group.add(sp.mesh));
            const herd = (n, rr) => Array.from({ length: n }, (_, i) => ({ dx: (rng() - 0.5) * rr, dz: (rng() - 0.5) * rr, ph: rng() * 6.283, sp: 0.8 + rng() * 0.4, i }));
            const H = { arch: herd(3, 6), comp: herd(3, 7), trik: herd(5, 26), edmo: herd(7, 26), trex: herd(1, 0), quet: herd(2, 12), mult: herd(3, 3), croc: herd(2, 8), bird: herd(5, 6) };
            const baitP = Array.from({ length: NB }, () => {
                // each fish turns about its own tilted axis inside the ball
                const ax = new THREE.Vector3(rng() - 0.5, 1, rng() - 0.5).normalize();
                const u0 = new THREE.Vector3(1, 0, 0).cross(ax).normalize(), v0 = ax.clone().cross(u0);
                return { u0, v0, ay: (rng() - 0.5) * 0.5, r: Math.cbrt(rng()), ph: rng() * 6.283, sp: 0.8 + rng() * 0.6 };
            });
            const ammP = Array.from({ length: 14 }, () => ({ an: rng() * 6.283, r: 2 + rng() * 9, h: 1.5 + rng() * 3, ph: rng() * 6.283 }));
            const prev = new Map();
            const visible = (s) => s && !s.gone && !s.hidden && s.era === sim.era;
            const walker = (sp, list, s, legH, scale) => list.forEach((h, i) => {
                if (!visible(s)) { sp.hide(i); return; }
                const x = s.x + h.dx + Math.sin(sim.t * 0.07 * h.sp + h.ph) * 2, z = s.z + h.dz + Math.cos(sim.t * 0.06 * h.sp + h.ph) * 2;
                const key = sp.mesh.id * 100 + i, p = prev.get(key) || { x, z, yaw: h.ph };
                const vx = x - p.x, vz = z - p.z, v = Math.hypot(vx, vz);
                const yaw = v > 1e-4 ? Math.atan2(vx, -vz) : p.yaw;
                const ny = p.yaw + Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * 0.1;
                prev.set(key, { x, z, yaw: ny });
                sp.set(i, x, Math.max(0, world.height(x, z)) + legH * scale, z, ny, scale, Math.min(1, v * 60 * 1.5 + 0.25));
            });
            // a swimmer circling a point at a depth
            const swimmer = (sp, i, cx, cz, r, w, ph, y, scale, gait = 1) => {
                const an = sim.t * w + ph;
                const x = cx + Math.cos(an) * r, z = cz + Math.sin(an) * r;
                const s = Math.sign(w) || 1;
                sp.set(i, x, Math.min(-0.3, Math.max(world.height(x, z) + 0.6, y)), z, Math.atan2(-Math.sin(an) * s, Math.cos(an) * s), scale, gait);
            };

            // ---------- the impact: fireball, falling ejecta, embers ----------
            const fire = createFireball(a);
            scene.add(fire.mesh);
            const fb = site('fireball');
            const fbDir = new THREE.Vector2(fb ? fb.x : -1, fb ? fb.z : 0).normalize();
            const embers = createFall(a, quality, { color: 0xff8a3a, size: 0.3, speed: 5, n: 1200 });
            group.add(embers.points);
            let fireK = 0, flash = 0, impactT = -1, lastEnvStep = -1;

            let era = -1;
            const setEra = (e) => {
                era = e;
                terrU.uEra.value = e;
                isles.group.visible = e === 0;
                plain.group.visible = e === 1;
                if (reef) reef.visible = e === 0;
                rivers.u.uMudK.value = e === 0 ? 0.05 : 0.2;
                ocean5.setPatch(0, lg ? lg.x : 0, lg ? lg.z : 0, 26, e === 0 && lg ? 0.6 : 0, 0x9adcd0);
                ocean5.setPatch(1, 0, 0, 1, 0, 0x0a2a40);
                ocean5.setPatch(2, 0, 0, 1, 0, 0x6a5a40);
            };
            setEra(sim.era);
            const ball = site('baitball');
            return {
                event(e) {
                    if (e.type === 'jump') jumpBurst(glow, sim.craft);
                    if (e.type === 'chicxulub') { flash = 1; impactT = sim.t; }
                    if (e.type === 'ballGone' && ball && e.id === 'baitball') {
                        for (let i = 0; i < 30; i++) smoke.emit({ x: ball.x + (Math.random() - 0.5) * 8, y: 0.3, z: ball.z + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, life: 1.5, size: 1.5, grow: 2, color: 0xf0f6fa, alpha: 0.6, drag: 0.6 });
                    }
                },
                prepare(dt) {
                    if (sim.era !== era) setEra(sim.era);
                    // the haze is set fresh each frame from the act's own look (the tints below must not build up)
                    const moving = dir.update(dt);
                    if (!moving && sim.phase !== 'impact') { const L = LOOKS[sim.phase] || LOOKS[`era${sim.era}`]; look.fogColor.copy(L.fogColor); look.fogDensity = L.fogDensity; look.exposure = L.exposure; }
                    // the impact: blend toward the hot red sky as it heats
                    if (sim.phase === 'impact' || sim.phase === 'portal' || sim.phase === 'outcome') {
                        const k = sim.phase === 'impact' ? smooth(sim.heat * 1.15) : 1;
                        mixLook(look, LOOKS.impact, LOOKS.impactHot, k);
                        const st = Math.floor(k * 10);
                        if (st !== lastEnvStep) { lastEnvStep = st; look.envVersion++; }
                        look.exposure += flash * 0.8;
                    }
                    flash = Math.max(0, flash - dt * 0.6);
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    // ---------- the bait ball and its hunters ----------
                    const live = era === 0 && ball && !ball.gone && sim.phase !== 'cretaceous';
                    const bk = live ? sim.ball : 0;
                    const R = 1.2 + 4.2 * Math.sqrt(bk);
                    const nVis = Math.ceil(NB * bk);
                    baitP.forEach((f, i) => {
                        if (!live || i >= nVis) { bait.hide(i); return; }
                        const an = t * f.sp * 1.6 + f.ph, u0 = f.u0, v0 = f.v0;
                        const rr = R * f.r;
                        const x = ball.x + (u0.x * Math.cos(an) + v0.x * Math.sin(an)) * rr;
                        const y = ball.y + (u0.y * Math.cos(an) + v0.y * Math.sin(an)) * rr * 0.6 + f.ay * R;
                        const z = ball.z + (u0.z * Math.cos(an) + v0.z * Math.sin(an)) * rr;
                        const tx = -u0.x * Math.sin(an) + v0.x * Math.cos(an), tz = -u0.z * Math.sin(an) + v0.z * Math.cos(an);
                        bait.set(i, x, Math.min(-0.25, y), z, Math.atan2(tx, -tz), 1.1, 1);
                    });
                    const ich = site('ichthyosaur'), rh = site('rhamphorhynchus');
                    for (let i = 0; i < 3; i++) {
                        if (!live || !ich || ich.gone) { ichy.hide(i); continue; }
                        // circling the ball, each now and then lunging up through it
                        const lunge = Math.max(0, Math.sin(t * 0.35 + i * 2.1)) ** 6;
                        const an = t * (0.45 + i * 0.07) + i * 2.1;
                        const r = R + 6 - lunge * (R + 4);
                        const x = ball.x + Math.cos(an) * r, z = ball.z + Math.sin(an) * r;
                        const y = -4.5 - i * 0.8 + lunge * 3.2;
                        ichy.set(i, x, y, z, Math.atan2(-Math.sin(an), Math.cos(an)), 1, 1, lunge * 0.4);
                    }
                    for (let i = 0; i < 4; i++) {
                        if (!live || !rh || rh.gone) { rham.hide(i); continue; }
                        // circling above, then a steep dive to snatch at the surface
                        const ph = t * 0.4 + i * 1.6;
                        const dive = Math.max(0, Math.sin(ph * 0.7)) ** 8;
                        const an = t * (0.55 + i * 0.06) + i * 1.6;
                        const r = 6 + i * 1.5 - dive * 4;
                        const x = ball.x + Math.cos(an) * r, z = ball.z + Math.sin(an) * r;
                        const y = 0.6 + (1 - dive) * (5 + i * 1.5 + Math.sin(t + i) * 1.2);
                        rham.set(i, x, y, z, Math.atan2(-Math.sin(an), Math.cos(an)), 1.4, 1, -dive * 0.8, 0.35);
                        if (dive > 0.85 && Math.random() < dt * 6) smoke.emit({ x, y: 0.2, z, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 2, life: 0.8, size: 0.6, grow: 2, color: 0xf4f8fa, alpha: 0.7, drag: 0.8, lift: -6 });
                    }
                    // the sea boils and darkens over the ball
                    ocean5.setPatch(1, live ? ball.x : 0, live ? ball.z : 0, R * 2.2 + 4, live ? 0.45 * bk + 0.15 : 0, 0x0e3a52);
                    if (live && Math.hypot(ball.x - cp.x, ball.z - cp.z) < 160 && Math.random() < dt * 10 * bk * quality.particles) {
                        const an = Math.random() * 6.283, r = Math.random() * R;
                        smoke.emit({ x: ball.x + Math.cos(an) * r, y: 0.15, z: ball.z + Math.sin(an) * r, vx: 0, vz: 0, vy: 1.2 + Math.random(), life: 0.7, size: 0.5, grow: 1.5, color: 0xffffff, alpha: 0.5, drag: 1, lift: -4 });
                    }
                    // ---------- the rest of the Jurassic ----------
                    walker(arch, H.arch, site('archaeopteryx'), 0.14, 1.5);
                    walker(comp, H.comp, site('compsognathus'), 0.28, 1);
                    const am = site('ammonites');
                    ammP.forEach((p, i) => {
                        if (!visible(am)) { amm.hide(i); return; }
                        const an = p.an + t * 0.05;
                        const x = am.x + Math.cos(an) * p.r, z = am.z + Math.sin(an) * p.r;
                        amm.set(i, x, Math.min(-0.8, world.height(x, z) + p.h + Math.sin(t * 0.8 + p.ph) * 0.3), z, an + Math.PI, 1.5, 1);
                    });
                    const pl = site('plesiosaur');
                    for (let i = 0; i < 2; i++) { if (!visible(pl)) { ples.hide(i); continue; } swimmer(ples, i, pl.x + i * 6, pl.z - i * 4, 5 + i * 3, 0.12 * (i ? -1 : 1), i * 2, -2.6 - i, 1, 0.8); }
                    // ---------- the last dinosaurs ----------
                    walker(trik, H.trik, site('triceratops'), 1.6, 1);
                    walker(edmo, H.edmo, site('edmontosaurus'), 2.1, 1);
                    walker(trex, H.trex, site('tyrannosaurus'), 2.7, 1);
                    walker(quet, H.quet, site('quetzalcoatlus'), 2.4, 1);
                    const mo = site('mosasaur');
                    if (visible(mo)) swimmer(mosa, 0, mo.x, mo.z, 6, 0.1, 0, -3.5, 1, 0.8); else mosa.hide(0);
                    // ---------- the survivors ----------
                    walker(mult, H.mult, site('burrow'), 0.04, 1.6);
                    walker(croc, H.croc, site('crocodile'), 0.1, 1);
                    walker(bird, H.bird, site('bird'), 0.16, 1.3);
                    const tu = site('turtle');
                    for (let i = 0; i < 4; i++) { if (!visible(tu)) { turt.hide(i); continue; } swimmer(turt, i, tu.x, tu.z, 1.5 + i * 0.8, 0.2 * (i % 2 ? -1 : 1), i * 1.7, -0.35, 1.3, 0.6); }
                    all.forEach((sp) => sp.commit());

                    // ---------- the impact ----------
                    const heat = sim.phase === 'impact' ? sim.heat : sim.phase === 'portal' || sim.phase === 'outcome' ? 1 : 0;
                    terrU.uHeat.value = era === 1 ? heat : 0;
                    HEAT.uHeat5.value = era === 1 ? heat : 0;
                    const wantFire = impactT >= 0 || sim.phase === 'impact' ? 1 : 0;
                    fireK += (wantFire - fireK) * Math.min(1, dt * 0.8);
                    fire.mesh.visible = fireK > 0.01;
                    if (fire.mesh.visible) {
                        const since = impactT >= 0 ? sim.t - impactT : 60;
                        const rise = Math.min(1, since / 40);
                        // inside the sky dome (radius 1500), drawn just after it; the land hides its foot
                        const D = 1300;
                        fire.mesh.position.set(cp.x + fbDir.x * D, 530, cp.z + fbDir.y * D);
                        fire.mesh.scale.set(800, 1100, 1);
                        fire.mesh.lookAt(cp.x, 530, cp.z);
                        fire.mat.uniforms.uK.value = fireK * (0.8 + flash * 1.5);
                        fire.mat.uniforms.uRise.value = 0.15 + 0.75 * rise;
                        fire.mat.uniforms.uTime.value = t;
                    }
                    if (era === 1 && heat > 0) {
                        // glowing ejecta streaking down through the sky
                        const n = Math.round((2 + heat * 10) * quality.particles * dt * 60 / 6);
                        for (let i = 0; i < n; i++) {
                            const an = Math.random() * 6.283, r = 60 + Math.random() * 260;
                            glow.emit({ x: cp.x + Math.cos(an) * r, y: 160 + Math.random() * 60, z: cp.z + Math.sin(an) * r, vx: -fbDir.x * 25, vz: -fbDir.y * 25, vy: -60 - Math.random() * 40, life: 2.2, size: 1.2 + Math.random() * 1.5, color: Math.random() < 0.6 ? 0xffa050 : 0xffe0a0, alpha: 0.95, drag: 0 });
                        }
                        // smoke from the fires on the ground, near the camera
                        if (heat > 0.3 && Math.random() < dt * 3 * heat * quality.particles) {
                            const an = Math.random() * 6.283, r = 30 + Math.random() * 140, x = cp.x + Math.cos(an) * r, z = cp.z + Math.sin(an) * r, h = world.height(x, z);
                            if (h > 1) for (let k = 0; k < 6; k++) smoke.emit({ x: x + (Math.random() - 0.5) * 4, y: h + 2 + k * 2, z: z + (Math.random() - 0.5) * 4, vx: 1.5, vz: 0.6, vy: 4 + Math.random() * 4, life: 7, size: 6 + Math.random() * 5, grow: 2.6, color: Math.random() < 0.5 ? 0x2a2420 : 0x4a3a30, alpha: 0.45, drag: 0.2, lift: 0.4 });
                        }
                    }
                    embers.update(dt, cp, era === 1 ? Math.min(0.9, heat * 1.1) : 0, { x: -fbDir.x * 2, z: -fbDir.y * 2 });
                },
                markers(add) {
                    portalMarker(sim, add);
                },
            };
        },
    });
}
