// Day 1, "Light on the waters" (pure logic, no three.js).
// You are a microbial colony at the surface of a dark, hazy ocean.
// Flourish: drift into the light patches that break through the haze; light
// feeds and grows the colony, darkness drains it, sinking currents pull it
// under. Action = divide (spend energy for more cells).
// Crisis, "the clearing" (the preprint's hypothesis): the haze thins, the
// light turns harsh and UV bursts sweep the surface. Action = dive (hold) or
// rise (release): stay in the safe band between the burning surface and the
// starving depths while the band shifts.
import { createLevelBase, createRng, clamp, clamp01, smooth, dist2 } from './core.js';

export const DAY1 = {
    radius: 28, // the playable disc
    speed: 4.6,
    accel: 5,
    cells0: 6,
    cellsMax: 120,
    // energy (the survival meter) per second
    lightGain: 0.068,
    darkDrain: 0.034,
    passiveGrowth: 0.55, // cells per second at full light
    divideCost: 0.12,
    divideCells: 1.6, // at full light
    divideCooldown: 0.55,
    patches: 4,
    currents: 2,
    // crisis
    diveRate: 0.42,
    riseRate: 0.3,
    burnRate: 0.55, // per second, per 0.1 above the band (capped)
    starveRate: 0.16,
    bandHeal: 0.03,
};

const CAPTIONS = {
    flourish: 'Drift into the light to grow. Darkness drains you; keep out of the sinking currents.',
    crisisWarning: 'The haze is thinning (the preprint\'s hypothesis: the great clearing). Soon the light will burn.',
    crisis: 'Hold the action to dive, release to rise. Stay in the safe band between burning light and starving dark.',
    survived: 'The colony adapted to the open light.',
    lost: 'The colony did not make it.',
};

