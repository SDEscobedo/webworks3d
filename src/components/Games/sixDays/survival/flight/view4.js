// Day 4 view: "Lights for seasons". One river plain, seen under two lights.
//   The coal swamp (about 305 million years ago, near the equator): a warm,
//   wet haze; forests of scale trees 30 m tall, giant horsetails along the
//   channels, tree ferns, dark peat pools; griffinflies over the water and
//   a giant millipede on the forest floor. Lightning starts a wildfire: a
//   glowing ring of flame spreads out under a smoke pall, leaving charred
//   snags and black ground behind it.
//   The time jump: a burst of light, then the same river plain about 50 million
//   years later, carried close to the South Pole.
//   The polar forest (about 255 million years ago): Glossopteris woods in
//   autumn under a low golden sun. As the act goes on the sun sinks, the
//   leaves yellow and fall, frost settles and the polar night closes in;
//   curtains of aurora move over the dark sky. Dicynodonts graze, a
//   gorgonopsian stalks them, logs jam the rivers.
//   The great dying: a sickly, hot haze; a front of acid storms sweeps
//   over the land with rain under it, and the forest browns and loses its
//   leaves behind it. Lystrosaurus, the survivor, keeps walking.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { createFlightView } from './flightView.js';
import { fbm } from './world.js';
import { mixLook } from './view1.js';
import {
    PLANTS, landMaterial, instances, scatter, merge, xf, tube, shade,
    bodyGeometry, finPart, legPart, hornPart, createSpecies, createRivers, landLook, lookDirector, landOcean, createFall, jumpBurst, portalMarker, smooth,
} from './viewKit.js';

function rngOf(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ---------- the looks ----------
const LOOKS = {
    // the coal swamp: warm, wet, hazy; a soft high sun through a pale sky
    swamp: landLook({ top: 0x4f7fa8, hor: 0xbcd0c0, fog: 0xa8bca6, low: 0x8ea888, sun: 0xfff0d0, sunEl: 0.95, sunAz: 0.7, cover: 0.55, density: 0.0046,
        deep: 0x1d4a4a, shallow: 0x3c7a62, ground: 0x34402a, hemiSky: 0xc4d8d0, hemiK: 1.0, keyK: 1.8, under: 0x1c4438, waterFog: 0x1a3c30, cloud: 0x98a4a0, cloudLit: 0xf4f6ee, exposure: 0.95 }),
    // the polar autumn: a low golden sun, long shadows, crisp air
    polarDay: landLook({ top: 0x3a64a8, hor: 0xe8caa0, fog: 0xc8b8a0, low: 0xb09a80, sun: 0xffc890, sunEl: 0.2, sunAz: 2.2, sunK: 0.9, cover: 0.35, density: 0.0026,
        deep: 0x1a3a58, shallow: 0x3a6a78, ground: 0x4a3a28, hemiSky: 0x9ab4d8, hemiK: 0.8, key: 0xffc080, keyK: 2.0, under: 0x163a48, waterFog: 0x143440, cloud: 0x8a8a96, cloudLit: 0xffd8b0, halo: 0.5 }),
    // the polar night: deep blue dark, no sun; the aurora and the lamp light it
    polarNight: landLook({ top: 0x050a1c, hor: 0x16223a, fog: 0x101a2c, low: 0x0c1424, sun: 0x8090c0, sunEl: 0.05, sunAz: 2.6, sunK: 0.05, cover: 0.25, density: 0.0034,
        deep: 0x060e1a, shallow: 0x0e1e2a, ground: 0x0c1018, hemiSky: 0x30426a, hemiK: 0.32, key: 0x7a8ac8, keyK: 0.18, under: 0x061018, waterFog: 0x060e16, cloud: 0x10141e, cloudLit: 0x2a3044, disk: 0, halo: 0, exposure: 1.15 }),
    // the great dying: a hot, yellow-grey haze under heavy storm cloud
    dying: landLook({ top: 0x6e7468, hor: 0xc8b890, fog: 0xa8a080, low: 0x8a8068, sun: 0xffd8a0, sunEl: 0.55, sunAz: 1.3, sunK: 0.7, cover: 0.82, density: 0.0050, exposure: 0.9,
        deep: 0x2a3a34, shallow: 0x5a6a50, ground: 0x3a3428, hemiSky: 0xb8b0a0, keyK: 1.5, under: 0x2a3a30, waterFog: 0x24302a, cloud: 0x5a5850, cloudLit: 0xd8c8a8 }),
};
LOOKS.polar = LOOKS.polarDay;
LOOKS.jump = LOOKS.swamp;
LOOKS.era0 = LOOKS.swamp;
LOOKS.era1 = LOOKS.polarDay;
LOOKS.portal = LOOKS.dying;
LOOKS.outcome = LOOKS.dying;

// ---------- the land's colours ----------
const C = {
    floor: lin(0x5a5a48), floor2: lin(0x404234), mud: lin(0x4a3e2c), sand: lin(0xa89a74),
    peat: lin(0x2e2418), peat2: lin(0x3e3020), moss: lin(0x3e5a22), moss2: lin(0x52702a), fern: lin(0x2e4a1c),
    litter: lin(0x6a5232), litter2: lin(0x8a6a3a), heath: lin(0x6a6040), rock: lin(0x6c6862), rock2: lin(0x4e4a46), bank: lin(0x5a4a34),
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
function landColors(world, sim) {
    const peat = sim.allSites.find((s) => s.id === 'peat');
    const near = (x, z) => { const r = world.riverAt(x, z, 26); return r ? Math.max(0, 1 - (r.d - r.w) / 14) : 0; };
    // the coal swamp: mossy ground, dark peat in the hollows and by the bog
    const era0 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 41, 3), m = fbm(x * 0.025, z * 0.025, 42, 3);
        if (h < -0.8) return tmp.copy(C.floor).lerp(C.floor2, n);
        if (h < 0.9) return tmp.copy(C.mud).lerp(C.peat, n * 0.6);
        tmp.copy(C.moss).lerp(C.moss2, n).lerp(C.fern, smooth((m - 0.5) * 4) * 0.6);
        // wet hollows: peat
        const wet = smooth((3.5 - h) / 3) * (0.5 + 0.5 * smooth((m - 0.4) * 5)) + near(x, z) * 0.6;
        tmp.lerp(tmp2.copy(C.peat).lerp(C.peat2, n), Math.min(1, wet) * 0.75);
        if (peat) { const d = Math.hypot(x - peat.x, z - peat.z) / 30; if (d < 1) tmp.lerp(C.peat, (1 - d) * 0.9); }
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), Math.max(smooth((slope - 0.55) * 3), smooth((h - 30) / 12)));
        return tmp;
    };
    // the polar forest: leaf litter, heath higher up, rock on the steep
    const era1 = (x, h, z, slope) => {
        const n = fbm(x * 0.07, z * 0.07, 43, 3), m = fbm(x * 0.03, z * 0.03, 44, 3);
        if (h < -0.8) return tmp.copy(C.floor).lerp(C.floor2, n * 0.6);
        if (h < 0.9) return tmp.copy(C.bank).lerp(C.sand, n * 0.5 * (1 - slope));
        tmp.copy(C.litter).lerp(C.litter2, n * 0.7).lerp(C.moss, smooth((m - 0.55) * 4) * 0.35);
        tmp.lerp(C.heath, smooth((h - 18) / 16));
        tmp.lerp(tmp2.copy(C.rock).lerp(C.rock2, n), Math.max(smooth((slope - 0.5) * 3), smooth((h - 34) / 12)));
        tmp.lerp(C.bank, near(x, z) * 0.5 * (1 - slope));
        return tmp;
    };
    return { era0, era1 };
}

