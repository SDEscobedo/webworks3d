// Checks the Six Days levels with their own logic
// (src/components/Games/sixDays/survival), headless, at the game's fixed
// time step. Day 1 (one level: "Dark Waters", the Great Clearing, "The
// Clearing") is a craft mission: see the flight checks below. For every creature level it checks that
//   - the phase machine runs flourish -> crisisWarning -> crisis -> outcome;
//   - a run is deterministic for a seed (same outcome twice) and differs
//     between seeds;
//   - the level's scripted bot survives on every seed tried, and on most of
//     them it earns 2 stars or more; 3 stars is reached on some seed;
//   - an idle player loses on every seed;
//   - a sloppier player (reacts 0.3 s late) still survives most crises;
//   - the action matters: the bot without it grows clearly less.
// Plus the framework: star thresholds, progress storage, the level list,
// the Field Journal.
// Flight level (day 1): the photo scoring function on fixed cases; mission
// and phase progression (dark -> the clearing, lived in place -> light ->
// crisis -> Sun -> portal); hull, heat and the penalty for disturbing life;
// the scripted bot finishes the day on every seed; an idle player fails;
// runs are deterministic for a seed.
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
const craft = await load('flight/craft.js');
const mission = await load('flight/mission.js');
const D1A = await load('day1a.js');
const D1 = await load('day1.js');
const D2 = await load('day2.js');
const D2B = await load('day2b.js');
const ST = await load('flight/storms.js');
const J = await load('journal.js');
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
ok('levels for days 1..6 in order, day 1 one level', LEVELS.map((l) => l.day).join() === '1,2,3,4,5,6' && LEVELS.every((l) => l.data && l.data.n === l.day));
ok('days 1 to 5 playable, the rest locked', LEVELS.filter((l) => l.playable).map((l) => l.id).join() === 'day1,day2,day3,day4,day5');
ok('next after day 1 is day 2, then day 3, then day 4', L.nextPlayable('day1')?.id === 'day2' && L.nextPlayable('day2')?.id === 'day3' && L.nextPlayable('day3')?.id === 'day4' && L.isUnlocked(L.levelById('day1'), {}));
ok('day 2 is open without day 1 (for testing)', L.isUnlocked(L.levelById('day2'), {}));
const mem = { s: {}, getItem(k) { return this.s[k] ?? null; }, setItem(k, v) { this.s[k] = v; } };
L.recordOutcome('day1', { stars: 2, score: 900 }, mem);
const rec = L.recordOutcome('day1', { stars: 1, score: 700 }, mem);
ok('progress keeps best stars and score', rec.progress.day1.stars === 2 && rec.progress.day1.best === 900 && rec.progress.day1.plays === 2 && !rec.newBest);
const old = { s: { 'webworks3d.sixDays.progress': JSON.stringify({ day1a: { stars: 3, best: 1, plays: 1 }, day1b: { stars: 2, best: 2, plays: 1 } }) }, getItem(k) { return this.s[k] ?? null; } };
ok('progress: an old 1-B result counts for day 1', L.loadProgress(old).day1?.stars === 2);
// the Field Journal keeps the best photo of each entry, skips 0-star shots
J.addToJournal([{ id: 'a', level: 'day1a', stars: 2, q: 0.6 }, { id: 'b', level: 'day1a', stars: 0, q: 0.1 }], mem);
const jr = J.addToJournal([{ id: 'a', level: 'day1a', stars: 1, q: 0.3 }, { id: 'c', level: 'day1b', stars: 3, q: 0.9 }], mem);
ok('journal keeps the best, skips blanks', jr.journal.entries.a.q === 0.6 && !jr.journal.entries.b && jr.added.join() === 'c' && J.journalFor(jr.journal, 'day1a').length === 1);

// a player that sees the world 0.3 s late
function lagged(bot, lag = 0.3) {
    const q = [];
    return (sim) => { q.push(bot(sim)); return q.length > Math.round(lag / core.FIXED_DT) ? q.shift() : core.IDLE(); };
}

