// Checks the Swarm Harvest levels with the game's own simulation
// (src/components/Games/swarmHarvest/swarm.js), headless.
//
// Usage (Node 22+): node scripts/verify-swarm-levels.mjs [level-id] [--search N]
//
// Every run uses the same scripted player (swarm.js autoPlay): a wave every
// 2 s until the hangar is empty, recall at 10% fuel, depart once docked.
// For each level it checks that
//   - the run is deterministic (same rules, same ore, twice);
//   - at least one reasonable rule setting earns 1 star or more;
//   - a poor setting scores clearly lower (at most 75% of the best
//     reasonable one): the rules matter;
//   - the default sliders do not earn 3 stars.
// With --search N it also tries N random settings and reports the best,
// to show whether 3 stars is reachable. Exits non-zero on any failure.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '../src/components/Games/swarmHarvest');
// package.json has no "type": "module", so load the ES modules as data URLs.
const load = async (f) => import('data:text/javascript;base64,' + Buffer.from(readFileSync(`${dir}/${f}`, 'utf8')).toString('base64'));
const { autoPlay, starsFor, DEFAULT_RULES } = await load('swarm.js');
const LEVELS = (await load('levels.js')).default;

const args = process.argv.slice(2);
const si = args.indexOf('--search');
const SEARCH = si >= 0 ? Number(args[si + 1]) || 0 : 0;
const only = args.find((a, i) => !a.startsWith('--') && (si < 0 || i !== si + 1));

const REASONABLE = {
    balanced: { spread: 0.3, cohesion: 0.7, alignment: 0.3, returnAt: 0.9, scouts: 0.4 },
    lean: { spread: 0.25, cohesion: 0.4, alignment: 0.2, returnAt: 0.85, scouts: 0.3 },
    explorer: { spread: 0.3, cohesion: 0.6, alignment: 0.3, returnAt: 0.9, scouts: 0.6 },
};
// scattered, impatient, scout-heavy: drones push each other off the ore,
// carry home half loads and few of them carry a full hold
const POOR = { spread: 0.95, cohesion: 0.1, alignment: 0.1, returnAt: 0.35, scouts: 0.9 };

let failed = false;
const fmt = (sim, level) => `${Math.round(sim.delivered).toString().padStart(5)} ${'*'.repeat(starsFor(level, sim.delivered)).padEnd(3, '.')}`;

console.log('level         total  stars(1/2/3)       default    balanced   lean       explorer   poor       lost  time');
for (const [n, level] of LEVELS.entries()) {
    if (only && level.id !== only) continue;
    const t0 = Date.now();
    const problems = [];
    const def = autoPlay(level, DEFAULT_RULES);
    const again = autoPlay(level, DEFAULT_RULES);
    if (again.delivered !== def.delivered || again.step !== def.step) problems.push('not deterministic');
    if (starsFor(level, def.delivered) >= 3) problems.push('default sliders earn 3 stars');

    const runs = Object.fromEntries(Object.entries(REASONABLE).map(([k, r]) => [k, autoPlay(level, r)]));
    const best = Math.max(...Object.values(runs).map((s) => s.delivered));
    if (starsFor(level, best) < 1) problems.push('no reasonable setting earns a star');
    const poor = autoPlay(level, POOR);
    if (poor.delivered > best * 0.75) problems.push(`poor setting too close (${Math.round((poor.delivered / best) * 100)}% of best)`);

    let line = `L${n + 1} ${level.id.padEnd(9)} ${Math.round(def.oreTotal).toString().padStart(5)}  ${level.stars.join('/').padEnd(16)}  ${fmt(def, level)}`;
    for (const k of Object.keys(REASONABLE)) line += `  ${fmt(runs[k], level)}`;
    line += `  ${fmt(poor, level)}  ${String(runs.balanced.lost).padStart(4)}  ${def.t.toFixed(0)}s`;

    if (SEARCH > 0) {
        let seed = 12345 + n;
        const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        const q = (v) => Math.round(v * 20) / 20;
        let top = { ore: best, r: null };
        for (let k = 0; k < SEARCH; k++) {
            const r = { spread: q(rnd()), cohesion: q(rnd()), alignment: q(rnd()), returnAt: q(0.3 + rnd() * 0.7), scouts: q(rnd()) };
            const s = autoPlay(level, r);
            if (s.delivered > top.ore) top = { ore: s.delivered, r };
        }
        line += `  | best of ${SEARCH} random: ${Math.round(top.ore)} (${starsFor(level, top.ore)} stars)`;
        if (top.r) line += ` ${JSON.stringify(top.r)}`;
    }
    line += ` [${((Date.now() - t0) / 1000).toFixed(1)} s]`;
    if (problems.length) { line += `  <-- ${problems.join('; ')}`; failed = true; }
    console.log(line);
}
process.exit(failed ? 1 : 0);
