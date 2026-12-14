// Six Days, day 2: storm cells over the Paleoproterozoic sea (pure logic,
// no three.js). A warm, CO2- and methane-rich climate with a short day
// (about 17 h at 2.46 Ga) makes small, frequent thunderstorms; storm beds
// (tempestites) are common in rocks of this age. Each cell is a disc that
// drifts with the wind and lives through three stages:
//   build    the tower grows; no hazards
//   mature   lightning, downbursts, turbulence, rain shadow
//   decay    rain only, rare strikes
// Cells push their strikes into sim.strikes, which the mission base resolves
// (warning, sound events, damage). Units are the level's metres.
import { clamp01 } from '../core.js';
import { HAZ } from './mission.js';

export const STORM = {
    r: [28, 42],
    top: [95, 115],
    base: 42, // the cloud base, where the bolts start
    drift: [3, 5], // m/s along the prevailing wind
    build: 18, mature: [35, 50], decay: 15,
    strikeEvery: [1.5, 3], // in a mature cell
    decayStrikeEvery: [6, 10],
    bursts: [1, 2], // downbursts in a cell's life
    burstWarn: 1.5, burstTime: 5, burstR: 12, burstDown: 8, burstOut: 10,
    turbAmp: 2.5, turbEvery: 0.3,
    shadowLight: 0.4, // photo light under a mature cell
    first: 40, // seconds before the first cell
    spawnEvery: [35, 50],
    spawnDist: [120, 220],
    max: 4,
    freezeDecay: 30, // after the freeze starts, mature cells end within this
};

// state: { cells, cd, wind: { x, z } (unit), nextId }
export function createStorms(rng, windAngle) {
    return { cells: [], cd: STORM.first, wind: { x: Math.cos(windAngle), z: Math.sin(windAngle) }, nextId: 1, rng };
}

export function stageOf(cell) {
    if (cell.t < STORM.build) return 'build';
    if (cell.t < cell.matureEnd) return 'mature';
    return 'decay';
}
// how strong a cell is now, 0..1 (rises in build, holds, fades in decay)
export function cellStrength(cell) {
    if (cell.t < STORM.build) return clamp01(cell.t / STORM.build);
    if (cell.t < cell.matureEnd) return 1;
    return clamp01(1 - (cell.t - cell.matureEnd) / STORM.decay);
}

export function spawnCell(st, sim, at) {
    const rng = st.rng, c = sim.craft, W = sim.world.radius;
    let x, z;
    for (let tries = 0; tries < 20; tries++) {
        if (at) { x = at.x; z = at.z; break; }
        // upwind of the craft, so it drifts toward the action
        const a = Math.atan2(-st.wind.z, -st.wind.x) + rng.range(-1, 1);
        const d = rng.range(...STORM.spawnDist);
        x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d;
        const rr = Math.hypot(x, z);
        if (rr > W - 30) { x *= (W - 30) / rr; z *= (W - 30) / rr; }
        if (Math.hypot(x - c.x, z - c.z) > 90 && st.cells.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + 50)) break;
        x = null;
    }
    if (x == null) return null;
    const speed = rng.range(...STORM.drift);
    const nb = Math.round(rng.range(STORM.bursts[0], STORM.bursts[1] + 0.999) - 0.5);
    const mature = rng.range(...STORM.mature);
    const cell = {
        id: st.nextId++, x, z, r: rng.range(...STORM.r), top: rng.range(...STORM.top),
        speed, heading: Math.atan2(st.wind.z, st.wind.x) + rng.range(-0.2, 0.2), curve: rng.range(-0.26, 0.26),
        t: 0, matureEnd: STORM.build + mature, life: STORM.build + mature + STORM.decay,
        strikeCd: rng.range(...STORM.strikeEvery), burstAt: [], burst: null, seed: Math.floor(rng() * 1e6),
    };
    for (let i = 0; i < nb; i++) cell.burstAt.push(STORM.build + rng.range(4, mature - 8));
    cell.burstAt.sort((p, q) => p - q);
    st.cells.push(cell);
    sim.emit('stormBorn', { id: cell.id, x, z });
    return cell;
}

// the rain shadow at (x, z): 0 (clear) .. 1 (under a mature core)
export function shadowAt(st, x, z) {
    let k = 0;
    for (const q of st.cells) {
        const d = Math.hypot(x - q.x, z - q.z) / q.r;
        if (d < 1.1) k = Math.max(k, cellStrength(q) * clamp01((1.1 - d) / 0.35));
    }
    return k;
}
// the cell whose disc holds (x, z), or null
export const cellAt = (st, x, z) => st.cells.find((q) => Math.hypot(x - q.x, z - q.z) < q.r) || null;

