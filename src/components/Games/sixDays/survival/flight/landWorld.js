// Six Days, days 3 to 6: the land of the flight levels (pure logic, no
// three.js). Where day 1's world is a sea of volcanic islands, these days fly
// over land: a seeded continent with hills, a ridge of old mountains, river
// valleys running to the coast and a shelf of shallow sea, plus smaller
// islands. It keeps the same interface as world.js ({ seed, islands, pools,
// radius, height(x, z) }), so the craft, the terrain meshes and the ocean
// work unchanged; the "islands" are the landmasses. Water level is y = 0.
//   world.rivers   [{ pts: [{ x, z, bed, w, t }], mouth, source, falls }]
//   world.riverAt(x, z)  the nearest river point { river, i, t, d, bed, w }
//   world.ground(x, z)   the land without the river valleys
import { createRng, clamp01, smooth } from '../core.js';
import { fbm, ridged } from './world.js';

export const LAND = {
    radius: 300,
    seaFloor: -15,
};

// opts: { main: { r, h, d }, islands: [{ r, h }], rivers, wet (lower, wetter
// land), seaFloor, continental: { h } (no sea: an open plain to the horizon,
// see createContinent) }
export function createLandWorld(seed, opts = {}) {
    if (opts.continental) return createContinent(seed, opts);
    const rng = createRng((seed * 4099 + 71) >>> 0);
    const m = opts.main || {};
    const a0 = rng() * Math.PI * 2;
    const islands = [];
    // the continent: off-centre, so the start (the middle) looks across its coast
    const main = {
        x: Math.cos(a0) * (m.d ?? 95), z: Math.sin(a0) * (m.d ?? 95),
        r: m.r ?? rng.range(150, 170), h: m.h ?? rng.range(30, 38),
        seed: Math.floor(rng() * 1000), stretch: rng.range(1.05, 1.3), ang: rng() * Math.PI,
        main: true,
    };
    islands.push(main);
    for (const spec of opts.islands || [{ r: 55, h: 18 }, { r: 42, h: 14 }]) {
        for (let tries = 0; tries < 300; tries++) {
            const a = a0 + Math.PI + rng.range(-1.6, 1.6), d = rng.range(150, 235);
            const isl = { x: Math.cos(a) * d, z: Math.sin(a) * d, r: spec.r * rng.range(0.9, 1.1), h: spec.h * rng.range(0.85, 1.15), seed: Math.floor(rng() * 1000), stretch: rng.range(0.85, 1.2), ang: rng() * Math.PI };
            if (Math.hypot(isl.x, isl.z) + isl.r > LAND.radius + 10) continue;
            if (islands.some((o) => Math.hypot(o.x - isl.x, o.z - isl.z) < (o.r + isl.r) * 1.25 + 20)) continue;
            if (Math.hypot(isl.x, isl.z) < isl.r + 35) continue;
            islands.push(isl);
            break;
        }
    }
    const world = { seed, islands, pools: [], radius: LAND.radius, rivers: [], land: true, wet: !!opts.wet, seaFloor: opts.seaFloor ?? LAND.seaFloor };
    world.ground = (x, z) => groundAt(world, x, z);
    // rivers: from the continent's high interior to its coast
    const nRiv = opts.rivers ?? 3;
    for (let k = 0; k < nRiv; k++) {
        const r = makeRiver(world, main, rng, k, nRiv);
        if (r) world.rivers.push(r);
    }
    world.height = (x, z) => heightAt(world, x, z);
    world.riverAt = (x, z, maxD = 60) => riverAt(world, x, z, maxD);
    return world;
}

