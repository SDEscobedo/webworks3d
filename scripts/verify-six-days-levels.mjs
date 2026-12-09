// Checks the Six Days survival levels with their own logic
// (src/components/Games/sixDays/survival), headless, at the game's fixed
// time step. For every playable level it checks that
//   - the phase machine runs flourish -> crisisWarning -> crisis -> outcome;
//   - a run is deterministic for a seed (same outcome twice) and differs
//     between seeds;
//   - the level's scripted bot survives on every seed tried, and on most of
//     them it earns 2 stars or more; 3 stars is reached on some seed;
//   - an idle player loses on every seed;
//   - a sloppier player (reacts 0.3 s late) still survives most crises;
//   - the action matters: the bot without it grows clearly less.
// Plus the framework: star thresholds, progress storage, the level list.
//
// Usage (Node 22+): node scripts/verify-six-days-levels.mjs [seeds=20]
// Exits non-zero if any check fails.
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.removeAllListeners('warning'); // module-syntax detection notice
const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '../src/components/Games/sixDays/survival');
const load = (f) => import(pathToFileURL(`${dir}/${f}`).href);
const core = await load('core.js');
const L = await load('levels.js');
const LEVELS = L.default;
const SEEDS = Number(process.argv[2]) || 20;

let failed = 0, passed = 0;
function ok(name, cond, detail = '') {
    if (cond) passed++;
    else { failed++; console.log(`FAIL ${name}${detail ? ': ' + detail : ''}`); }
}

// ---------- framework ----------
ok('stars: lost = 0', core.starsFor(false, 1) === 0);
ok('stars: survived, no growth = 1', core.starsFor(true, 0) === 1);
ok('stars: survived, half = 2', core.starsFor(true, 0.5) === 2);
ok('stars: survived, 0.85 = 3', core.starsFor(true, 0.85) === 3);
const r1 = core.createRng(42), r2 = core.createRng(42);
ok('rng deterministic', [0, 1, 2, 3, 4].every(() => r1() === r2()));
ok('six levels, days 1..6 in order', LEVELS.length === 6 && LEVELS.every((l, i) => l.day === i + 1 && l.data && l.data.n === i + 1));
ok('days 1 and 5 playable, the rest locked', LEVELS.map((l) => l.playable ? l.day : 0).join() === '1,0,0,0,5,0');
ok('next playable after day 1 is day 5', L.nextPlayable('day1')?.id === 'day5');
const mem = { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = v; } };
L.recordOutcome('day1', { stars: 2, score: 900 }, mem);
const rec = L.recordOutcome('day1', { stars: 1, score: 700 }, mem);
ok('progress keeps best stars and score', rec.progress.day1.stars === 2 && rec.progress.day1.best === 900 && rec.progress.day1.plays === 2 && !rec.newBest);

// a player that sees the world 0.3 s late
function lagged(bot, lag = 0.3) {
    const q = [];
    return (sim) => { q.push(bot(sim)); return q.length > Math.round(lag / core.FIXED_DT) ? q.shift() : core.IDLE(); };
}

for (const lv of LEVELS.filter((l) => l.playable)) {
    const tag = lv.id;
    // phases and a sane length
    const a = core.simulate(lv, 1, lv.bot);
    ok(`${tag}: phases in order`, a.phases.join('>') === 'flourish>crisisWarning>crisis>outcome', a.phases.join('>'));
    ok(`${tag}: 3-5 minutes`, a.outcome && a.outcome.time >= 170 && a.outcome.time <= 300, a.outcome && a.outcome.time.toFixed(0));
    // determinism: the whole end state, not only the outcome
    const fp = (r) => JSON.stringify([r.outcome, r.sim.survival, r.sim.colony || r.sim.player]);
    const b = core.simulate(lv, 1, lv.bot);
    ok(`${tag}: deterministic`, fp(a) === fp(b));
    const c = core.simulate(lv, 2, lv.bot);
    ok(`${tag}: seeds differ`, fp(a) !== fp(c));

    let won = 0, two = 0, three = 0, idleLost = 0, lagWon = 0;
    const growths = [], noActGrowths = [];
    const noAction = (sim) => ({ ...lv.bot(sim), action: sim.phase === 'flourish' ? false : lv.bot(sim).action });
    for (let s = 1; s <= SEEDS; s++) {
        const o = core.simulate(lv, s, lv.bot).outcome;
        if (o.survived) won++;
        if (o.stars >= 2) two++;
        if (o.stars === 3) three++;
        growths.push(o.growth);
        const idle = core.simulate(lv, s, core.IDLE).outcome;
        if (!idle.survived && idle.stars === 0) idleLost++;
        if (core.simulate(lv, s, lagged(lv.bot)).outcome.survived) lagWon++;
        noActGrowths.push(core.simulate(lv, s, noAction).outcome.growth);
    }
    const g = growths.sort((x, y) => x - y);
    const na = noActGrowths.sort((x, y) => x - y);
    console.log(`${tag}: bot won ${won}/${SEEDS}, 2+ stars ${two}, 3 stars ${three}, growth min ${g[0].toFixed(2)} median ${g[g.length >> 1].toFixed(2)}; idle lost ${idleLost}/${SEEDS}; late player won ${lagWon}/${SEEDS}; without the action growth median ${na[na.length >> 1].toFixed(2)}`);
    ok(`${tag}: bot survives every seed`, won === SEEDS, `${won}/${SEEDS}`);
    ok(`${tag}: bot earns 2+ stars on most seeds`, two >= SEEDS * 0.7, `${two}/${SEEDS}`);
    ok(`${tag}: 3 stars reachable`, three >= 1);
    ok(`${tag}: idle player loses`, idleLost === SEEDS, `${idleLost}/${SEEDS}`);
    ok(`${tag}: the action matters`, na[na.length >> 1] < 0.7 * g[g.length >> 1], `${na[na.length >> 1].toFixed(2)} vs ${g[g.length >> 1].toFixed(2)}`);
    ok(`${tag}: late player survives most runs`, lagWon >= SEEDS * 0.7, `${lagWon}/${SEEDS}`);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