// the land's live shading: the wildfire's burnt ground and its glowing edge,
// frost in the polar night, the dead land behind the storm front
const TERRAIN_DECL = /* glsl */ `
    uniform vec4 uFire; // strike x, z, radius, band
    uniform vec4 uFront; // direction x, z, position along it, on (0/1)
    uniform float uFrost;
    ${NOISE_GLSL}
`;
const TERRAIN_COLOR = /* glsl */ `{
    float landK = smoothstep(0.3, 1.2, vWPos.y);
    if (uEra < 0.5 && uFire.z > 0.0) {
        float d = length(vWPos.xz - uFire.xy);
        float n = fbm(vWPos.xz * 0.18);
        float inner = uFire.z - uFire.w;
        float burnt = 1.0 - smoothstep(inner - 4.0 + n * 6.0, inner + 6.0 + n * 6.0, d);
        float ring = smoothstep(inner - 2.0, inner + uFire.w * 0.5, d) * (1.0 - smoothstep(uFire.z - 3.0 + n * 4.0, uFire.z + 2.0 + n * 4.0, d));
        vec3 ash = mix(vec3(0.018, 0.016, 0.015), vec3(0.09, 0.085, 0.08), smoothstep(0.55, 0.8, fbm(vWPos.xz * 0.6)));
        diffuseColor.rgb = mix(diffuseColor.rgb, ash, max(burnt, ring) * landK);
        float flick = 0.55 + 0.45 * sin(uTime * 7.0 + vWPos.x * 0.9) * sin(uTime * 5.3 + vWPos.z * 1.1);
        totalEmissiveRadiance += vec3(1.0, 0.3, 0.04) * ring * landK * flick * (1.2 + 2.5 * smoothstep(0.45, 0.75, n));
        // embers still smoulder in the burnt ground
        totalEmissiveRadiance += vec3(0.9, 0.2, 0.02) * burnt * landK * smoothstep(0.78, 0.92, fbm(vWPos.xz * 0.9 + uTime * 0.05)) * 0.8 * (1.0 - smoothstep(0.0, 60.0, inner - d));
    }
    if (uEra > 0.5) {
        float flatK = smoothstep(0.6, 0.9, vWN.y);
        float fr = uFrost * flatK * landK * smoothstep(0.35, 0.65, fbm(vWPos.xz * 0.25) + vWPos.y * 0.012);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.74), fr * 0.85);
        if (uFront.w > 0.5) {
            float al = dot(vWPos.xz, uFront.xy) - uFront.z;
            float dead = 1.0 - smoothstep(-20.0, 8.0, al + (fbm(vWPos.xz * 0.05) - 0.5) * 30.0);
            vec3 grey = mix(vec3(0.16, 0.13, 0.09), vec3(0.24, 0.2, 0.14), fbm(vWPos.xz * 0.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, grey, dead * landK * 0.85);
            // the rain-wet dark band just behind the front
            float wq = (al + 30.0) / 25.0;
            diffuseColor.rgb *= 1.0 - 0.35 * exp(-wq * wq) * landK;
        }
    }
}`;

