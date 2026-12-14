// Six Days, days 3 to 6: the shared shape of a day (pure logic, no three.js).
// Each of these days keeps day 1's style: the same craft and controls, photo
// missions recorded in the Field Journal, the hull and three crafts, the star
// rating and one rule, observe, don't change history. A day is a list of
// acts, each a phase of the level:
//   { phase, title (the HUD's act title), label (the HUD's mission line),
//     caption, need (photos of the act's sites that end it), time (seconds
//     the act may take), sites (a set name, or a function of the sim),
//     then: 'jump' | 'next' | 'portal', era (0 before the jump, 1 after),
//     onStart(sim) }
// 'jump' opens a time portal: flying through it moves the same land on in
// time (sim.era 0 -> 1, the view changes its look, new life appears).
// 'portal' opens the day's last portal; through it the day is complete.
// A day adds its own mechanics with cfg.step(sim, dt), its HUD gauge with
// cfg.gauge(sim) and its warnings with cfg.toasts(sim).
import { createRng, clamp, FIXED_DT } from './core.js';
import { createMissionBase, missionScore, meanStars, compassOf } from './flight/mission.js';
import { flyTo, fwdX, fwdZ } from './flight/craft.js';
import { guidedStart, photoBot, photoSpot, avoidTerrain, slotsOf } from './day1a.js';

export const KIT = {
    portalRadius: 7,
    portalAhead: 70, // a portal opens this far ahead of the craft
    portalTime: 90, // seconds to reach an open portal
    jumpTime: 2.4, // seconds of the time jump (the view's flash)
};

