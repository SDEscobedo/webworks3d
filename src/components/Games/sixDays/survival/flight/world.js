// Six Days, day 1: the world of the flight levels (pure logic, no three.js).
// A seeded archipelago of volcanic islands on a shallow sea. The same height
// function drives the craft's collisions (logic) and the terrain mesh (view),
// so what you see is what you hit. Water level is y = 0.
import { createRng, clamp, clamp01, smooth } from '../core.js';

// ---------- value noise (written for this project) ----------
function hash2(ix, iz, s) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z, s = 0) {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
export function fbm(x, z, s = 0, oct = 5) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let i = 0; i < oct; i++) {
        sum += amp * vnoise(x, z, s + i * 17); norm += amp;
        x = x * 2.03 + 5.3; z = z * 2.03 + 1.7; amp *= 0.5;
    }
    return sum / norm;
}
// ridged noise: sharp crests, for lava ridges and gullies
export function ridged(x, z, s = 0, oct = 4) {
    let sum = 0, amp = 0.5, norm = 0;
    for (let i = 0; i < oct; i++) {
        const n = 1 - Math.abs(vnoise(x, z, s + i * 31) * 2 - 1);
        sum += amp * n * n; norm += amp;
        x = x * 2.1 + 3.1; z = z * 2.1 + 7.7; amp *= 0.5;
    }
    return sum / norm;
}

export const WORLD = {
    radius: 300, // flyable disc
    seaFloor: -16,
    islands: 6,
};

// Build the archipelago. opts: { islands, flats }. flats: how many islands
// (after the big volcano) get a wide tidal flat on one side: a sector of the
// shelf raised to a metre or two of water, where stromatolites grow (day 2).
export function createWorld(seed, opts = {}) {
    const rng = createRng((seed * 7919 + 13) >>> 0);
    const n = opts.islands || WORLD.islands;
    const islands = [];
    // one big volcano and smaller ones, kept apart and off the start point
    for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
        const big = i === 0;
        const a = rng() * Math.PI * 2, d = big ? rng.range(80, 120) : rng.range(70, 250);
        const isl = {
            x: Math.cos(a) * d, z: Math.sin(a) * d,
            r: big ? rng.range(52, 62) : rng.range(26, 42),
            h: big ? rng.range(48, 58) : rng.range(18, 32),
            crater: rng.range(0.13, 0.2),
            seed: Math.floor(rng() * 1000),
            stretch: rng.range(0.8, 1.25), ang: rng() * Math.PI,
        };
        if (Math.hypot(isl.x, isl.z) < isl.r + 30) continue; // keep the start clear
        if (islands.some((o) => Math.hypot(o.x - isl.x, o.z - isl.z) < (o.r + isl.r) * 1.6)) continue;
        islands.push(isl);
        i++;
    }
    // tidal flats: on the side facing the open middle of the map, so the
    // flats are reachable and the shelf beyond them drops to deeper water
    if (opts.flats) {
        islands.slice(1).sort((p, q) => q.r - p.r).slice(0, opts.flats).forEach((isl) => {
            isl.flatA = Math.atan2(-isl.z, -isl.x) + rng.range(-0.6, 0.6);
            isl.flatW = rng.range(0.75, 1.0); // half-width of the sector, rad
        });
    }
    const world = { seed, islands, pools: [], radius: WORLD.radius };
    world.height = (x, z) => heightAt(world, x, z);
    return world;
}

// distance in the island's own stretched frame
function islandD(isl, x, z) {
    const dx = x - isl.x, dz = z - isl.z;
    const c = Math.cos(isl.ang), s = Math.sin(isl.ang);
    const u = (dx * c + dz * s) / isl.stretch, v = (-dx * s + dz * c) * isl.stretch;
    return Math.hypot(u, v);
}