// distance in a landmass's own stretched frame, with a ragged coast
function landU(isl, x, z) {
    const dx = x - isl.x, dz = z - isl.z;
    const c = Math.cos(isl.ang), s = Math.sin(isl.ang);
    const u = (dx * c + dz * s) / isl.stretch, v = (-dx * s + dz * c) * isl.stretch;
    const d = Math.hypot(u, v);
    // bays and headlands
    const rag = 1 + 0.34 * (fbm(x * 0.009 + isl.seed, z * 0.009, isl.seed, 4) - 0.5) + 0.08 * (fbm(x * 0.04, z * 0.04, isl.seed + 3, 3) - 0.5);
    return 1 - d * rag / isl.r; // > 0 on land
}

export function groundAt(world, x, z) {
    if (world.continental) return continentAt(world, x, z);
    // the sea floor: swells and a shelf near the land
    let h = world.seaFloor + 4 * fbm(x * 0.011, z * 0.011, 3);
    for (const isl of world.islands) {
        const u = landU(isl, x, z);
        if (u < -0.55) continue;
        // the shelf: a few metres of water, then the slope to the deep
        const shelf = -2.2 + 14 * Math.min(0, u + 0.06) + 1.2 * (fbm(x * 0.05, z * 0.05, 6) - 0.5);
        h = Math.max(h, shelf);
        if (u <= -0.02) continue;
        // land: a beach, rolling hills, and an old mountain ridge inland
        const t = clamp01(u);
        const beach = smooth(t / 0.07);
        const hills = fbm(x * 0.022, z * 0.022, isl.seed + 1, 5);
        const ridge = ridged(x * 0.012 + isl.seed, z * 0.012, isl.seed + 2, 4);
        let e = 1.2 + isl.h * (0.18 + 0.55 * smooth((t - 0.04) / 0.5)) * (0.55 + 0.6 * hills);
        e += isl.h * 0.85 * Math.pow(ridge, 2.2) * smooth((t - 0.3) / 0.4);
        if (world.wet) e *= 0.6;
        h = Math.max(h, -0.6 + (e + 0.6) * beach);
    }
    return h;
}

// ---------- the open continent ----------
// No coast anywhere in sight: a plain that runs on past the horizon, low on
// one side and rising on the other into hills and old worn mountains
// (main.up points uphill), with rivers crossing it from the high ground to
// the low. The one "island" is the land itself, centred on the start.
function createContinent(seed, opts) {
    const rng = createRng((seed * 4099 + 71) >>> 0);
    const c = opts.continental === true ? {} : opts.continental;
    const main = { x: 0, z: 0, r: LAND.radius, h: c.h ?? 22, seed: Math.floor(rng() * 1000), stretch: 1, ang: 0, up: rng() * Math.PI * 2, main: true, continental: true };
    const world = { seed, islands: [main], pools: [], radius: LAND.radius, rivers: [], land: true, continental: true, wet: !!opts.wet, seaFloor: opts.seaFloor ?? LAND.seaFloor };
    world.ground = (x, z) => groundAt(world, x, z);
    const nRiv = opts.rivers ?? 3;
    for (let k = 0; k < nRiv; k++) world.rivers.push(makeContinentRiver(world, main, rng, k, nRiv));
    world.height = (x, z) => heightAt(world, x, z);
    world.riverAt = (x, z, maxD = 60) => riverAt(world, x, z, maxD);
    return world;
}

function continentAt(world, x, z) {
    const m = world.islands[0];
    // -1 at the low side of the play area, +1 at the high side
    const s = (x * Math.cos(m.up) + z * Math.sin(m.up)) / m.r;
    const swell = fbm(x * 0.0055 + m.seed, z * 0.0055, m.seed + 5, 3);
    const hills = fbm(x * 0.019, z * 0.019, m.seed + 1, 4);
    const ridge = ridged(x * 0.011 + m.seed, z * 0.011, m.seed + 2, 4);
    let e = 2.6 + m.h * 0.42 * smooth((s + 1.3) / 2.8);
    e += m.h * 0.5 * (swell - 0.45);
    e += m.h * 0.3 * (hills - 0.4) * (0.35 + 0.65 * smooth((s + 0.3) / 1.1));
    e += m.h * 0.95 * Math.pow(ridge, 2.2) * smooth((s - 0.45) / 0.6);
    if (world.wet) e *= 0.6;
    return Math.max(1.8, e);
}

