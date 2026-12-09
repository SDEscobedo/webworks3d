// Checks that every Orbit Slinger level can be won, with the game's own
// physics code (src/components/Games/orbitSlinger/physics.js).
//
// Usage (Node 22+): node scripts/verify-orbit-levels.mjs [level-id]
//
// For each level it sweeps launch angle (0.5 deg steps) and power (1% steps)
// with no burn, and on fuel levels also tries burn plans (start at t0, burn
// for d seconds). It prints how many shots win, the widest winning angle
// window (how forgiving the level is) and one sample solution, and exits
// non-zero if any level has no solution. Level 1 must also be winnable by
// aiming straight at the target.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '../src/components/Games/orbitSlinger');
// package.json has no "type": "module", so load the ES modules as data URLs.
const load = async (f) => import('data:text/javascript;base64,' + Buffer.from(readFileSync(`${dir}/${f}`, 'utf8')).toString('base64'));
const physics = await load('physics.js');
const levels = (await load('levels.js')).default;
const { compileLevel, simulate, MIN_POWER } = physics;

const only = process.argv[2];
const ANGLE_STEP = 0.5;
const POWER_STEP = 1;
let failed = false;

function sweep(sys, plan) {
    const wins = [];
    for (let a = 0; a < 360; a += ANGLE_STEP) {
        for (let p = MIN_POWER; p <= sys.maxPower; p += POWER_STEP) {
            const f = simulate(sys, a, p, plan);
            if (f.status === 'won') wins.push({ a, p, t: f.t, fuel: f.fuelUsed });
        }
    }
    return wins;
}

// widest run of consecutive winning angles at a single power
function widest(wins) {
    const byP = new Map();
    for (const w of wins) {
        if (!byP.has(w.p)) byP.set(w.p, []);
        byP.get(w.p).push(w.a);
    }
    let best = { width: 0 };
    for (const [p, as] of byP) {
        as.sort((x, y) => x - y);
        let start = as[0], prev = as[0];
        for (let i = 1; i <= as.length; i++) {
            if (i < as.length && Math.abs(as[i] - prev - ANGLE_STEP) < 1e-9) { prev = as[i]; continue; }
            const width = prev - start + ANGLE_STEP;
            if (width > best.width) best = { width, p, a: (start + prev) / 2 };
            if (i < as.length) start = prev = as[i];
        }
    }
    return best;
}

for (const [n, level] of levels.entries()) {
    if (only && level.id !== only) continue;
    const sys = compileLevel(level);
    const t0 = Date.now();
    const coast = sweep(sys, null);
    let line = `L${n + 1} ${level.id.padEnd(14)} coast: ${String(coast.length).padStart(5)} winning shots`;
    if (coast.length) {
        const w = widest(coast);
        line += `, widest window ${w.width} deg at ${w.p}% (aim ${w.a} deg)`;
    }
    let burnWins = [];
    if (sys.fuel > 0) {
        for (const start of [0, 0.5, 1, 1.5, 2, 3, 4]) {
            for (const d of [0.5, 1, sys.fuel]) {
                const plan = (t) => t >= start && t < start + d;
                for (const w of sweep(sys, plan)) burnWins.push({ ...w, start, d });
            }
        }
        line += ` | with burn: ${burnWins.length}`;
        if (burnWins.length) {
            const s = burnWins.reduce((m, w) => (w.fuel < m.fuel ? w : m));
            line += ` (least fuel ${s.fuel.toFixed(2)} s: ${s.a} deg, ${s.p}%, burn ${s.start}s+${s.d}s)`;
        }
    }
    if (n === 0) {
        const tx = level.target.x - level.bodies.find((b) => b.id === level.home).x;
        const ty = level.target.y - level.bodies.find((b) => b.id === level.home).y;
        const direct = Math.round((Math.atan2(ty, tx) * 180) / Math.PI / ANGLE_STEP) * ANGLE_STEP;
        const ok = [40, 60, 80].some((p) => simulate(sys, direct, p).status === 'won');
        line += ` | straight shot at ${direct} deg: ${ok ? 'wins' : 'FAILS'}`;
        if (!ok) failed = true;
    }
    if (!coast.length && !burnWins.length) { line += '  <-- NO SOLUTION'; failed = true; }
    if (coast.length) {
        const s = coast[Math.floor(coast.length / 2)];
        line += ` | e.g. ${s.a} deg ${s.p}% (${s.t.toFixed(1)} s)`;
    }
    console.log(line + ` [${((Date.now() - t0) / 1000).toFixed(1)} s]`);
}
process.exit(failed ? 1 : 0);