// cfg: { day, world, captions, acts, sites (all life, with set names),
//   start, era0Level, era1Level (journal groups), stars: { two: [n, mean],
//   three: [n, mean] }, ambient, craftMods, ceiling, safeAlt, step, gauge,
//   toasts, emptyWhy, subjects (extra moving subjects), portalAt, jumpAt,
//   onShot (extra), species }
export function createDaySim(seed, cfg) {
    const world = cfg.world;
    const rng = createRng(seed * 41 + cfg.day);
    const acts = cfg.acts;
    let act = 0;
    let actT0 = 0;
    const sim = createMissionBase(seed, world, {
        phase0: acts[0].phase,
        captions: cfg.captions,
        start: cfg.start || [0, 18, 0, rng() * Math.PI * 2],
        debrisFirst: Infinity,
        debrisEvery: (s) => (cfg.debrisEvery ? cfg.debrisEvery(s) : 1e9),
        aimed: (s) => (cfg.aimed ? cfg.aimed(s) : 0),
        lightning: (s) => (cfg.lightning ? cfg.lightning(s) : null),
        ceiling: (s) => (cfg.ceiling ? cfg.ceiling(s) : 140),
        get safeAlt() { return cfg.safeAlt ? cfg.safeAlt(sim) : 0; },
        needsLamp: !!cfg.needsLamp,
        timeLimit: () => timeLimit(),
        ambient: (s, site) => (cfg.ambient ? cfg.ambient(s, site) : 1),
        searchPitch: (s) => (cfg.searchPitch ? cfg.searchPitch(s) : undefined),
        subjects: (s) => subjects(s),
        emptyWhy: (s) => (cfg.emptyWhy ? cfg.emptyWhy(s) : '') || 'empty',
        craftMods: (s) => (cfg.craftMods ? cfg.craftMods(s) : null),
        onShot(s, site, shot) {
            const level = site.level || (site.era ? cfg.era1Level : cfg.era0Level);
            s.record({ id: site.id, title: site.title, caption: site.caption, tag: site.tag || 'life', kind: site.kind, color: site.color, day: cfg.day, level }, shot);
            if (cfg.onShot) cfg.onShot(s, site, shot);
            checkAct();
        },
        rate(s, success) {
            const n = s.entries.length, ms = meanStars(s.entries);
            const [n2, m2] = cfg.stars.two, [n3, m3] = cfg.stars.three;
            const stars = !success ? 0 : 1 + (n >= n2 && ms >= m2 ? 1 : 0) + (n >= n3 && ms >= m3 && s.hull >= 0.4 && s.disturbs === 0 ? 1 : 0);
            return { stars, score: missionScore(s, success), found: n, of: s.species, mean: ms };
        },
    });
    const all = cfg.sites;
    sim.allSites = all;
    // a day's own ways to fail: captions['fail-' + why]
    const baseFinish = sim.finish;
    sim.finish = (success, why) => {
        if (sim.phase === 'outcome') return;
        baseFinish(success, why);
        const own = !success && cfg.captions[`fail-${why}`];
        if (own) sim.caption = own;
    };
    sim.acts = acts;
    sim.era = acts[0].era || 0;
    sim.jumpT = -1; // seconds since the time jump (the view's flash), -1 = none
    sim.portal = null;
    sim.lightNeeded = false;
    sim.species = cfg.species ?? all.length;
    sim.day = cfg.day;
    for (const s of all) if (!s.hint) s.hint = hintOf(world, s, cfg.hintName);

    const actOf = () => acts[act];
    sim.act = () => actOf();
    sim.actIndex = () => act;
    // the sites of an act: its set (or a function), not hidden or gone
    const setOf = (a) => (typeof a.sites === 'function' ? a.sites(sim) : all.filter((s) => s.set === a.sites));
    const actSites = (a = actOf()) => setOf(a).filter((s) => !s.hidden && !s.gone);
    sim.actSites = actSites;
    const actEntries = (a = actOf()) => setOf(a).map((s) => sim.entry(s.id)).filter(Boolean);
    sim.actEntries = actEntries;
    const updateSites = () => { sim.sites = actOf().portal ? [] : actSites(); };

    function timeLimit() {
        const a = actOf();
        if (sim.portal) return sim.portal.t0 + KIT.portalTime;
        return actT0 + (a.time || 600);
    }
    sim.timeLeft = () => Math.max(0, timeLimit() - sim.t);

    function startAct(i) {
        act = i;
        actT0 = sim.t;
        const a = actOf();
        sim.era = a.era ?? sim.era;
        if (a.onStart) a.onStart(sim);
        updateSites();
        sim.setPhase(a.phase, a.caption);
        sim.emit('act', { act: i });
    }
    function checkAct() {
        const a = actOf();
        if (sim.portal || !a.need) return;
        if (actEntries(a).length >= a.need && (!a.done || a.done(sim))) endAct();
    }
    sim.checkAct = checkAct;
    function openPortal(kind) {
        const c = sim.craft;
        const at = (kind === 'jump' ? cfg.jumpAt : cfg.portalAt) ? (kind === 'jump' ? cfg.jumpAt : cfg.portalAt)(sim) : null;
        let x, z, y;
        if (at) ({ x, y, z } = at);
        else {
            x = c.x + fwdX(c.yaw) * KIT.portalAhead; z = c.z + fwdZ(c.yaw) * KIT.portalAhead;
        }
        // well inside the map, clear of the land
        const r = Math.hypot(x, z);
        if (r > world.radius - 60) { x *= (world.radius - 60) / r; z *= (world.radius - 60) / r; }
        if (!at) y = Math.min(Math.max(c.y, world.height(x, z) + 16), 90);
        else y = Math.max(y, world.height(x, z) + 14);
        sim.portal = { x, y, z, t: 0, t0: sim.t, kind };
        sim.setPhase(kind === 'jump' ? 'jump' : 'portal', cfg.captions[kind === 'jump' ? `jump${act}` : 'portal'] || cfg.captions[kind]);
        sim.sites = [];
        sim.emit('portalOpen', { kind });
    }
    function endAct() {
        const a = actOf();
        if (a.then === 'jump') openPortal('jump');
        else if (a.then === 'portal') openPortal('end');
        else if (act + 1 < acts.length) startAct(act + 1);
    }
    sim.endAct = endAct;
    // for checks and the dev console: skip ahead to act i
    sim.skipTo = (i) => { sim.portal = null; startAct(i); };

    // ---------- photo subjects ----------
    function subjects(s) {
        const list = all.filter((q) => !q.hidden && !q.gone && (q.era == null || q.era === s.era));
        if (cfg.subjects) list.push(...cfg.subjects(s));
        return list;
    }

    // ---------- the HUD ----------
    sim.objective = () => {
        const base = { total: sim.entries.length, of: sim.species };
        const c = sim.craft;
        if (sim.portal) {
            const p = sim.portal;
            const title = p.kind === 'jump' ? 'Time portal open: fly through it' : 'Portal open: follow the portal marker';
            return { ...base, state: 'portal', title, dist: Math.round(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)), have: 1, need: 1, slots: [] };
        }
        const a = actOf();
        const e = actEntries(a);
        const title = (a.objective ? a.objective(sim) : null) || a.label;
        return { ...base, state: 'collect', title, have: Math.min(e.length, a.need || 0), need: a.need || 0, slots: slotsOf(e.slice(0, a.need || 0)) };
    };
    sim.hudExtra = () => ({
        actTitle: actOf().title,
        phaseLabel: sim.portal ? (sim.portal.kind === 'jump' ? 'Through the time portal' : 'Reach the time portal') : actOf().label,
        gauge: cfg.gauge ? cfg.gauge(sim) : null,
        toasts: cfg.toasts ? cfg.toasts(sim) : [],
        timeLeft: Math.round(sim.timeLeft()),
        era: sim.era,
        // the time jump's flash on the HUD (1 at the jump, fading to 0)
        jump: sim.jumpT >= 0 && sim.jumpT < KIT.jumpTime ? 1 - sim.jumpT / KIT.jumpTime : 0,
        yearsAgo: cfg.yearsAgo ? cfg.yearsAgo(sim) : null,
    });

    sim.step = (inp, dt) => {
        // life of another era, or not there yet, cannot be disturbed
        for (const q of all) q.untouchable = !!(q.noTouch || q.hidden || q.gone || (q.era != null && q.era !== sim.era));
        if (!sim.stepBase(inp, dt)) return;
        const c = sim.craft;
        if (sim.jumpT >= 0) sim.jumpT += dt;
        if (cfg.step) cfg.step(sim, dt);
    if (!sim.portal && sim.phase !== 'outcome' && actOf().done) checkAct();
        if (sim.phase === 'outcome') return;
        updateSites();
        if (sim.portal && !sim.dead) {
            const p = sim.portal;
            p.t += dt;
            if (Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) < KIT.portalRadius) {
                if (p.kind === 'jump') {
                    sim.portal = null;
                    sim.jumpT = 0;
                    sim.emit('portal');
                    sim.emit('jump');
                    startAct(act + 1);
                } else { sim.emit('portal'); sim.finish(true); }
            }
        }
    };
    sim.start = () => {
        startAct(0);
        const first = actSites()[0];
        if (first) { first.found = true; guidedStart(sim, world, first, 85, 22); }
    };
    return sim;
}