// a river across the plain: from the high ground to past the low edge
function makeContinentRiver(world, m, rng, k, n) {
    const off = k - (n - 1) / 2;
    const as = m.up + off * 0.75 + rng.range(-0.2, 0.2);
    const sd = m.r * rng.range(0.55, 0.85);
    const am = m.up + Math.PI - off * 0.55 + rng.range(-0.15, 0.15);
    const md = m.r + 110;
    const sx = Math.cos(as) * sd, sz = Math.sin(as) * sd, mx = Math.cos(am) * md, mz = Math.sin(am) * md;
    const N = 60, pts = [];
    const L = Math.hypot(mx - sx, mz - sz);
    const nx = -(mz - sz) / L, nz = (mx - sx) / L;
    const ph = rng() * 6.283, amp = rng.range(12, 20), waves = rng.range(3, 4.4);
    for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        const mw = amp * Math.sin(t * Math.PI * waves + ph) * Math.sin(Math.PI * t) * (0.6 + t * 0.8);
        pts.push({ x: sx + (mx - sx) * t + nx * mw, z: sz + (mz - sz) * t + nz * mw, t });
    }
    // a smooth fall from the uplands to the plain, always below the banks
    const b0 = groundAt(world, pts[0].x, pts[0].z) - 2;
    const bEnd = Math.max(1.4, groundAt(world, mx, mz) - 2.2);
    for (const p of pts) {
        p.bed = Math.max(1.2, Math.min(b0 + (bEnd - b0) * Math.pow(p.t, 0.8), groundAt(world, p.x, p.z) - 1.6));
        const braid = Math.exp(-Math.pow((p.t - 0.55) / 0.09, 2));
        p.w = 1.4 + 4.6 * p.t + 4 * braid;
        p.braid = braid;
    }
    for (let i = 1; i < N; i++) if (pts[i].bed > pts[i - 1].bed - 0.01) pts[i].bed = Math.max(1.0, pts[i - 1].bed - 0.01);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const pad = 30;
    return { id: k, pts, falls: 0, box: [minX - pad, maxX + pad, minZ - pad, maxZ + pad], mouth: pts[N - 1], source: pts[0], island: m, valley: 20 };
}