export function createDay1Sim(seed = 1) {
    const C = DAY1;
    const rng = createRng(seed);
    const sim = createLevelBase({ flourish: 120, crisisWarning: 8, crisis: 75 }, CAPTIONS);
    const col = { x: 0, z: 0, vx: 0, vz: 0, cells: C.cells0, depth: 0, light: 0, inCurrent: 0, divideCd: 0 };
    sim.colony = col;
    sim.haze = 1; // 1 thick haze, 0 clear sky
    sim.uv = 0; // burst intensity 0..1
    sim.uvWarn = 0; // 0..1 while a burst is about to hit
    sim.band = { lo: 0.25, hi: 0.55 };
    sim.gauge = null;
    let prevAction = false;
    let nextBurst = 6;
    let burstT = -1; // seconds into the current burst cycle, -1 = none

    // light patches breaking through the haze
    function spawnPatch(p, nearX, nearZ, first) {
        let x, z;
        if (first) { x = nearX; z = nearZ; } else {
            for (let k = 0; k < 20; k++) {
                const a = rng() * Math.PI * 2, d = rng.range(8, 18);
                x = nearX + Math.cos(a) * d; z = nearZ + Math.sin(a) * d;
                if (x * x + z * z < (C.radius - 4) ** 2) break;
            }
        }
        const a = rng() * Math.PI * 2, v = rng.range(0.3, 0.8);
        Object.assign(p, {
            x, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v,
            r: rng.range(3.6, 6), strength: rng.range(0.75, 1),
            age: 0, life: first ? 11 : rng.range(11, 19),
        });
        return p;
    }
    sim.patches = [];
    for (let i = 0; i < C.patches; i++) {
        const p = spawnPatch({}, 0, 0, i === 0);
        if (i > 0) p.age = rng.range(0, p.life * 0.6); // staggered
        sim.patches.push(p);
    }
    const fade = (p) => Math.min(1, p.age / 2, (p.life - p.age) / 2.5);

    function spawnCurrent(c) {
        let x, z;
        for (let k = 0; k < 20; k++) {
            x = rng.range(-C.radius + 5, C.radius - 5); z = rng.range(-C.radius + 5, C.radius - 5);
            if (dist2(x, z, col.x, col.z) > 144) break; // never on top of you
        }
        const a = rng() * Math.PI * 2;
        return Object.assign(c, { x, z, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.5, r: rng.range(3.2, 4.4), age: 0, life: rng.range(16, 26) });
    }
    sim.currents = [];
    for (let i = 0; i < C.currents; i++) sim.currents.push(spawnCurrent({}));
    const currentFade = (c) => Math.min(1, c.age / 2.5, (c.life - c.age) / 2);

    // light reaching a point (0..1) under today's haze
    sim.lightAt = (x, z) => {
        if (sim.phase !== 'flourish') return 1;
        let L = 0;
        for (const p of sim.patches) {
            const d = Math.sqrt(dist2(x, z, p.x, p.z));
            L = Math.max(L, p.strength * fade(p) * smooth((p.r - d) / (p.r * 0.45)));
        }
        return L;
    };

    function moveColony(input, dt, speedK) {
        let mx = input.mx || 0, mz = -(input.my || 0);
        const m = Math.hypot(mx, mz);
        if (m > 1) { mx /= m; mz /= m; }
        const k = 1 - Math.exp(-C.accel * dt);
        col.vx += (mx * C.speed * speedK - col.vx) * k;
        col.vz += (mz * C.speed * speedK - col.vz) * k;
        col.x += col.vx * dt;
        col.z += col.vz * dt;
        const r = Math.hypot(col.x, col.z), R = C.radius;
        if (r > R) { col.x *= R / r; col.z *= R / r; col.vx *= 0.5; col.vz *= 0.5; }
    }

    function flourish(input, dt) {
        for (const p of sim.patches) {
            p.age += dt; p.x += p.vx * dt; p.z += p.vz * dt;
            if (p.age >= p.life) spawnPatch(p, col.x, col.z, false);
        }
        col.inCurrent = 0;
        for (const c of sim.currents) {
            c.age += dt; c.x += c.vx * dt; c.z += c.vz * dt;
            if (c.age >= c.life || Math.abs(c.x) > C.radius || Math.abs(c.z) > C.radius) { spawnCurrent(c); continue; }
            const d = Math.sqrt(dist2(col.x, col.z, c.x, c.z));
            if (d < c.r) {
                const f = currentFade(c) * (1 - d / c.r * 0.5);
                col.inCurrent = Math.max(col.inCurrent, f);
                // pulled toward the eye and down: cells sink away
                const pull = Math.min(1.7 * f * dt / Math.max(d, 0.3), 0.5);
                col.x += (c.x - col.x) * pull; col.z += (c.z - col.z) * pull;
            }
        }
        moveColony(input, dt, 1 - col.inCurrent * 0.45);
        const L = sim.lightAt(col.x, col.z);
        col.light = L;
        if (L > 0.05) sim.heal(C.lightGain * L * dt);
        else sim.hurt(C.darkDrain * dt);
        if (col.inCurrent > 0) {
            sim.hurt(0.07 * col.inCurrent * dt);
            col.cells = Math.max(C.cells0 * 0.5, col.cells - 2.2 * col.inCurrent * dt);
            if (Math.floor(sim.t * 2) !== Math.floor((sim.t - dt) * 2)) sim.emit('sink');
        }
        col.cells = Math.min(C.cellsMax, col.cells + C.passiveGrowth * L * dt);
        // action: divide (on press)
        col.divideCd -= dt;
        if (input.action && !prevAction && col.divideCd <= 0) {
            if (sim.survival > C.divideCost + 0.05 && L > 0.2) {
                sim.hurt(C.divideCost);
                col.cells = Math.min(C.cellsMax, col.cells + C.divideCells * L + 0.3);
                col.divideCd = C.divideCooldown;
                sim.emit('divide', { x: col.x, z: col.z });
            } else sim.emit('denied');
        }
        sim.growth = clamp01((col.cells - C.cells0) / (C.cellsMax - C.cells0));
    }

    function bandAt(t, k) {
        // k: 0..1 through the crisis; the band wanders and narrows
        const c = 0.42 + 0.17 * Math.sin(t * 0.43) + 0.08 * Math.sin(t * 1.07 + 1.3) + 0.08 * k;
        const w = 0.15 - 0.045 * k;
        return [c - w, c + w];
    }

    function depthControl(input, dt) {
        col.depth = clamp01(col.depth + (input.action ? C.diveRate : -C.riseRate) * dt);
    }

    function crisis(input, dt, warning) {
        const k = warning ? 0 : sim.phaseT / sim.durations.crisis;
        sim.haze = warning ? 1 - 0.35 * (sim.phaseT / sim.durations.crisisWarning) : 0.65 - 0.4 * smooth(k * 3);
        moveColony(input, dt, 0.5);
        depthControl(input, dt);
        col.light = 1;
        // UV bursts: warned 1.3 s ahead, they push the band deeper
        sim.uv = 0; sim.uvWarn = 0;
        let push = 0;
        if (!warning) {
            if (burstT < 0 && sim.phaseT >= nextBurst) { burstT = 0; sim.emit('uvWarn'); }
            if (burstT >= 0) {
                burstT += dt;
                if (burstT < 1.3) { sim.uvWarn = burstT / 1.3; push = 0.1 * smooth(burstT / 1.3); }
                else if (burstT < 3) {
                    if (burstT - dt < 1.3) sim.emit('uv');
                    sim.uv = 1 - (burstT - 1.3) / 1.7 * 0.6; push = 0.13;
                } else { burstT = -1; nextBurst = sim.phaseT + rng.range(5, 8.5); }
            }
        }
        const [lo0, hi0] = bandAt(sim.t, k);
        sim.band.lo = clamp(lo0 + push, 0.02, 0.9);
        sim.band.hi = clamp(hi0 + push * 0.6, sim.band.lo + 0.12, 0.98);
        sim.gauge = { label: 'Depth', value: col.depth, lo: sim.band.lo, hi: sim.band.hi, down: true };
        if (warning) return;
        const d = col.depth, { lo, hi } = sim.band;
        if (d < lo) {
            sim.hurt(Math.min(1, (lo - d) / 0.1) * (C.burnRate + 0.5 * sim.uv) * dt);
            if (Math.floor(sim.t * 3) !== Math.floor((sim.t - dt) * 3)) sim.emit('burn');
        } else if (d > hi) {
            sim.hurt(Math.min(1, (d - hi) / 0.1) * C.starveRate * dt);
        } else sim.heal(C.bandHeal * dt);
    }

    sim.step = (input, dt) => {
        if (!sim.tick(dt)) { prevAction = !!input.action; return; }
        if (sim.phase === 'flourish') flourish(input, dt);
        else crisis(input, dt, sim.phase === 'crisisWarning');
        prevAction = !!input.action;
    };
    return sim;
}