// ---------- plants that burn, turn and die ----------
// Leaves are marked (attribute lf) from their colours before the plant is
// lit: a green or pale (per-instance tinted) part is a leaf. The material
// then burns the plant inside the fire's ring (leaves gone, the rest
// charred, the edge glowing), turns and sheds leaves in the polar autumn,
// and strips them behind the storm front.
function markLeaves(g) {
    const c = g.attributes.color, n = c.count, lf = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const r = c.getX(i), gg = c.getY(i), b = c.getZ(i);
        lf[i] = gg > r * 1.25 || Math.min(r, gg, b) > 0.55 ? 1 : 0;
    }
    g.setAttribute('lf', new THREE.BufferAttribute(lf, 1));
    return g;
}
const LIVE = { uFire: { value: new THREE.Vector4(0, 0, -1, 20) }, uFront: { value: new THREE.Vector4(1, 0, -1e4, 0) }, uAutumn: { value: 0 } };
function liveMaterial(a, shared, opts) {
    const m = landMaterial(a, shared, opts);
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
        base(sh, r);
        Object.assign(sh.uniforms, LIVE);
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float lf; varying float vLf; varying vec2 vInst;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vLf = lf;
                #ifdef USE_INSTANCING
                vInst = instanceMatrix[3].xz;
                #else
                vInst = vec2(0.0);
                #endif`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform vec4 uFire, uFront; uniform float uAutumn, uTime; varying float vLf; varying vec2 vInst;
                float hh21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                float hr = hh21(vInst * 0.137);
                float hl = hh21(floor(vWPosL.xz * 3.0 + vWPosL.y * 2.0) + vInst);
                // the wildfire
                if (uFire.z > 0.0) {
                    float d = length(vWPosL.xz - uFire.xy);
                    float burnt = 1.0 - smoothstep(uFire.z - uFire.w - 2.0, uFire.z - uFire.w + 4.0, d);
                    float ring = smoothstep(uFire.z - uFire.w - 3.0, uFire.z - uFire.w * 0.5, d) * (1.0 - smoothstep(uFire.z - 3.0, uFire.z + 2.0, d));
                    if (vLf > 0.5 && (burnt > 0.5 || (ring > 0.3 && hl < ring))) discard;
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.018, 0.016), max(burnt, ring * 0.85));
                    totalEmissiveRadiance += vec3(1.0, 0.32, 0.05) * ring * (0.5 + 0.5 * sin(uTime * 9.0 + vWPosL.y * 2.3 + vWPosL.x * 1.7)) * 2.4;
                }
                // the polar autumn: leaves turn, then fall
                if (uAutumn > 0.0 && vLf > 0.5) {
                    if (hl < uAutumn * 0.55 + hr * 0.2 * uAutumn) discard;
                    vec3 au = mix(vec3(0.62, 0.42, 0.08), vec3(0.45, 0.2, 0.05), hr);
                    diffuseColor.rgb = mix(diffuseColor.rgb, au * (0.6 + 0.6 * hl), smoothstep(0.0, 0.7, uAutumn - hr * 0.3));
                }
                // behind the storm front: brown, then bare
                if (uFront.w > 0.5) {
                    float al = dot(vWPosL.xz, uFront.xy) - uFront.z;
                    float dead = 1.0 - smoothstep(-25.0, 10.0, al);
                    if (vLf > 0.5 && hl < dead * 1.1 - 0.15) discard;
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.16, 0.08) * (0.7 + 0.5 * hl), dead * 0.85);
                }`);
    };
    return m;
}

// ---------- the forests ----------
function createSwamp(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 7 + 4);
    const dense = quality.level > 1 ? 1 : 0.55;
    const site = (id) => sim.allSites.find((s) => s.id === id);
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const patch = (x, z) => smooth((fbm(x * 0.012, z * 0.012, 45, 3) - 0.3) * 4);
    const group = new THREE.Group();
    const tall = liveMaterial(a, shared, { sway: 0.006 });
    const soft = liveMaterial(a, shared, { sway: 0.02 });
    const low = liveMaterial(a, shared, { sway: 0.06 });
    const plant = (kind, mat, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, markLeaves(PLANTS[kind](rng)), mat, mine));
        }
    };
    const near = (s, n, rmin, rmax, list) => { if (s) for (let i = 0; i < n; i++) { const an = rng() * 6.283, d = rmin + rng() * (rmax - rmin), x = s.x + Math.cos(an) * d, z = s.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.5) list.push({ x, y: h, z }); } };
    const green = (lo, hi) => new THREE.Color(lo).lerp(new THREE.Color(hi), rng());
    // scale trees: the canopy, 20 to 35 m tall
    const lep = scatter(world, rng, Math.round(700 * dense), (x, h, z, sl) => (h > 0.8 && h < 24 && sl < 4 && riverD(x, z) > 3 ? patch(x, z) * (1 - sl / 5) : 0), { gap: 5 });
    near(site('lepidodendron'), 24, 5, 26, lep);
    plant('lepidodendron', tall, lep.map((p) => ({ ...p, y: p.y - 0.4, yaw: rng() * 6.283, s: 24 + rng() * 12, color: green(0xd8e8c8, 0xffffff) })), 4);
    // giant horsetails thick along the channels
    const cal = scatter(world, rng, Math.round(900 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 0.3 && h < 10 && sl < 4 && d > 0.5 && d < 18 ? 1 - d / 20 : 0; }, { gap: 2 });
    near(site('calamites'), 30, 2, 14, cal);
    plant('calamites', soft, cal.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 6 + rng() * 5, color: green(0xd0e0b8, 0xffffff) })), 3);
    // tree ferns in the understorey
    const tf = scatter(world, rng, Math.round(520 * dense), (x, h, z, sl) => (h > 0.8 && h < 20 && sl < 4 ? 0.5 * patch(x, z) + 0.15 : 0), { gap: 4 });
    near(site('treefern'), 18, 3, 16, tf);
    plant('cycad', soft, tf.map((p) => ({ ...p, yaw: rng() * 6.283, s: 5 + rng() * 3, sy: 1.3 + rng() * 0.5, color: green(0xb8d8a8, 0xe8ffe0) })), 3);
    // ferns and seed ferns on the forest floor
    const fe = scatter(world, rng, Math.round(2200 * dense), (x, h, z, sl) => (h > 0.6 && h < 22 && sl < 4.5 ? 0.7 : 0), { gap: 2.4 });
    plant('seedFern', low, fe.map((p) => ({ ...p, yaw: rng() * 6.283, s: 2.2 + rng() * 2, color: green(0x9ac080, 0xe0ffd0) })), 2);
    return { group };
}
function createPolarForest(a, sim, shared, quality) {
    const world = sim.world, rng = rngOf(sim.seed * 11 + 5);
    const dense = quality.level > 1 ? 1 : 0.55;
    const site = (id) => sim.allSites.find((s) => s.id === id);
    const riverD = (x, z) => { const r = world.riverAt(x, z, 40); return r ? r.d - r.w : 99; };
    const patch = (x, z) => smooth((fbm(x * 0.011, z * 0.011, 47, 3) - 0.34) * 4);
    const group = new THREE.Group();
    const trees = liveMaterial(a, shared, { sway: 0.012 });
    const low = liveMaterial(a, shared, { sway: 0.05 });
    const plant = (kind, mat, items, variants = 3) => {
        for (let v = 0; v < variants; v++) {
            const mine = items.filter((_, i) => i % variants === v);
            if (mine.length) group.add(instances(a, markLeaves(PLANTS[kind](rng)), mat, mine));
        }
    };
    const near = (s, n, rmin, rmax, list) => { if (s) for (let i = 0; i < n; i++) { const an = rng() * 6.283, d = rmin + rng() * (rmax - rmin), x = s.x + Math.cos(an) * d, z = s.z + Math.sin(an) * d, h = world.height(x, z); if (h > 0.6) list.push({ x, y: h, z }); } };
    // Glossopteris woods, leaves already touched by autumn
    const leafCol = () => { const k = rng(); return k < 0.5 ? new THREE.Color(0x7a9a3a).lerp(new THREE.Color(0x9aae48), rng()) : k < 0.85 ? new THREE.Color(0xb8a03a).lerp(new THREE.Color(0xd0a040), rng()) : new THREE.Color(0xb06a2a); };
    const glo = scatter(world, rng, Math.round(1100 * dense), (x, h, z, sl) => (h > 1 && h < 28 && sl < 4.2 && riverD(x, z) > 2 ? patch(x, z) * (1 - sl / 5) + 0.05 : 0), { gap: 3.5 });
    near(site('glossopteris'), 26, 4, 24, glo);
    near(site('last-forest'), 40, 3, 26, glo);
    near(site('dieback'), 30, 3, 24, glo);
    plant('glossopteris', trees, glo.map((p) => ({ ...p, y: p.y - 0.3, yaw: rng() * 6.283, s: 12 + rng() * 9, sx: 0.9 + rng() * 0.4, color: leafCol() })), 4);
    // a few conifers on the higher ground
    const con = scatter(world, rng, Math.round(160 * dense), (x, h, z, sl) => (h > 14 && h < 40 && sl < 4 ? 0.6 : 0), { gap: 6 });
    plant('conifer', trees, con.map((p) => ({ ...p, y: p.y - 0.2, yaw: rng() * 6.283, s: 9 + rng() * 6, color: new THREE.Color(0xc0d0b8) })), 2);
    // horsetails (Phyllotheca) along the rivers, low ferns on the floor
    const hor = scatter(world, rng, Math.round(700 * dense), (x, h, z, sl) => { const d = riverD(x, z); return h > 0.3 && h < 8 && d > 0.3 && d < 12 ? 1 - d / 14 : 0; }, { gap: 1.8 });
    plant('calamites', low, hor.map((p) => ({ ...p, yaw: rng() * 6.283, s: 1.6 + rng() * 1.2, color: new THREE.Color(0xc8d0a8) })), 2);
    const fe = scatter(world, rng, Math.round(1600 * dense), (x, h, z, sl) => (h > 0.8 && h < 26 && sl < 4.5 ? 0.6 : 0), { gap: 2.6 });
    plant('grass', low, fe.map((p) => ({ ...p, yaw: rng() * 6.283, s: 0.8 + rng() * 0.8, color: new THREE.Color(0x8a8a48).lerp(new THREE.Color(0xb09048), rng()) })), 2);
    return { group };
}

// fallen logs: a jam in the river and the trunk that shows its growth rings
function logGeometry(len, r, ringed) {
    const parts = [];
    const bark = tube([[0, 0, -len / 2], [0, 0.02, 0], [0, 0, len / 2]], [r, r * 0.97, r * 0.92], 9, 0x4a3a2a);
    shade(bark, (c, x, y, z) => c.multiplyScalar(0.8 + 0.25 * Math.sin(Math.atan2(y, x) * 11 + z * 2)));
    parts.push(bark);
    if (ringed) {
        // the cut end: concentric growth rings, wide summer wood, thin dark winter lines
        const end = new THREE.RingGeometry(0.001, r * 0.97, 22, 14);
        const g = end.toNonIndexed(); end.dispose();
        const p = g.attributes.position, col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const d = Math.hypot(p.getX(i), p.getY(i)) / r;
            const band = Math.pow(Math.abs(Math.sin(d * 7 * Math.PI)), 6);
            const c = new THREE.Color(0xd8b07a).lerp(new THREE.Color(0x6a4428), band * 0.85);
            col.set([c.r, c.g, c.b], i * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.computeVertexNormals();
        parts.push(xf(g, { p: [0, 0, len / 2 + 0.01] }));
    }
    return merge(parts);
}

// ---------- the animals ----------
// Meganeura: a slender griffinfly with four long veined wings
function meganeuraGeometry() {
    const wing = (z, side, lp) => finPart({ x: 0.03 * side, y: 0.03, z, len: 0.36, wid: 0.075, color: 0xd8e4e8, side, yaw: 1.45, roll: 0, droop: -0.05, sp: 0.2, limb: 0.9, lp, shape: (t) => Math.sin(Math.PI * Math.min(1, t * 1.02)) * (1 - t * 0.3) });
    const parts = [wing(-0.06, 1, 0), wing(-0.06, -1, 0), wing(0.03, 1, 0.9), wing(0.03, -1, 0.9)];
    // wing veins: a darker leading edge and tip spot (pterostigma)
    parts.forEach((p) => shade(p, (c, x, y, z) => { const d = Math.abs(x); if (d > 0.3) c.set(0x5a4a3a); }));
    return bodyGeometry({
        len: 0.62, top: 0x3a6a6a, belly: 0x8ab0a0, stripes: 0.35, stripeN: 40,
        prof: [[0, 0.03, 1.1, 1, 0], [0.08, 0.035, 1, 1, 0], [0.2, 0.03, 1, 1, 0], [0.35, 0.02, 1, 1, 0], [1, 0.012, 1, 1, 0]],
        eyes: [0.04, 0.7, 0.3, 0.022], parts, rings: 14, around: 7,
    });
}
// Arthropleura: a long flat segmented body on many legs
function arthropleuraGeometry() {
    const parts = [];
    const n = 15;
    for (let i = 0; i < n; i++) {
        const sp = 0.08 + i * 0.058, z = -1.1 + sp * 2.2;
        for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.26, y: 0.08, z, foot: -0.08, r: 0.025, color: 0x6a4a30, sp, lp: i * 0.7 + (s > 0 ? Math.PI : 0), knee: 0.25 }));
    }
    // antennae
    parts.push(hornPart([[0.05, 0.08, -1.12], [0.12, 0.14, -1.3], [0.16, 0.12, -1.45]], [0.012, 0.009, 0.006], 0x4a3020, 0, 0.3));
    parts.push(hornPart([[-0.05, 0.08, -1.12], [-0.12, 0.14, -1.3], [-0.16, 0.12, -1.45]], [0.012, 0.009, 0.006], 0x4a3020, 0, 0.3));
    return bodyGeometry({
        len: 2.3, top: 0x6a3e26, belly: 0xa88a60, stripes: 0.55, stripeN: 85, mottle: 0.1,
        prof: [[0, 0.1, 1.9, 0.5, 0.08], [0.05, 0.14, 2.2, 0.42, 0.1], [0.5, 0.15, 2.3, 0.4, 0.1], [0.92, 0.12, 2.1, 0.4, 0.1], [1, 0.06, 1.6, 0.45, 0.1]],
        parts, rings: 30, around: 10,
    });
}
// a dicynodont: barrel body on sprawling legs, short tail, beaked head, two tusks
function dicynodontGeometry({ len = 1.8, top = 0x7a6a4a, belly = 0xc8b48a, deep = 1 } = {}) {
    const L = len / 1.8;
    const parts = [];
    for (const [z, sp, lp] of [[-0.42, 0.25, 0], [0.42, 0.7, Math.PI]]) for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.3 * L, y: 0, z: z * L, foot: -0.38 * L, r: 0.075 * L, color: top, sp, lp: lp + (s > 0 ? Math.PI : 0), knee: 0.15 }));
    // tusks from the upper jaw, pointing down
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.07 * L, -0.02 * L, -0.92 * L], [s * 0.08 * L, -0.12 * L, -0.95 * L], [s * 0.07 * L, -0.2 * L, -0.9 * L]], [0.03 * L, 0.022 * L, 0.01 * L], 0xe8dcc0, 0.04));
    const g = bodyGeometry({
        len, top, belly, mottle: 0.12, spots: 0.15,
        prof: [[0, 0.06, 0.9, 1.1 * deep, -0.08], [0.08, 0.12, 0.95, 1.05 * deep, -0.03], [0.2, 0.14, 1, 1, 0.02], [0.3, 0.28, 1.1, 0.9, 0.04], [0.55, 0.33, 1.15, 0.92, 0.05], [0.8, 0.24, 1, 0.9, 0.04], [1, 0.05, 1, 1, 0.02]],
        eyes: [0.1, 0.85, 0.45, 0.022 * L], parts,
    });
    // the horny beak: dark at the snout
    return shade(g, (c, x, y, z) => { if (z < -0.86 * L) c.lerp(new THREE.Color(0x2e2820), 0.7); });
}
// a gorgonopsian: long low body, deep long skull, sabre canines
function gorgonopsianGeometry() {
    const parts = [];
    for (const [z, sp, lp] of [[-0.5, 0.3, 0], [0.55, 0.65, Math.PI]]) for (const s of [-1, 1]) parts.push(legPart({ x: s * 0.24, y: 0, z, foot: -0.55, r: 0.07, color: 0x6a4a3a, sp, lp: lp + (s > 0 ? Math.PI : 0), knee: 0.22 }));
    for (const s of [-1, 1]) parts.push(hornPart([[s * 0.06, -0.05, -1.3], [s * 0.065, -0.17, -1.31], [s * 0.06, -0.27, -1.28]], [0.025, 0.018, 0.006], 0xf0e8d8, 0.08));
    parts.push(hornPart([[0, 0.05, 1.15], [0, 0.0, 1.5], [0, -0.08, 1.9]], [0.08, 0.05, 0.02], 0x7a5a44, 0.95, 0.4));
    const g = bodyGeometry({
        len: 2.8, top: 0x7a5440, belly: 0xc8a882, stripes: 0.25, stripeN: 22, mottle: 0.1,
        prof: [[0, 0.07, 0.75, 1.25, -0.05], [0.06, 0.13, 0.8, 1.2, 0], [0.13, 0.15, 0.85, 1.1, 0.03], [0.2, 0.12, 0.9, 1, 0.02], [0.32, 0.22, 1, 1, 0.02], [0.6, 0.25, 1, 1, 0.03], [0.85, 0.17, 1, 1, 0.03], [1, 0.08, 1, 1, 0.02]],
        eyes: [0.08, 0.7, 0.55, 0.025], parts,
    });
    return g;
}

// the aurora: curtains of light over the night sky
function createAurora(a, s) {
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: { value: 0 }, uK: { value: 0 } },
        vertexShader: /* glsl */ `
            attribute vec2 uv2a; varying vec2 vUv; uniform float uTime;
            void main() {
                vUv = uv2a;
                vec3 p = position;
                float w = sin(vUv.x * 9.0 + uTime * 0.25) * 6.0 + sin(vUv.x * 23.0 - uTime * 0.6) * 2.0;
                p.z += w * (0.5 + vUv.y);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }`,
        fragmentShader: /* glsl */ `
            ${NOISE_GLSL}
            varying vec2 vUv; uniform float uTime, uK;
            void main() {
                float rays = 0.35 + 0.65 * fbm(vec2(vUv.x * 40.0 + uTime * 0.3, uTime * 0.05));
                rays *= 0.6 + 0.4 * sin(vUv.x * 140.0 + uTime * 1.3 + fbm(vec2(vUv.x * 9.0, uTime * 0.1)) * 6.0);
                float base = smoothstep(0.0, 0.07, vUv.y) * pow(1.0 - vUv.y, 1.6);
                float ends = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
                vec3 col = mix(vec3(0.15, 1.0, 0.45), vec3(0.65, 0.25, 0.75), smoothstep(0.35, 0.9, vUv.y));
                gl_FragColor = vec4(col * rays * base * ends * uK * 1.6, 1.0);
            }`,
    }));
    const group = new THREE.Group();
    for (let k = 0; k < 3; k++) {
        const N = 80, len = 220 - k * 40, h = 46 + k * 8;
        const pos = [], uvs = [], idx = [];
        for (let i = 0; i <= N; i++) {
            const t = i / N, x = (t - 0.5) * len, z = Math.sin(t * 3.2 + k) * 30 + k * 25;
            pos.push(x, 0, z, x, h, z);
            uvs.push(t, 0, t, 1);
            if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv2a', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(idx);
        const m = new THREE.Mesh(a.track(g), mat);
        m.frustumCulled = false;
        m.position.y = k * 6;
        group.add(m);
    }
    group.position.set(s.x, s.y - 10, s.z);
    group.rotation.y = Math.atan2(s.x, s.z);
    group.visible = false;
    return { group, mat };
}

export function createDay4View(a, scene, camera, sim, renderer, quality) {
    const world = sim.world;
    const dir = lookDirector(sim, LOOKS);
    const look = dir.look;
    const cols = landColors(world, sim);
    const ocean4 = landOcean();
    const terrU = {
        uEra: { value: sim.era },
        uFire: { value: new THREE.Vector4(sim.strike.x, sim.strike.z, -1, 22) },
        uFront: { value: new THREE.Vector4(sim.frontN.x, sim.frontN.z, -1e4, 0) },
        uFrost: { value: 0 },
    };
    LIVE.uFire.value.set(sim.strike.x, sim.strike.z, -1, 22);
    LIVE.uFront.value.set(sim.frontN.x, sim.frontN.z, -1e4, 0);
    LIVE.uAutumn.value = 0;
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        noVents: true,
        ownLife: true,
        ocean: ocean4.ext,
        terrain: { uniforms: terrU, decl: TERRAIN_DECL, color: TERRAIN_COLOR, colorAt: (x, h, z, sl) => cols.era0(x, h, z, sl), colorAtB: (x, h, z, sl) => cols.era1(x, h, z, sl), maxSegs: quality.level > 1 ? 190 : 130 },
        create({ smoke, glow, shared }) {
            const group = new THREE.Group();
            scene.add(group);
            const site = (id) => sim.allSites.find((s) => s.id === id);
            const rng = rngOf(sim.seed * 5 + 9);

            const rivers = createRivers(a, world, shared, { clear: 0x2e5040, mud: 0x4a3a24 });
            group.add(rivers.group);
            const swamp = createSwamp(a, sim, shared, quality);
            const polar = createPolarForest(a, sim, shared, quality);
            group.add(swamp.group, polar.group);

            // ---------- logs: the river jam, the ringed trunk, charred logs ----------
            const logMat = liveMaterial(a, shared, { rough: 0.9 });
            const jam = site('logjam'), rings = site('rings'), charcoal = site('charcoal');
            const logs = [];
            if (jam) {
                const items = [];
                for (let i = 0; i < 14; i++) { const an = rng() * 6.283, d = rng() * 7; items.push({ x: jam.x + Math.cos(an) * d, y: Math.max(world.height(jam.x, jam.z), -0.2) + 0.3, z: jam.z + Math.sin(an) * d, yaw: rng() * 6.283, tilt: (rng() - 0.5) * 0.2, s: 0.8 + rng() * 0.5, color: 0xffffff }); }
                const m = instances(a, markLeaves(logGeometry(6, 0.3, false)), logMat, items);
                logs.push({ m, era: 1 }); group.add(m);
            }
            if (rings) {
                const m = instances(a, markLeaves(logGeometry(5, 0.55, true)), logMat, [{ x: rings.x, y: rings.y + 0.4, z: rings.z, yaw: rng() * 6.283, s: 1, color: 0xffffff }]);
                logs.push({ m, era: 1 }); group.add(m);
            }
            if (charcoal) {
                const items = [];
                for (let i = 0; i < 9; i++) { const an = rng() * 6.283, d = rng() * 9; items.push({ x: charcoal.x + Math.cos(an) * d, y: world.height(charcoal.x + Math.cos(an) * d, charcoal.z + Math.sin(an) * d) + 0.3, z: charcoal.z + Math.sin(an) * d, yaw: rng() * 6.283, s: 0.9 + rng() * 0.6, color: 0x2a2624 }); }
                const m = instances(a, markLeaves(logGeometry(7, 0.35, false)), logMat, items);
                logs.push({ m, era: 0, after: true }); group.add(m);
            }
            // marked leaves would vanish on logs: logs carry none
            logs.forEach((l) => { const at = l.m.geometry.attributes.lf; at.array.fill(0); at.needsUpdate = true; });

            // ---------- the aurora ----------
            const aurS = site('aurora');
            const aurora = aurS ? createAurora(a, aurS) : null;
            if (aurora) group.add(aurora.group);
            let aurK = 0;

            // ---------- the rain under the storm front ----------
            const rain = createFall(a, quality, { color: 0xb8c0b0, size: 0.22, speed: 24, n: 1800 });
            group.add(rain.points);

            // ---------- the animals ----------
            const mega = createSpecies(a, shared, meganeuraGeometry(), 6, { flap: 1, rate: 22 });
            const arth = createSpecies(a, shared, arthropleuraGeometry(), 2, { walk: 1, swim: 0.15, rate: 3 });
            const dicy = createSpecies(a, shared, dicynodontGeometry(), 7, { walk: 1, rate: 2.2 });
            const gorg = createSpecies(a, shared, gorgonopsianGeometry(), 2, { walk: 1, rate: 2.4 });
            const lyst = createSpecies(a, shared, dicynodontGeometry({ len: 1.1, top: 0xa88a5a, belly: 0xe0c898, deep: 1.15 }), 8, { walk: 1, rate: 3 });
            group.add(mega.mesh, arth.mesh, dicy.mesh, gorg.mesh, lyst.mesh);
            const herd = (n, rr) => Array.from({ length: n }, (_, i) => ({ dx: (rng() - 0.5) * rr, dz: (rng() - 0.5) * rr, ph: rng() * 6.283, sp: 0.8 + rng() * 0.4, i }));
            const dicyH = herd(7, 16), lystH = herd(8, 14), megaH = herd(6, 10);
            const prev = new Map();
            const walker = (sp, list, s, legH, scale, i0 = 0) => list.forEach((h, k) => {
                const i = i0 + k;
                if (!s || s.gone || s.hidden || s.era !== sim.era) { sp.hide(i); return; }
                const x = s.x + h.dx + Math.sin(sim.t * 0.07 * h.sp + h.ph) * 2, z = s.z + h.dz + Math.cos(sim.t * 0.06 * h.sp + h.ph) * 2;
                const key = sp.mesh.id * 100 + i, p = prev.get(key) || { x, z, yaw: h.ph };
                const vx = x - p.x, vz = z - p.z, v = Math.hypot(vx, vz);
                const yaw = v > 1e-4 ? Math.atan2(vx, -vz) : p.yaw;
                prev.set(key, { x, z, yaw: p.yaw + Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * 0.1 });
                sp.set(i, x, Math.max(0, world.height(x, z)) + legH * scale, z, prev.get(key).yaw, scale, Math.min(1, v * 60 * 1.5 + 0.25));
            });

            let era = -1;
            const setEra = (e) => {
                era = e;
                terrU.uEra.value = e;
                swamp.group.visible = e === 0;
                polar.group.visible = e === 1;
                logs.forEach((l) => { l.m.visible = l.era === e; });
                rivers.u.uMudK.value = e === 0 ? 0.35 : 0.12;
                LIVE.uFire.value.z = e === 0 ? LIVE.uFire.value.z : -1;
            };
            setEra(sim.era);
            const fireP = new THREE.Vector3(), frontP = new THREE.Vector3();
            let night = 0, lastEnvStep = -1;
            return {
                event(e) {
                    if (e.type === 'jump') jumpBurst(glow, sim.craft);
                    if (e.type === 'burnt') {
                        const q = site(e.id);
                        if (q) for (let i = 0; i < 24; i++) glow.emit({ x: q.x + (Math.random() - 0.5) * 10, y: q.y + 1 + Math.random() * 8, z: q.z + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 4 + Math.random() * 8, life: 1.5, size: 0.6 + Math.random(), color: 0xffa040, alpha: 1, drag: 0.4, lift: -4 });
                    }
                },
                prepare(dt) {
                    if (sim.era !== era) setEra(sim.era);
                    // the haze below is set fresh each frame from the act's own look
                    if (!dir.update(dt)) { const L = LOOKS[sim.phase] || LOOKS[`era${sim.era}`]; look.fogColor.copy(L.fogColor); look.fogDensity = L.fogDensity; }
                    // the polar autumn into night: blend the day and night looks by the light left
                    if (sim.phase === 'polar') {
                        night = 1 - (sim.daylight - 0.12) / 0.88;
                        mixLook(look, LOOKS.polarDay, LOOKS.polarNight, smooth(night));
                        const st = Math.floor(night * 10);
                        if (st !== lastEnvStep) { lastEnvStep = st; look.envVersion++; }
                    }
                    // low in the fire's smoke, the air goes orange and thick
                    if (era === 0 && sim.fireR > 0) {
                        const d = Math.hypot(sim.craft.x - sim.strike.x, sim.craft.z - sim.strike.z) - sim.fireR;
                        const k = Math.max(0, 1 - Math.abs(d) / 90) * 0.35;
                        look.fogColor.lerp(new THREE.Color(0x8a6a50), k);
                        look.fogDensity = LOOKS.swamp.fogDensity * (1 + k * 1.5);
                    }
                    if (sim.phase === 'dying' && sim.along(sim.craft.x, sim.craft.z) < sim.front + 40) look.fogColor.lerp(new THREE.Color(0x6a6a5a), 0.2);
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    // ---------- the wildfire ----------
                    const R = era === 0 ? sim.fireR : -1;
                    terrU.uFire.value.z = R;
                    LIVE.uFire.value.z = R;
                    if (R > 0) {
                        // flames and smoke on the stretch of the ring nearest the camera, and the pall over it all
                        const ca = Math.atan2(cp.z - sim.strike.z, cp.x - sim.strike.x);
                        const n = Math.round(26 * quality.particles);
                        for (let i = 0; i < n; i++) {
                            const an = ca + (Math.random() - 0.5) * (i < n * 0.7 ? Math.min(3.2, 160 / Math.max(R, 1)) : 6.283);
                            const r = R - Math.random() * 14;
                            const x = sim.strike.x + Math.cos(an) * r, z = sim.strike.z + Math.sin(an) * r, h = world.height(x, z);
                            if (h < 0.5) continue;
                            const far = Math.hypot(x - cp.x, z - cp.z);
                            if (i < n * 0.6 && far < 220) glow.emit({ x, y: h + Math.random() * 6, z, vx: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, vy: 4 + Math.random() * 7, life: 0.6 + Math.random() * 0.7, size: 1.4 + Math.random() * 2.2, color: Math.random() < 0.6 ? 0xff7a20 : 0xffc860, alpha: 0.9, drag: 0.6, lift: 2 });
                            if (Math.random() < 0.6) smoke.emit({ x, y: h + 4 + Math.random() * 6, z, vx: 2.5 + (Math.random() - 0.5) * 2, vz: 1.2 + (Math.random() - 0.5) * 2, vy: 5 + Math.random() * 6, life: 6 + Math.random() * 5, size: 6 + Math.random() * 6, grow: 3, color: Math.random() < 0.5 ? 0x2a2622 : 0x5a5248, alpha: 0.5, drag: 0.25, lift: 0.6 });
                        }
                        fireP.set(sim.strike.x + Math.cos(ca) * R, 0, sim.strike.z + Math.sin(ca) * R);
                        fireP.y = Math.max(world.height(fireP.x, fireP.z), 0) + 6;
                    }
                    // ---------- the polar night: frost, leaves falling, the aurora ----------
                    const autumn = sim.phase === 'polar' ? smooth(night * 1.2) : era === 1 ? 1 : 0;
                    LIVE.uAutumn.value = era === 1 ? 0.1 + 0.75 * autumn : 0;
                    terrU.uFrost.value = era === 1 ? (sim.phase === 'polar' ? smooth((night - 0.35) * 2) : 0.15) : 0;
                    if (aurora) {
                        const want = sim.phase === 'polar' && aurS && !aurS.hidden ? Math.max(0, night - 0.4) / 0.6 : 0;
                        aurK += (want - aurK) * Math.min(1, dt * 0.5);
                        aurora.mat.uniforms.uK.value = aurK;
                        aurora.mat.uniforms.uTime.value = t;
                        aurora.group.visible = aurK > 0.01;
                    }
                    // ---------- the storm front ----------
                    const on = sim.phase === 'dying' || sim.phase === 'portal' || sim.phase === 'outcome';
                    terrU.uFront.value.set(sim.frontN.x, sim.frontN.z, sim.front, on ? 1 : 0);
                    LIVE.uFront.value.copy(terrU.uFront.value);
                    const behind = on ? sim.along(cp.x, cp.z) - sim.front : 999;
                    rain.update(dt, cp, on ? Math.max(0, Math.min(0.85, (40 - behind) / 60)) : 0, { x: sim.frontN.x * 6, z: sim.frontN.z * 6 });
                    if (on) {
                        const k = sim.front - sim.along(cp.x, cp.z);
                        frontP.set(cp.x + sim.frontN.x * k, 0, cp.z + sim.frontN.z * k);
                        frontP.y = Math.max(world.height(frontP.x, frontP.z), 0) + 8;
                        // the storm wall: dark rain curtains along the front near the camera
                        const n = Math.round(10 * quality.particles);
                        for (let i = 0; i < n; i++) {
                            const s = (Math.random() - 0.5) * 300;
                            const x = frontP.x - sim.frontN.z * s - sim.frontN.x * Math.random() * 30, z = frontP.z + sim.frontN.x * s - sim.frontN.z * Math.random() * 30;
                            smoke.emit({ x, y: 20 + Math.random() * 40, z, vx: sim.frontN.x * 3.6, vz: sim.frontN.z * 3.6, vy: -2 - Math.random() * 3, life: 5 + Math.random() * 4, size: 14 + Math.random() * 12, grow: 1.6, color: Math.random() < 0.5 ? 0x4a4a44 : 0x6a685c, alpha: 0.32, drag: 0.1 });
                        }
                    }
                    // ---------- animals ----------
                    // griffinflies over the swamp: darting loops round their site
                    const mg = site('meganeura');
                    megaH.forEach((h, i) => {
                        if (era !== 0 || !mg || mg.gone) { mega.hide(i); return; }
                        const an = t * (0.9 + h.sp * 0.4) + h.ph;
                        const x = mg.x + h.dx + Math.cos(an) * 5, z = mg.z + h.dz + Math.sin(an * 1.3) * 5, y = mg.y + Math.sin(an * 2.1) * 1.5 + (h.i - 3) * 0.6;
                        const vx = -Math.sin(an) * 5, vz = Math.cos(an * 1.3) * 6.5;
                        mega.set(i, x, y, z, Math.atan2(vx, -vz), 1.5, 1, Math.sin(an * 2.1) * 0.2, Math.sin(an) * 0.3);
                    });
                    const ar = site('arthropleura');
                    walker(arth, [{ dx: 0, dz: 0, ph: 0, sp: 1, i: 0 }, { dx: 5, dz: -3, ph: 2, sp: 0.8, i: 1 }], era === 0 ? ar : null, 0.08, 1.1);
                    walker(dicy, dicyH, era === 1 ? site('dicynodont') : null, 0.38, 1);
                    walker(gorg, [{ dx: 0, dz: 0, ph: 0, sp: 1, i: 0 }, { dx: 9, dz: 6, ph: 1.5, sp: 1.1, i: 1 }], era === 1 ? site('gorgonopsian') : null, 0.55, 1);
                    walker(lyst, lystH, era === 1 && sim.phase !== 'polar' ? site('lystrosaurus') : null, 0.38 * 1.1 / 1.8, 1);
                    mega.commit(); arth.commit(); dicy.commit(); gorg.commit(); lyst.commit();
                },
                markers(add) {
                    if (era === 0 && sim.fireR > 0 && sim.fireR < 199) add(fireP.x, fireP.y, fireP.z, 'site', '#ff8a3a', 'Fire front');
                    if (sim.phase === 'dying') add(frontP.x, frontP.y, frontP.z, 'site', '#b8b85a', 'Storm front');
                    portalMarker(sim, add);
                },
            };
        },
    });
}