// ---------- rivers ----------
function makeRiver(world, isl, rng, k, n) {
    // the mouth: on the coast, spread round the side facing the open sea
    const out = Math.atan2(-isl.z, -isl.x);
    const am = out + (k - (n - 1) / 2) * 1.05 + rng.range(-0.25, 0.25);
    // walk out from the centre until the ground meets the sea
    let mx = isl.x, mz = isl.z;
    for (let d = 0; d < isl.r * 2; d += 2) {
        const x = isl.x + Math.cos(am) * d, z = isl.z + Math.sin(am) * d;
        if (groundAt(world, x, z) < -0.8) { mx = x; mz = z; break; }
    }
    if (Math.hypot(mx, mz) > LAND.radius - 20) return null;
    // the source: high inland, toward the ridge
    const as = am + Math.PI + rng.range(-0.7, 0.7);
    const sd = isl.r * rng.range(0.15, 0.35);
    const sx = isl.x + Math.cos(as) * sd, sz = isl.z + Math.sin(as) * sd;
    const N = 46, pts = [];
    const L = Math.hypot(mx - sx, mz - sz);
    const nx = -(mz - sz) / L, nz = (mx - sx) / L;
    const ph = rng() * 6.283, amp = rng.range(9, 15), waves = rng.range(2.2, 3.4);
    for (let i = 0; i < N; i++) {
        const t = i / (N - 1);
        // meanders that grow downstream, none at the very ends
        const mw = amp * Math.sin(t * Math.PI * waves + ph) * Math.sin(Math.PI * t) * (0.5 + t);
        pts.push({ x: sx + (mx - sx) * t + nx * mw, z: sz + (mz - sz) * t + nz * mw, t });
    }
    // the bed: a gentle upland stretch, a waterfall a quarter of the way
    // down, then a concave profile to the sea (steeper above, flat near the
    // mouth), never above the ground
    const falls = Math.round(N * rng.range(0.2, 0.3));
    const tf = falls / (N - 1);
    const b0 = groundAt(world, pts[0].x, pts[0].z) - 2;
    const bTop = b0 - 2.5; // just above the falls
    const bLow = Math.max(4, bTop - 8);
    for (let i = 0; i < N; i++) {
        const p = pts[i];
        const prof = p.t < tf ? b0 + (bTop - b0) * (p.t / tf) : -0.8 + (bLow + 0.8) * Math.pow((1 - p.t) / (1 - tf), 1.6);
        p.bed = Math.min(prof, groundAt(world, p.x, p.z) - 1.6);
        // water half-width; a braided stretch two thirds of the way down
        const braid = Math.exp(-Math.pow((p.t - 0.62) / 0.07, 2));
        p.w = 1.3 + 4.2 * p.t + 4 * braid;
        p.braid = braid;
    }
    // smooth the bed below the falls so it never climbs
    for (let i = 1; i < N; i++) if (pts[i].bed > pts[i - 1].bed - 0.02) pts[i].bed = pts[i - 1].bed - 0.02;
    pts[N - 1].bed = Math.min(pts[N - 1].bed, -0.6);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const pad = 30;
    return { id: k, pts, falls, box: [minX - pad, maxX + pad, minZ - pad, maxZ + pad], mouth: pts[N - 1], source: pts[0], island: isl, valley: 16 };
}

// the nearest point of any river: { river, i, t, d, bed, w } or null
export function riverAt(world, x, z, maxD = 60) {
    let best = null, bd = maxD;
    for (const r of world.rivers) {
        const b = r.box;
        if (x < b[0] - maxD || x > b[1] + maxD || z < b[2] - maxD || z > b[3] + maxD) continue;
        const P = r.pts;
        for (let i = 0; i < P.length - 1; i++) {
            const p = P[i], q = P[i + 1];
            const dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1;
            const k = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l2));
            const d = Math.hypot(x - p.x - dx * k, z - p.z - dz * k);
            if (d < bd) {
                bd = d;
                best = { river: r, i, k, t: p.t + (q.t - p.t) * k, d, bed: p.bed + (q.bed - p.bed) * k, w: p.w + (q.w - p.w) * k };
            }
        }
    }
    return best;
}

export function heightAt(world, x, z) {
    let h = groundAt(world, x, z);
    const r = world.rivers.length ? riverAt(world, x, z, 34) : null;
    if (r) {
        const W = r.river.valley + r.w * 1.6;
        if (r.d < W && h > r.bed) {
            const k = smooth((r.d - r.w * 0.7) / (W - r.w * 0.7));
            h = r.bed + (h - r.bed) * Math.pow(k, 1.3);
        }
        if (r.d < r.w) h = Math.min(h, r.bed - 0.7 * (1 - r.d / r.w));
    }
    return h;
}

// a point along a river at fraction t (0 source .. 1 mouth)
export function riverPoint(r, t) {
    const P = r.pts, f = Math.max(0, Math.min(P.length - 1.001, t * (P.length - 1)));
    const i = Math.floor(f), k = f - i, p = P[i], q = P[i + 1];
    return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, bed: p.bed + (q.bed - p.bed) * k, w: p.w + (q.w - p.w) * k, dx: q.x - p.x, dz: q.z - p.z, t };
}

// is (x, z) on dry land (above the sea, outside the river channels)?
export const onLand = (world, x, z, min = 1) => world.height(x, z) > min;