// where a site is, in words: "on the river, north-east"
export function hintOf(world, s, name) {
    if (name) { const h = name(s); if (h) return h; }
    const where = s.where || 'the land';
    return `${where}, ${compassOf(s.x, s.z)} of the middle`;
}

// ---------- placing life ----------
// a spot that passes test(x, y, z), far from the others: tries random points
export function placer(world, rng) {
    const placed = [];
    return {
        placed,
        pick(gen, gap = 26, tries = 3000) {
            for (let i = 0; i < tries; i++) {
                const p = gen(i);
                if (!p) continue;
                if (Math.hypot(p.x, p.z) > world.radius - 28) continue;
                if (placed.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < gap)) continue;
                placed.push(p);
                return p;
            }
            return null;
        },
        // a random point on the disc
        any(rmax = world.radius - 30) { const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * rmax; return { x: Math.cos(a) * d, z: Math.sin(a) * d }; },
    };
}
export const slopeAt = (world, x, z) => Math.abs(world.height(x + 3, z) - world.height(x - 3, z)) + Math.abs(world.height(x, z + 3) - world.height(x, z - 3));

// ---------- the scripted bot ----------
// Photographs the current act's sites nearest-first (photoBot), chases
// moving ones (the spot is recomputed as they move), flies through an open
// portal. A day may take over with cfg.bot(sim) (returns input or null).
const OUT = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };
export function dayBot(sim, hook) {
    const c = sim.craft;
    const b = sim._bot || (sim._bot = {});
    if (sim.dead) return OUT;
    if (b.phase !== sim.phase) { Object.keys(b).forEach((k) => delete b[k]); b.phase = sim.phase; }
    if (b.target && (b.target.gone || b.target.hidden)) { b.target = null; b.spot = null; b.spotAt = null; b.tries = 0; }
    if (hook) { const h = hook(sim, b); if (h) return h; }
    if (sim.portal) {
        const p = sim.portal;
        const f = flyTo(c, p.x, p.y, p.z, { slowAt: 8 });
        return avoidTerrain(sim, { ...OUT, mx: f.mx, my: Math.max(f.my, 0.2), climb: f.climb });
    }
    // a moving subject: aim at where it is now
    const t = b.target;
    if (t && t.moving && b.spot && b.spotAt && Math.hypot(t.x - b.spotAt.x, t.z - b.spotAt.z) > 4 && !c.framing) { b.spot = null; b.spotAt = null; }
    const ok = (s) => !s.hidden && !s.gone && (!s.photoable || s.photoable(sim));
    const inp = photoBot(sim, sim.sites.filter((s) => ok(s) && s.found), { cruiseY: sim.botCruise || 26 });
    if (b.target && b.spot && !b.spotAt) b.spotAt = { x: b.target.x, z: b.target.z };
    // stuck over a spot the terrain will not let it reach: try another side, higher
    if (b.target && b.spot) {
        if (b.hoverFor !== b.target) { b.hoverFor = b.target; b.hoverN = 0; b.hoverT = 0; b.hoverShot = b.lastShotT; }
        if (b.hoverShot !== b.lastShotT) { b.hoverShot = b.lastShotT; b.hoverT = 0; }
        if (Math.hypot(c.x - b.spot.x, c.z - b.spot.z) < 8) b.hoverT += FIXED_DT;
        if (b.hoverT > 12) {
            const s = b.target;
            b.hoverN = (b.hoverN || 0) + 1; b.hoverT = 0;
            b.spot = photoSpot({ x: s.x * 2 - c.x + (b.hoverN % 2 ? 30 : -30), z: s.z * 2 - c.z }, s, sim.world, Math.min(64, 48 + 8 * b.hoverN));
            b.spot.y = Math.max(b.spot.y, sim.world.height(b.spot.x, b.spot.z) + 9);
            b.spotFor = s;
        }
    }
    if (inp) return inp;
    // nothing found left: sweep the land like a player, pinging as it goes
    const left = sim.actSites().filter((s) => !sim.entry(s.id) && ok(s));
    if (left.some((s) => !s.found)) {
        if (!b.grid) {
            b.grid = [];
            const R = sim.world.radius - 40, g = 90;
            for (let x = -R; x <= R; x += g) for (let z = -R; z <= R; z += g) if (Math.hypot(x, z) <= R) b.grid.push({ x, z });
            b.seen = new Set();
        }
        let pt = null, pd = Infinity;
        for (const q of b.grid) { if (b.seen.has(q)) continue; const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < pd) { pd = d; pt = q; } }
        if (!pt) { b.seen.clear(); pt = b.grid[0]; pd = Math.hypot(pt.x - c.x, pt.z - c.z); }
        const y = Math.max(sim.botCruise || 26, sim.world.height(pt.x, pt.z) + 20);
        const f = flyTo(c, pt.x, y, pt.z, { slowAt: 6 });
        if (pd < 30 && c.sonarCd <= 0 && c.energy >= 0.25) { b.seen.add(pt); return { ...OUT, mx: f.mx, my: f.my, climb: f.climb, sonar: true }; }
        if (pd < 30 && c.energy < 0.25) b.seen.add(pt);
        return avoidTerrain(sim, { ...OUT, mx: f.mx, my: Math.max(f.my, 0), climb: f.climb });
    }
    // nothing to photograph now: circle where the act's life is
    const goal = left[0] || { x: 0, z: 0 };
    const f = flyTo(c, goal.x + Math.cos(sim.t * 0.3) * 40, Math.max(28, sim.world.height(goal.x, goal.z) + 22), goal.z + Math.sin(sim.t * 0.3) * 40, { slowAt: 10 });
    return avoidTerrain(sim, { ...OUT, mx: f.mx, my: clamp(f.my, -0.2, 0.3), climb: f.climb });
}