// opts: { spawn: bool (new cells allowed), want: cells to keep alive,
//         freeze: bool (mature cells wind down) }
export function stepStorms(sim, st, dt, opts = {}) {
    const rng = st.rng, c = sim.craft;
    // spawning
    st.cd -= dt;
    if (opts.spawn !== false && st.cd <= 0) {
        if (st.cells.length < Math.min(STORM.max, opts.want ?? 2)) spawnCell(st, sim);
        st.cd = rng.range(...STORM.spawnEvery) * (st.cells.length < (opts.want ?? 2) - 1 ? 0.4 : 1);
    }
    for (const q of st.cells) {
        q.t += dt;
        if (opts.freeze && q.t < q.matureEnd && !q.frozen) { q.frozen = true; q.matureEnd = Math.min(q.matureEnd, Math.max(q.t, STORM.build) + rng.range(5, STORM.freezeDecay)); q.life = q.matureEnd + STORM.decay; }
        // drift along the wind with a slow curve; turn back at the edge
        q.heading += q.curve / q.life * dt;
        if (Math.hypot(q.x, q.z) > sim.world.radius - 10) q.heading = Math.atan2(-q.z, -q.x);
        q.x += Math.cos(q.heading) * q.speed * dt;
        q.z += Math.sin(q.heading) * q.speed * dt;
        q.stage = stageOf(q);
        const dc = Math.hypot(c.x - q.x, c.z - q.z);
        // lightning: near the craft's lead point when it is in or by the cell
        q.strikeCd -= dt;
        if (q.stage !== 'build' && q.strikeCd <= 0) {
            q.strikeCd = rng.range(...(q.stage === 'mature' ? STORM.strikeEvery : STORM.decayStrikeEvery));
            let x, z;
            const lead = HAZ.lightningWarn * c.speed;
            const lx = c.x + Math.sin(c.yaw) * lead, lz = c.z - Math.cos(c.yaw) * lead;
            if (dc < q.r + 6 && c.y < q.top && !sim.dead) {
                const a = rng() * Math.PI * 2, d = rng() < 0.45 ? rng.range(0, 8) : rng.range(8, 24);
                x = lx + Math.cos(a) * d; z = lz + Math.sin(a) * d;
            } else {
                const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * q.r * 0.8;
                x = q.x + Math.cos(a) * d; z = q.z + Math.sin(a) * d;
            }
            // strikes stay under their cloud
            const dd = Math.hypot(x - q.x, z - q.z);
            if (dd > q.r) { x = q.x + (x - q.x) * q.r / dd; z = q.z + (z - q.z) * q.r / dd; }
            sim.strikes.push({ id: sim.nextId++, x, z, y: Math.max(0, sim.world.height(x, z)), t: 0, warn: HAZ.lightningWarn, top: q.top, base: STORM.base, cell: q.id });
            sim.emit('lightningWarn', { x, z, near: Math.hypot(x - c.x, z - c.z) < 20, cell: q.id, from: STORM.base });
        }
        // downbursts: a warning, then a column that shoves down and out
        if (!q.burst && q.burstAt.length && q.t >= q.burstAt[0] && q.stage === 'mature') {
            q.burstAt.shift();
            let x = q.x, z = q.z;
            if (dc < q.r + 10) {
                const lead = STORM.burstWarn * c.speed * 0.8;
                x = c.x + Math.sin(c.yaw) * lead + rng.range(-5, 5); z = c.z - Math.cos(c.yaw) * lead + rng.range(-5, 5);
            } else {
                const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * q.r * 0.6;
                x += Math.cos(a) * d; z += Math.sin(a) * d;
            }
            q.burst = { x, z, t: 0, on: false };
            sim.emit('burstWarn', { x, z, cell: q.id, near: Math.hypot(x - c.x, z - c.z) < STORM.burstR + 20 });
        }
        if (q.burst) {
            const b = q.burst;
            b.t += dt;
            // the column moves with its cell
            b.x += Math.cos(q.heading) * q.speed * dt; b.z += Math.sin(q.heading) * q.speed * dt;
            if (b.t > STORM.burstWarn) {
                if (!b.on) { b.on = true; sim.emit('burst', { x: b.x, z: b.z, cell: q.id }); }
                const hd = Math.hypot(c.x - b.x, c.z - b.z);
                const R = STORM.burstR * (1 + 0.6 * clamp01(1 - c.y / 30)); // it spreads near the surface
                if (hd < R && c.y < q.top && !sim.dead) {
                    const k = 1 - hd / R, kk = 1 - Math.exp(-3 * dt);
                    c.py += (-STORM.burstDown * k - c.py) * kk;
                    const out = STORM.burstOut * k * clamp01(1 - c.y / 40);
                    const nx = (c.x - b.x) / (hd || 1), nz = (c.z - b.z) / (hd || 1);
                    c.px += (nx * out - c.px) * kk * 0.6; c.pz += (nz * out - c.pz) * kk * 0.6;
                    sim.inBurst = true;
                }
            }
            if (b.t > STORM.burstWarn + STORM.burstTime) q.burst = null;
        }
    }
    st.cells = st.cells.filter((q) => q.t < q.life);
    // turbulence inside a mature cell, under its top
    const inside = cellAt(st, c.x, c.z);
    sim.inStorm = inside && c.y < inside.top + 8 ? inside : null;
    if (sim.inStorm && !sim.dead && sim.inStorm.stage !== 'build') {
        st.turbT = (st.turbT || 0) - dt;
        if (st.turbT <= 0) {
            st.turbT = STORM.turbEvery;
            const a = STORM.turbAmp * cellStrength(sim.inStorm) * (sim.inStorm.stage === 'mature' ? 1 : 0.4);
            c.px += rng.range(-1, 1) * a; c.pz += rng.range(-1, 1) * a; c.py += rng.range(-1, 1) * a * 0.7;
        }
    }
}