for (const lv of LEVELS.filter((l) => l.playable && l.kind !== 'flight')) {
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

// ---------- day 1: craft missions ----------
// photo scoring
const P = (o) => craft.scorePhoto({ dist: 14, near: 7, far: 24, off: 0, offV: 0, elev: 0.75, focus: 1, steady: 1, light: 1, ...o });
ok('photo: ideal = 3 stars', P({}).stars === 3, P({}).q.toFixed(2));
ok('photo: out of frame = 0', P({ off: 0.6 }).stars === 0);
ok('photo: no focus = at most 1 star', P({ focus: 0.5 }).stars <= 1 && P({ focus: 0.5 }).stars >= 0);
ok('photo: far away scores less', P({ dist: 45 }).q < P({}).q * 0.4);
ok('photo: too close scores less', P({ dist: 2.5 }).q < P({}).q * 0.4);
ok('photo: off-centre scores less', P({ off: 0.4 }).q < P({ off: 0.05 }).q);
ok('photo: shaky scores less', P({ steady: 0 }).q < P({}).q * 0.5);
ok('photo: grazing angle scores less', P({ elev: 0.05 }).q < P({}).q * 0.5);
ok('photo: dark scores less than lit', P({ light: 0 }).q < P({}).q);
ok('photo: stars rise with quality', [0.1, 0.3, 0.55, 0.8].map((q) => (q >= craft.STAR_Q[2] ? 3 : q >= craft.STAR_Q[1] ? 2 : q >= craft.STAR_Q[0] ? 1 : 0)).join() === '0,1,2,3');

const run = (lv, seed, policy, maxS = 600) => {
    const sim = lv.createSim(seed);
    const phases = [sim.phase], counts = {};
    for (let i = 0; i < maxS * 60 && sim.phase !== 'outcome'; i++) {
        sim.step(policy(sim), core.FIXED_DT);
        if (phases[phases.length - 1] !== sim.phase) phases.push(sim.phase);
        for (const e of sim.drainEvents()) counts[e.type] = (counts[e.type] || 0) + 1;
    }
    return { sim, o: sim.outcome, phases, counts };
};
const IDLE_F = () => ({ mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false });
const fpF = (r) => JSON.stringify([r.o, r.sim.hull, r.sim.craft.x, r.sim.craft.z, r.sim.entries.map((e) => e.q)]);
for (const lv of LEVELS.filter((l) => l.kind === 'flight')) {
    const tag = lv.id;
    const a = run(lv, 1, lv.bot);
    ok(`${tag}: deterministic`, fpF(a) === fpF(run(lv, 1, lv.bot)));
    ok(`${tag}: seeds differ`, fpF(a) !== fpF(run(lv, 2, lv.bot)));
    let won = 0, three = 0, two = 0, idleLost = 0, disturbs = 0;
    const times = [];
    for (let s = 1; s <= SEEDS; s++) {
        const r = run(lv, s, lv.bot, 900);
        if (r.o.success) won++;
        if (r.o.stars >= 2) two++;
        if (r.o.stars === 3) three++;
        disturbs += r.o.disturbs;
        times.push(r.o.time);
        const want = lv.phases;
        if (r.phases.join('>') !== want) ok(`${tag} seed ${s}: phases`, false, r.phases.join('>'));
        const idle = run(lv, s, IDLE_F);
        if (!idle.o.success && idle.o.stars === 0) idleLost++;
    }
    times.sort((x, y) => x - y);
    console.log(`${tag}: bot finished ${won}/${SEEDS}, 2+ stars ${two}, 3 stars ${three}, time ${times[0].toFixed(0)}-${times[times.length - 1].toFixed(0)} s (median ${times[times.length >> 1].toFixed(0)}), disturbances ${disturbs}; idle failed ${idleLost}/${SEEDS}`);
    ok(`${tag}: bot finishes every seed`, won === SEEDS, `${won}/${SEEDS}`);
    ok(`${tag}: bot earns 2+ stars on most seeds`, two >= SEEDS * 0.7, `${two}/${SEEDS}`);
    ok(`${tag}: 3 stars reachable`, three >= 1);
    ok(`${tag}: idle player fails`, idleLost === SEEDS, `${idleLost}/${SEEDS}`);
    ok(`${tag}: a bot run takes 3-9 minutes (a searching player takes longer)`, times[0] >= 180 && times[times.length - 1] <= 540, `${times[0].toFixed(0)}-${times[times.length - 1].toFixed(0)}`);
}

// day 1: enough vent photos start the Great Clearing, lived in place: same
// craft, same flight, the light rises over DAY1.clearTime; then the light
// part; the Sun photo opens the portal, and reaching it ends the day
{
    const sim = D1.createDay1Sim(3);
    let clearAt = -1, pos = null, sunEntries = -1;
    const dawns = [];
    for (let i = 0; i < 900 * 60 && sim.phase !== 'outcome'; i++) {
        const before = sim.phase, c = sim.craft, p0 = [c.x, c.y, c.z];
        sim.step(D1.day1Bot(sim), core.FIXED_DT);
        if (sim.phase === 'clearing' && before === 'explore') { clearAt = sim.entries.length; pos = { p0, p1: [c.x, c.y, c.z] }; }
        if (sim.phase === 'clearing') dawns.push(sim.dawn);
        if (sim.phase === 'portal' && sunEntries < 0) sunEntries = sim.entries.filter((e) => e.id === 'sun').length;
        sim.drainEvents();
    }
    ok('day 1: the clearing starts at the required vent entries', clearAt === D1A.DAY1A.need, String(clearAt));
    ok('day 1: the clearing keeps the craft where it is (no level change)', pos && Math.hypot(pos.p1[0] - pos.p0[0], pos.p1[1] - pos.p0[1], pos.p1[2] - pos.p0[2]) < 1);
    ok('day 1: the clearing lasts tens of seconds, dawn rising smoothly 0 -> 1', Math.abs(dawns.length * core.FIXED_DT - D1.DAY1.clearTime) < 0.5 && D1.DAY1.clearTime >= 20 && dawns.every((d, i) => i === 0 || (d >= dawns[i - 1] && d - dawns[i - 1] < 0.01)), `${(dawns.length * core.FIXED_DT).toFixed(1)} s`);
    ok('day 1: the Sun photo opens the portal', sunEntries === 1);
    ok('day 1: success ends at the portal', sim.outcome.success && Math.hypot(sim.craft.x - sim.portal.x, sim.craft.y - sim.portal.y, sim.craft.z - sim.portal.z) < D1.DAY1.portalRadius + 1);
    ok('day 1: 8 kinds of vent life and 6 colonies placed', sim.allSites.filter((s) => s.set === 'vent').length === 8 && sim.colonies.length === 6 && sim.allSites.every((s) => s.title && s.hint));
}
// a day-1 sim moved on to the light part (the clearing run idle, hazards off)
function litSim(seed) {
    const sim = D1.createDay1Sim(seed);
    sim.tutorial = null;
    sim.startClearing();
    for (let i = 0; i < (D1.DAY1.clearTime + 0.5) * 60; i++) { sim.debrisCd = 1e9; sim.strikeCd = 1e9; sim.step(IDLE_F(), core.FIXED_DT); sim.drainEvents(); }
    return sim;
}
// 1-A: flying into a colony costs points; the boost wake too
{
    const sim = D1.createDay1Sim(4);
    const s = sim.sites[0], c = sim.craft;
    c.x = s.x; c.z = s.z; c.y = s.y + 1.3; c.speed = 0;
    sim.step(IDLE_F(), core.FIXED_DT);
    const ev = sim.drainEvents();
    ok('1-A: touching a colony is a disturbance', sim.disturbs === 1 && sim.penalty === mission.HAZ.disturbPenalty && ev.some((e) => e.type === 'disturb'));
    const sim2 = D1.createDay1Sim(4), s2 = sim2.sites[0], c2 = sim2.craft;
    c2.x = s2.x + s2.r + 4; c2.z = s2.z; c2.y = s2.y + 5;
    sim2.step({ ...IDLE_F(), boost: true }, core.FIXED_DT);
    ok('1-A: boost wake over a colony is a disturbance', sim2.disturbs === 1);
    // same run with and without disturbances: the score drops
    const sc = (k) => { const q = D1.createDay1Sim(5); q.penalty = k * mission.HAZ.disturbPenalty; q.disturbs = k; q.entries.push({ id: 'x', q: 0.8, stars: 3 }); return mission.missionScore(q, true); };
    ok('1-A: disturbing life lowers the score', sc(2) < sc(0));
}
// hull: an impact at the craft hurts; a hull at zero ends the level
{
    const sim = D1.createDay1Sim(6), c = sim.craft;
    sim.debris.push({ id: 99, x: c.x, y: Math.max(0, sim.world.height(c.x, c.z)), z: c.z, r: 15, t: 0, warn: 0.01 });
    c.y = sim.debris[0].y + 2; c.speed = 0;
    sim.step(IDLE_F(), core.FIXED_DT);
    ok('hull: a direct impact hurts', sim.hull < 0.75);
    // an empty hull destroys the craft; a new one rewarps in with a full hull
    sim.hurt(5, 'test');
    ok('hull: an empty hull destroys the craft (not the level, while crafts are left)', !!sim.dead && sim.crafts === mission.HAZ.crafts - 1 && sim.phase !== 'outcome');
    let respawned = false;
    for (let i = 0; i < 5 * 60; i++) { sim.step(IDLE_F(), core.FIXED_DT); if (sim.drainEvents().some((e) => e.type === 'respawn')) respawned = true; }
    ok('hull: the new craft has a full hull and a moment of grace', respawned && !sim.dead && sim.hull === 1);
    for (let k = 0; k < 2; k++) { sim.dead = null; sim.hurt(5, 'test'); }
    for (let i = 0; i < 4 * 60 && sim.phase !== 'outcome'; i++) sim.step(IDLE_F(), core.FIXED_DT);
    ok('hull: losing the last craft fails the level (after the wreck is shown)', sim.phase === 'outcome' && !sim.outcome.success && sim.outcome.stars === 0 && sim.crafts === 0);
}
// 1-B: heat rises in sun, falls in shade and water; overheating hurts
{
    const sim = litSim(2), c = sim.craft;
    ok('1-B: the light part follows the clearing, with the heat meter', sim.phase === 'light' && sim.dawn === 1 && sim.heat != null);
    sim.heat = 0;
    sim.clouds.forEach((k) => { k.x = 5000; k.r0 = 1; });
    c.y = 20;
    for (let i = 0; i < 600; i++) { c.y = 20; sim.step(IDLE_F(), core.FIXED_DT); }
    const hot = sim.heat;
    ok('1-B: heat rises in direct sun', hot > 0.15, hot.toFixed(2));
    for (let i = 0; i < 120; i++) { c.y = -2; c.x = 0; c.z = 0; sim.step(IDLE_F(), core.FIXED_DT); }
    ok('1-B: water cools the craft', sim.heat < hot * 0.3, sim.heat.toFixed(2));
    sim.clouds[0].x = 0; sim.clouds[0].z = 0; sim.clouds[0].r0 = 60;
    sim.heat = 0.5;
    for (let i = 0; i < 120; i++) { c.y = 20; c.x = 0; c.z = 0; sim.step(IDLE_F(), core.FIXED_DT); }
    ok('1-B: cloud shadow cools the craft', sim.heat < 0.5 && sim.inShade);
    sim.heat = 1; sim.clouds[0].x = 5000; const h0 = sim.hull;
    for (let i = 0; i < 120; i++) { c.y = 20; sim.step(IDLE_F(), core.FIXED_DT); }
    ok('1-B: overheating hurts the hull', sim.hull < h0);
}
// 1-B: the crisis records survivors and lost colonies; the Sun, then the portal
{
    const r = run(L.levelById('day1'), 3, D1.day1Bot, 900);
    const tags = new Set(r.sim.entries.map((e) => e.tag));
    ok('1-B: journal has survivors and lost colonies', tags.has('survivor') && tags.has('lost') && tags.has('reacting to light'));
    ok('1-B: the Sun photo, then the portal, ends the level', r.o.success && r.sim.entries.some((e) => e.id === 'sun') && r.counts.sunPhoto === 1 && r.counts.portal === 1);
    ok('1-B: captions of the light part say hypothesis', r.sim.entries.filter((e) => e.level === 'day1b').every((e) => /hypothesis/.test(e.caption)));
    const sim = litSim(3);
    ok('1-B: the Sun is not a subject before the climb', sim.phase === 'light' && !sim.sites.some((s) => s.id === 'sun'));
}

// ---------- day 2: the expanse ----------
{
    const step = (sim, policy, s) => { for (let i = 0; i < s * 60 && sim.phase !== 'outcome'; i++) { sim.step(policy(sim), core.FIXED_DT); sim.drainEvents(); } };
    const sim = D2.createDay2Sim(4);
    ok('2: starts on the tidal flats, hazy sky, no ice gauge, no lamp needed', sim.phase === 'flats' && sim.blue === 0 && sim.ice == null && sim.lightNeeded === false);
    ok('2: six flats subjects and three blooms, blooms hidden at first', sim.flatsSites.length === 6 && sim.blooms.length === 3 && sim.blooms.every((b) => b.hidden));
    ok('2: flats sites sit in shallow water on a flat', sim.flatsSites.filter((s) => s.kind !== 'iron').every((s) => s.y > -2.5 && s.y < -0.7));
    ok('2: the iron front sits where the water deepens', sim.flatsSites.filter((s) => s.kind === 'iron').every((s) => s.y < -7.5));
    const blue = [];
    const r = run(L.levelById('day2'), 4, (q) => { if (q.phase === 'oxidation') blue.push(q.blue); return D2.day2Bot(q); }, 900);
    ok('2: the sky turns blue gradually in the oxidation', blue.length > 60 && blue[0] < 0.1 && blue.every((v, i) => i === 0 || v >= blue[i - 1]) && r.sim.blue === 1);
    ok('2: storm cells were born and struck', r.counts.stormBorn > 0 && r.counts.lightning > 0);
    ok('2: no bombardment on day 2', !r.counts.debrisWarn);
    ok('2: three parts in the Field Journal', ['day2a', 'day2b'].every((lvl) => r.sim.entries.some((e) => e.level === lvl)) && r.sim.entries.some((e) => e.tag === 'the blue sky'));
    ok('2: debated ideas are captioned as such', r.sim.entries.filter((e) => /^(bloom|glacier|refuge|ice-front)/.test(e.id)).every((e) => /debated|Stylized/i.test(e.caption)));
    // the sky is a subject only up high, after the oxidation
    const s2 = D2.createDay2Sim(5);
    s2.startOxidation();
    ok('2: no sky subject before the air changes', !s2.allSites.some((x) => x.set === 'sky'));
    step(s2, IDLE_F, D2B.DAY2B.oxidationTime + 1);
    ok('2: after the oxidation comes the climb', s2.phase === 'climb' && s2.ice === 0);
    // thin air: less lift, and a stall when slow up high
    s2.craft.y = 150; s2.craft.holdY = 150; s2.craft.speed = 4; s2.stallT = 0;
    step(s2, () => ({ ...IDLE_F(), my: -1 }), 0.2);
    ok('2: slow in thin air stalls', s2.stallT > 0);
    // the freeze: the ice closes in toward the hotspot, sea ice is solid
    s2.startFreeze();
    ok('2: the freeze begins with the ice far out', s2.phase === 'freeze' && s2.iceR > 300);
    ok('2: the ice radius shrinks to the refuge', D2B.iceRadius(0) === D2B.DAY2B.ice0 && D2B.iceRadius(60) < D2B.iceRadius(30) && D2B.iceRadius(400) === D2B.DAY2B.iceMin);
    s2.freezeT = 150; s2.iceR = D2B.iceRadius(150);
    const h = s2.hotspot, a = 0.7, R = h.r + 200;
    ok('2: frozen sea is solid ground', s2.iceAt(h.x + Math.cos(a) * R, h.z + Math.sin(a) * R) && s2.world.height(h.x + Math.cos(a) * R, h.z + Math.sin(a) * R) >= 0.4);
    // icing builds in the cold and thaws in a steam vent
    const v = s2.plumes.find((p) => p.warm);
    s2.ice = 0.8; s2.craft.x = v.x; s2.craft.z = v.z; s2.craft.y = v.y + 8; s2.craft.holdY = s2.craft.y;
    step(s2, () => ({ ...IDLE_F(), my: -1 }), 3);
    ok('2: a steam vent thaws the ice', s2.ice < 0.2, s2.ice.toFixed(2));
    // storms: a cell grows, matures and decays; its rain shadow dims the light
    const st = ST.createStorms(core.createRng(3), 0);
    const fake = { craft: { x: 0, y: 20, z: 0, px: 0, py: 0, pz: 0, speed: 10, yaw: 0 }, strikes: [], dead: null, emit() {}, t: 0, world: { radius: 300 } };
    ST.spawnCell(st, fake, { x: 0, z: 0 });
    const cell = st.cells[0];
    ok('2: storm cells start building', cell && ST.stageOf(cell) === 'build');
    ok('2: a mature cell shades the ground under it', (cell.t = cell.matureEnd - 1, ST.shadowAt(st, cell.x, cell.z) > 0.5));
    // idle: the time window closes on the flats
    const idle = run(L.levelById('day2'), 6, IDLE_F, 900);
    ok('2: an idle player runs out of time on the flats', !idle.o.success && idle.o.why === 'time' && idle.phases.join('>') === 'flats>outcome');
}

// 3D flight: pitch climbs and dives; altitude changes clearly with each input
{
    const fly = (inp, secs, setup) => {
        const sim = D1.createDay1Sim(7), c = sim.craft;
        sim.tutorial = null; sim.debrisCd = 1e9; sim.strikeCd = 1e9;
        c.x = 0; c.z = 0; c.y = 30; c.yaw = 0;
        if (setup) setup(sim);
        // over open water, far from the islands
        const isl = sim.world.islands;
        let best = { x: 0, z: 0, k: -1 };
        for (let a = 0; a < 6.28; a += 0.2) for (const d of [60, 120, 180]) { const x = Math.cos(a) * d, z = Math.sin(a) * d; const k = Math.min(...isl.map((q) => Math.hypot(q.x - x, q.z - z) - q.r * 2.5)); if (k > best.k) best = { x, z, k, a }; }
        c.x = best.x; c.z = best.z;
        const y0 = c.y, lows = [];
        for (let i = 0; i < secs * 60; i++) { sim.step({ ...IDLE_F(), ...inp }, core.FIXED_DT); lows.push(c.y); sim.drainEvents(); }
        return { sim, dy: c.y - y0, min: Math.min(...lows) };
    };
    const up = fly({ pitch: 1 }, 6), down = fly({ pitch: -1 }, 2.5), level = fly({}, 4);
    ok('flight: full pitch up climbs high (> 30 in 6 s)', up.dy > 30, up.dy.toFixed(1));
    ok('flight: full pitch down dives (< -15 in 2.5 s)', down.dy < -15, down.dy.toFixed(1));
    ok('flight: no input holds altitude', Math.abs(level.dy) < 1, level.dy.toFixed(2));
    ok('flight: old climb input still works (bots)', fly({ climb: 1 }, 3).dy > 12);
    ok('flight: hover lift moves the craft up and down when slow', fly({ pitch: 1, my: -1 }, 4).dy > 8 && fly({ pitch: -1, my: -1 }, 3).dy < -6);
    const high = fly({ pitch: 1, my: 1 }, 30);
    ok('flight: no hard ceiling, but a gentle push down at the top', high.sim.craft.y > 100 && high.sim.craft.y < 125, high.sim.craft.y.toFixed(1));
    ok('flight: high haze is flagged (c.high)', high.sim.craft.high === 1);
    // a gentle dive to the water skims without damage; a steep fast one hurts; a boost dive wrecks
    const skim = fly({ pitch: -0.25 }, 3.2, (q) => { q.craft.y = 6; });
    ok('water: a shallow skim does no damage', skim.sim.hull === 1 && skim.min < 0, `hull ${skim.sim.hull} min ${skim.min.toFixed(1)}`);
    const steep = fly({ pitch: -1, my: 1 }, 4, (q) => { q.craft.y = 25; q.craft.speed = 22; });
    ok('water: a steep fast dive hurts or wrecks', steep.sim.hull < 1 || steep.sim.crashes > 0, steep.sim.hull.toFixed(2));
    const wreck = fly({ pitch: -1, my: 1, boost: true }, 4, (q) => { q.craft.y = 40; q.craft.speed = 30; });
    ok('water: diving in at boost speed is a crash', wreck.sim.crashes >= 1, String(wreck.sim.crashes));
    const fast = fly({ pitch: -1, my: 1 }, 4, (q) => { q.craft.y = 30; q.craft.speed = 20; });
    ok('water: diving into the sea at speed (full throttle) destroys the craft', fast.sim.crashes >= 1);
    const cruiseDive = fly({ pitch: -0.5 }, 5, (q) => { q.craft.y = 12; });
    ok('water: a moderate dive at cruise speed is not a crash', cruiseDive.sim.crashes === 0 && cruiseDive.min < 0, `${cruiseDive.sim.crashes} ${cruiseDive.min.toFixed(1)}`);
    // stability: no input holds the altitude at every throttle (incl. hover)
    for (const [name, my] of [['min (hover)', -1], ['cruise', 0], ['max', 1]]) {
        const r = fly({ my }, 20, (q) => { q.craft.y = 30; });
        ok(`stability: 20 s with no input at ${name} throttle holds altitude (< 0.5 m)`, Math.abs(r.dy) < 0.5, r.dy.toFixed(3));
    }
    {
        // after a full climb is released: level nose and zero vertical speed within about 1 s
        const sim = D1.createDay1Sim(7), c = sim.craft;
        sim.tutorial = null; sim.debrisCd = 1e9; sim.strikeCd = 1e9; c.y = 30;
        for (let i = 0; i < 90; i++) { sim.step({ ...IDLE_F(), pitch: 1 }, core.FIXED_DT); sim.drainEvents(); }
        for (let i = 0; i < 66; i++) { sim.step(IDLE_F(), core.FIXED_DT); sim.drainEvents(); }
        ok('stability: released, the nose levels and the climb stops within ~1 s', Math.abs(c.pitch) < 0.01 && Math.abs(c.vy) < 0.3, `pitch ${c.pitch.toFixed(3)} vy ${c.vy.toFixed(2)}`);
        const y1 = c.y;
        for (let i = 0; i < 300; i++) { sim.step(IDLE_F(), core.FIXED_DT); sim.drainEvents(); }
        ok('stability: then no sink or drift', Math.abs(c.y - y1) < 0.5, (c.y - y1).toFixed(3));
    }
}
// terrain: a glancing touch scrapes (damage, bounce); flying head-on into a volcano is a crash
{
    const sim = D1.createDay1Sim(8), c = sim.craft, w = sim.world;
    sim.tutorial = null; sim.debrisCd = 1e9; sim.strikeCd = 1e9;
    const isl = w.islands.reduce((m, q) => q.r > m.r ? q : m);
    // head-on: low, fast, straight at the volcano
    c.x = isl.x + isl.r * 2.2; c.z = isl.z; c.y = 9; c.yaw = Math.atan2(isl.x - c.x, -(isl.z - c.z)); c.speed = 22;
    const ev = [];
    for (let i = 0; i < 8 * 60 && !ev.some((e) => e.type === 'crash'); i++) { sim.step({ ...IDLE_F(), my: 1 }, core.FIXED_DT); ev.push(...sim.drainEvents()); }
    const crash = ev.find((e) => e.type === 'crash');
    ok('terrain: flying head-on into a volcano is a crash', !!crash);
    ok('terrain: a crash destroys the craft', !!sim.dead && ev.some((e) => e.type === 'destroyed') && sim.crafts === mission.HAZ.crafts - 1);
    for (let i = 0; i < 4 * 60; i++) { sim.step(IDLE_F(), core.FIXED_DT); sim.drainEvents(); }
    ok('terrain: a new craft rewarps in above the ground, full hull, with grace', !sim.dead && sim.hull === 1 && c.y > w.height(c.x, c.z) + 5 && c.safeT > 0 && sim.phase !== 'outcome');
    // flying into the slope at cruise speed is a crash too
    const cr = D1.createDay1Sim(8), cc = cr.craft;
    cr.tutorial = null; cr.debrisCd = 1e9; cr.strikeCd = 1e9;
    cc.x = isl.x + isl.r * 1.3; cc.z = isl.z; cc.y = 10; cc.yaw = Math.atan2(isl.x - cc.x, -(isl.z - cc.z)); cc.speed = 11;
    const cev = [];
    for (let i = 0; i < 12 * 60 && !cr.dead; i++) { cr.step(IDLE_F(), core.FIXED_DT); cev.push(...cr.drainEvents()); }
    ok('terrain: flying into a volcano slope at cruise speed is a crash', !!cr.dead);
    ok('terrain: the craft never ends inside the ground', c.y >= w.height(c.x, c.z));
    // glancing: a slow, shallow descent onto a slope
    const g = D1.createDay1Sim(8), gc = g.craft;
    g.tutorial = null; g.debrisCd = 1e9; g.strikeCd = 1e9;
    gc.x = isl.x + isl.r * 0.5; gc.z = isl.z; gc.yaw = 0; // along the slope's contour
    gc.y = w.height(gc.x, gc.z) + 3; gc.speed = 7;
    const gev = [];
    for (let i = 0; i < 4 * 60; i++) { g.step({ ...IDLE_F(), pitch: -0.45, my: -0.4 }, core.FIXED_DT); gev.push(...g.drainEvents()); }
    ok('terrain: a glancing touch scrapes and hurts a little, no crash', gev.some((e) => e.type === 'scrape') && !gev.some((e) => e.type === 'crash') && g.hull < 1 && g.hull > 0.6, `hull ${g.hull.toFixed(2)}`);
    ok('terrain: after scraping the craft is above the ground', gc.y >= w.height(gc.x, gc.z));
    // three wrecks lose the craft
    const k = D1.createDay1Sim(8);
    for (let i = 0; i < 3; i++) {
        const q = k.craft; q.safeT = 0; q.x = isl.x + isl.r * 0.3; q.z = isl.z; q.y = w.height(q.x, q.z) + 1.6; q.pitch = -0.85; q.yaw = -Math.PI / 2; q.speed = 26;
        k.step({ ...IDLE_F(), pitch: -1, my: 1 }, core.FIXED_DT); k.drainEvents();
        for (let j = 0; j < 4 * 60 && k.phase !== 'outcome'; j++) { k.step(IDLE_F(), core.FIXED_DT); k.drainEvents(); }
    }
    ok('terrain: three crashes (all crafts) fail the level', k.phase === 'outcome' && !k.outcome.success && k.crafts === 0);
}
// guidance: guided start near a vent, sonar scan, hints for the journal
{
    const sim = D1.createDay1Sim(10), c = sim.craft;
    const t = sim.tutorial;
    ok('guide: the level starts with the guided steps', t && t.id === 'fly');
    ok('guide: the first vent is near the start and ahead', t && Math.hypot(t.site.x - c.x, t.site.z - c.z) < 100 && Math.abs(craft.viewOf(c, t.site).off) < 0.1);
    ok('guide: every site has a place hint', sim.sites.every((s) => /(north|south|east|west)/.test(s.hint)));
    sim.step({ ...IDLE_F(), sonar: true }, core.FIXED_DT);
    ok('guide: a sonar ping starts the direction scan', sim.scanT > craft.CRAFT.scanTime - 0.1);
    ok('guide: the colonies have place hints too', sim.colonies.every((s) => /shore of/.test(s.hint)));
    // the bot passes through every step
    const r = run(L.levelById('day1'), 10, D1.day1Bot, 900);
    ok('guide: the steps complete in a normal run', r.counts.tutorial >= 4, String(r.counts.tutorial));
}

// the mission counter, improved vs duplicate photos, and why a shot failed
{
    const sim = D1.createDay1Sim(11);
    let o = sim.objective();
    ok('counter: day 1 starts at 0 / 6 vent photos, 0 / 21 in the journal', o.state === 'collect' && o.have === 0 && o.need === D1A.DAY1A.need && o.total === 0 && o.of === 21 && o.slots.length === 0);
    const ev = [];
    const s0 = sim.sites[0];
    sim.record({ id: s0.id, title: s0.title, color: s0.color, level: 'day1a' }, { q: 0.5, stars: 2 });
    sim.record({ id: s0.id, title: s0.title, color: s0.color, level: 'day1a' }, { q: 0.4, stars: 1 });
    sim.record({ id: s0.id, title: s0.title, color: s0.color, level: 'day1a' }, { q: 0.8, stars: 3 });
    for (const e of sim.drainEvents()) if (e.type === 'entry') ev.push(e);
    ok('photos: first is a new species', ev[0].isNew && ev[0].better && ev[0].had === 0);
    ok('photos: a worse photo of a recorded species is a duplicate (keeps its stars)', !ev[1].isNew && !ev[1].better && ev[1].had === 2 && ev[1].best === 2);
    ok('photos: a sharper photo improves the entry', !ev[2].isNew && ev[2].better && ev[2].had === 2 && sim.entry(s0.id).stars === 3);
    o = sim.objective();
    ok('counter: one slot filled with the species colour and stars', o.have === 1 && o.slots[0].color === s0.color && o.slots[0].stars === 3 && o.total === 1);
    // a normal run ends on the portal; the clearing and the light part say what is going on
    const r = run(L.levelById('day1'), 11, D1.day1Bot, 900);
    ok('counter: day 1 ends in the portal state', r.sim.objective().state === 'portal');
    const cl = D1.createDay1Sim(11);
    for (const v of cl.sites.slice(0, D1A.DAY1A.need)) cl.record({ id: v.id, title: v.title, color: v.color, level: 'day1a' }, { q: 0.6, stars: 2 });
    cl.startClearing();
    ok('counter: in the clearing it says so, with the vent photos full', cl.phase === 'clearing' && /Clearing/.test(cl.objective().title) && cl.objective().have === D1A.DAY1A.need);
    const b = litSim(11);
    ok('counter: the light part spells out the current objective', /reacting to the light/.test(b.objective().title) && b.objective().need === 5);
    // why a shot failed
    const c = sim.craft;
    ok('why: nothing in frame', mission.shotWhy(null, { stars: 0 }, c) === 'empty');
    c.focus = 0.5;
    ok('why: out of focus', mission.shotWhy(s0, { stars: 1, parts: {} }, c) === 'focus');
    c.focus = 1; c.x = s0.x + 60; c.z = s0.z; c.y = s0.y + 30; c.yaw = Math.atan2(s0.x - c.x, -(s0.z - c.z)); c.aimPitch = craft.viewOf(c, s0).pitch;
    const far = craft.evaluateShot(c, s0, 1);
    ok('why: too far', mission.shotWhy(s0, far, c) === 'dist-far');
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