// A simple scripted player: chase the best nearby light, avoid currents,
// divide when well fed; in the crisis, steer the depth to the band's middle.
export function day1Bot(sim) {
    const col = sim.colony;
    if (sim.phase !== 'flourish') {
        const mid = (sim.band.lo + sim.band.hi) / 2;
        return { mx: 0, my: 0, action: col.depth < mid };
    }
    let best = null, bestV = -1;
    for (const p of sim.patches) {
        const f = Math.min(1, p.age / 2, (p.life - p.age) / 2.5);
        if (p.life - p.age < 3) continue;
        const d = Math.hypot(p.x - col.x, p.z - col.z);
        const v = p.strength * Math.max(f, 0.3) / (d + 6);
        if (v > bestV) { bestV = v; best = p; }
    }
    let mx = 0, mz = 0;
    if (best) {
        const dx = best.x - col.x, dz = best.z - col.z, d = Math.hypot(dx, dz);
        const k = d > best.r * 0.3 ? 1 : d / (best.r * 0.3);
        if (d > 0.01) { mx = dx / d * k; mz = dz / d * k; }
    }
    for (const c of sim.currents) {
        const dx = col.x - c.x, dz = col.z - c.z, d = Math.hypot(dx, dz);
        if (d < c.r + 0.5 && d > 0.01) { mx = dx / d; mz = dz / d; break; } // caught: swim straight out
        if (d < c.r + 3 && d > 0.01) { const w = 2 * (c.r + 3 - d) / (c.r + 3); mx += dx / d * w; mz += dz / d * w; }
    }
    const action = sim.survival > 0.6 && col.light > 0.5 && (sim.t * 60 | 0) % 40 === 0;
    return { mx, my: -mz, action };
}