// the base terrain without pools
export function baseHeight(world, x, z) {
    // sea floor: gentle swells and ridges
    let h = WORLD.seaFloor + 5 * fbm(x * 0.012, z * 0.012, 3) + 2.5 * ridged(x * 0.03, z * 0.03, 9, 3);
    for (const isl of world.islands) {
        const d = islandD(isl, x, z);
        // a broad shallow shelf around each island: the vent fields
        const sk = smooth((isl.r * 2.5 - d) / (isl.r * 0.7));
        if (sk > 0) {
            let level = -3.6 - 4.4 * clamp01((d - isl.r) / (isl.r * 0.9)) + 2.2 * (fbm(x * 0.05, z * 0.05, 4) - 0.5);
            if (isl.flatA != null) {
                // the flat: about 1.5 m of water, gently channelled
                const w = flatWeight(isl, x, z, d);
                if (w > 0) {
                    const flat = -1.5 + 1.1 * (fbm(x * 0.035, z * 0.035, 6) - 0.5) - 0.9 * Math.pow(ridged(x * 0.02, z * 0.02, 8, 2), 3);
                    level += (flat - level) * w;
                }
            }
            h = Math.max(h, h + (level - h) * sk);
        }
        if (d > isl.r * 1.15) continue;
        const t = clamp01(1 - d / isl.r);
        // volcano cone: concave flanks cut by radial gullies and ridges,
        // lumpy lava flows, a crater at the top
        const ang = Math.atan2(z - isl.z, x - isl.x);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const gully = ridged(ca * 3.1 + isl.seed, sa * 3.1 + t * 1.8, isl.seed, 4);
        const rough = fbm(x * 0.06, z * 0.06, isl.seed + 1, 5);
        const lumps = fbm(x * 0.025 + 3, z * 0.025, isl.seed + 2, 3);
        let cone = isl.h * Math.pow(t, 1.45) * (0.78 + 0.32 * rough + 0.25 * (lumps - 0.5));
        cone += isl.h * 0.13 * (gully - 0.45) * Math.sin(Math.PI * Math.min(1, t * 1.15));
        const cr = isl.crater;
        if (t > 1 - cr) cone -= isl.h * 0.24 * smooth((t - (1 - cr)) / cr) * (1 - 0.3 * rough);
        h = Math.max(h, cone - 4.2 + 4.2 * smooth(t * 3.2));
    }
    return h;
}

// how much of an island's tidal flat covers (x, z): 0..1
export function flatWeight(isl, x, z, d = Math.hypot(x - isl.x, z - isl.z)) {
    if (isl.flatA == null) return 0;
    const ang = Math.atan2(z - isl.z, x - isl.x);
    const off = Math.abs(Math.atan2(Math.sin(ang - isl.flatA), Math.cos(ang - isl.flatA)));
    return smooth((isl.flatW - off) / 0.35) * smooth((isl.r * 2.15 - d) / (isl.r * 0.35)) * smooth((d - isl.r * 0.7) / (isl.r * 0.25));
}

export function heightAt(world, x, z) {
    let h = baseHeight(world, x, z);
    // hot pools: shallow flat basins with a raised rim
    for (const p of world.pools) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > p.r * 1.8) continue;
        const rim = Math.exp(-((d - p.r) * (d - p.r)) / (p.r * 0.18));
        const basin = p.y - 0.4;
        if (d < p.r) h = basin + (h - basin) * smooth(d / p.r) * 0.25;
        h += rim * 0.5;
    }
    return h;
}

// Pick sites for life: shelf vents (under water) and hot pools (on islands).
// Returns [{ x, y, z, where: 'shelf' | 'pool' | 'shore', island }].
export function placeSites(world, rng, { shelf = 0, pools = 0, shore = 0, minGap = 22 } = {}) {
    const out = [];
    const far = (x, z) => out.every((s) => Math.hypot(s.x - x, s.z - z) > minGap) && Math.hypot(x, z) > 25;
    const want = [['shelf', shelf], ['pool', pools], ['shore', shore]];
    for (const [where, n] of want) {
        let got = 0;
        for (let tries = 0; got < n && tries < 3000; tries++) {
            const isl = world.islands[Math.floor(rng() * world.islands.length)];
            const a = rng() * Math.PI * 2;
            const k = where === 'shelf' ? rng.range(1.12, 1.75) : where === 'pool' ? rng.range(0.42, 0.68) : rng.range(0.78, 1.12);
            const x = isl.x + Math.cos(a) * isl.r * k, z = isl.z + Math.sin(a) * isl.r * k;
            if (Math.hypot(x, z) > WORLD.radius - 25 || !far(x, z)) continue;
            const h = baseHeight(world, x, z);
            if (where === 'shelf' && (h < -10 || h > -3.5)) continue;
            if (where === 'pool' && (h < 3 || h > 18)) continue;
            if (where === 'shore' && (h < -3.2 || h > -0.6)) continue;
            // pools need a fairly flat spot
            if (where === 'pool') {
                const sl = Math.abs(baseHeight(world, x + 3, z) - baseHeight(world, x - 3, z)) + Math.abs(baseHeight(world, x, z + 3) - baseHeight(world, x, z - 3));
                if (sl > 9) continue;
            }
            out.push({ x, z, y: h, where, island: isl });
            if (where === 'pool') world.pools.push({ x, z, r: 4.2, y: h });
            got++;
        }
    }
    // pools changed the terrain: settle each site on the final surface
    for (const s of out) s.y = s.where === 'pool' ? s.y - 0.4 : heightAt(world, s.x, s.z);
    return out;
}

export { clamp };
