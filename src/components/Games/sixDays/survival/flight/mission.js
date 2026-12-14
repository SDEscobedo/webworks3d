// Six Days: the shared part of the craft missions (pure logic, no three.js).
// One rule throughout: observe, don't change history. A mission sim holds
// the craft, the hull (survival), energy, the searchlight battery, the photo
// journal of this run, the falling debris and lightning, and the penalties
// for disturbing life. A day's level builds on it (day1.js).
// sim.sites is the life of the current objective (markers, radar, sonar);
// sim.allSites, when set, is all the life in the world (kept off by debris,
// and disturbing any of it costs points). opts.timeLimit and opts.lightning
// may change during the level (a function, or a getter).
//
//   sim.step(input, dt)    input: see craft.js
//   sim.phase              level-defined; 'outcome' at the end
//   sim.hull               0..1 (0 = the craft is destroyed)
//   sim.crafts             crafts left (3 per level); sim.dead while a wreck burns
//   sim.entries            [{ id, title, caption, tag, stars, q }] this run
//   sim.events / drainEvents(), sim.outcome, sim.caption
import { createRng, clamp01 } from '../core.js';
import { createCraft, stepCraft, updateFraming, evaluateShot, viewOf, recoverCraft, CRAFT } from './craft.js';

export const HAZ = {
    debrisWarn: 3.4, // seconds of warning before an impact
    debrisDamage: 0.34, // at the centre of the blast
    shockSpeed: 36,
    shockMax: 75,
    shockPush: 15,
    waveHurt: 0.03,
    lightningWarn: 0.9,
    lightningRadius: 7,
    lightningDamage: 0.12,
    plumeRadius: 3.2,
    plumeHeight: 26,
    plumeDamage: 0.14, // per second
    scrapeDamage: 0.03, // a light touch; up to 0.03 + 0.15 for a hard glancing hit
    scrapeExtra: 0.15,
    crafts: 3, // crafts per level: a crash or an empty hull destroys one
    respawnTime: 3.2, // seconds from destruction to the rewarped craft
    loseDelay: 2.6, // seconds of wreck before the level fails (no crafts left)
    graceTime: 3, // the new craft is safe for this long
    highAimed: 0.45, // extra share of aimed debris in the high haze
    highNear: 0.5, // extra share of near lightning in the high haze
    disturbCooldown: 1.4,
    disturbPenalty: 120,
};

export function createMissionBase(seed, world, opts) {
    const rng = createRng(seed);
    const sim = {
        seed, world, rng,
        phase: opts.phase0,
        t: 0, phaseT: 0,
        hull: 1,
        craft: createCraft(...(opts.start || [0, 14, 0, 0])),
        entries: [],
        sites: [], // life the level placed: { id, x, y, z, r, ... }
        debris: [], // { id, x, y, z, r, t, warn, aimed }
        shocks: [], // { x, z, t, hit }
        strikes: [], // { x, z, t, warn, done }
        plumes: [], // { x, y, z, r, h }
        disturbs: 0,
        crashes: 0,
        crafts: HAZ.crafts,
        dead: null, // { t, x, y, z, water, last } while the craft is destroyed
        scanT: 0, // after a ping: the direction of all unrecorded life is shown
        penalty: 0,
        lastShot: null,
        caption: opts.captions[opts.phase0] || '',
        captions: opts.captions,
        events: [],
        outcome: null,
        debrisCd: opts.debrisFirst ?? 6,
        strikeCd: 8,
        lastDisturb: -9,
        nextId: 1,
        emit(type, data) { sim.events.push(data ? { type, ...data } : { type }); },
        drainEvents() { const e = sim.events; sim.events = []; return e; },
        setPhase(p, caption) {
            if (sim.phase === p) return;
            sim.phase = p; sim.phaseT = 0;
            sim.caption = caption || sim.captions[p] || sim.caption;
            sim.emit('phase', { phase: p });
        },
        hurt(k, why) {
            if (sim.phase === 'outcome' || k <= 0) return;
            if (sim.dead || sim.craft.safeT > 0 && why !== 'test') return;
            sim.hull = clamp01(sim.hull - k);
            sim.emit('hurt', { k, why });
            if (sim.hull <= 0) sim.destroy({ why });
        },
        // the craft is destroyed: a wreck, then a rewarped craft or the end
        destroy({ why = 'crash', water = false } = {}) {
            if (sim.dead || sim.phase === 'outcome') return;
            const c = sim.craft;
            sim.crafts--;
            sim.crashes++;
            sim.dead = { t: 0, x: c.x, y: c.y, z: c.z, water: water || c.y < 0.5 && world.height(c.x, c.z) < 0, why, last: sim.crafts <= 0 };
            c.framing = false; c.target = null; c.focus = 0; c.light = false; c.boostT = 0;
            sim.emit('destroyed', { x: c.x, y: c.y, z: c.z, water: sim.dead.water, why, left: sim.crafts });
        },
        entry(id) { return sim.entries.find((e) => e.id === id) || null; },
        // record a photo in this run's journal; keeps the best
        record(data, shot) {
            let e = sim.entry(data.id);
            const isNew = !e, had = e ? e.stars : 0;
            if (!e) { e = { ...data, stars: 0, q: 0, time: sim.t }; sim.entries.push(e); }
            const better = shot.q > e.q;
            if (better) { e.q = shot.q; e.stars = Math.max(e.stars, shot.stars); }
            sim.emit('entry', { id: e.id, isNew, better, had, stars: shot.stars, best: e.stars, q: shot.q, title: e.title, color: e.color, tag: e.tag });
            return e;
        },
        finish(success, why) {
            if (sim.phase === 'outcome') return;
            const o = opts.rate(sim, success);
            sim.outcome = { survived: success, success, why: why || '', time: sim.t, hull: sim.hull, entries: sim.entries.map((e) => ({ ...e })), disturbs: sim.disturbs, growth: 0, ...o };
            sim.phase = 'outcome'; sim.phaseT = 0;
            sim.caption = success ? sim.captions.survived : (why === 'time' ? sim.captions.timeout : sim.captions.lost);
            sim.emit(success ? 'win' : 'lose');
        },
        // the light the photos get: the searchlight in the dark
        lightFor(s) {
            const c = sim.craft;
            const lamp = c.light && viewOf(c, s).dist < 34 ? 1 : 0;
            return Math.max(lamp, opts.ambient ? opts.ambient(sim, s) : 0);
        },
    };

    // ---------- hazards ----------
    function spawnDebris() {
        const c = sim.craft;
        const aimed = rng() < opts.aimed(sim) + HAZ.highAimed * c.high;
        let x, z;
        for (let tries = 0; tries < 12; tries++) {
            if (aimed) {
                // where the craft will be if it keeps its course
                const lead = HAZ.debrisWarn * 0.95;
                x = c.x + Math.sin(c.yaw) * c.speed * lead + rng.range(-7, 7);
                z = c.z - Math.cos(c.yaw) * c.speed * lead + rng.range(-7, 7);
            } else {
                const a = rng() * Math.PI * 2, d = rng.range(28, 130);
                x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d;
            }
            const rr = Math.hypot(x, z);
            if (rr > world.radius) { x *= world.radius / rr; z *= world.radius / rr; }
            // history is not ours to change: impacts keep off the life we visit
            if ((sim.allSites || sim.sites).every((s) => Math.hypot(s.x - x, s.z - z) > s.r + 20)) break;
            x = null;
        }
        if (x == null) return;
        const y = Math.max(0, world.height(x, z));
        const d = { id: sim.nextId++, x, y, z, r: rng.range(12, 17), t: 0, warn: HAZ.debrisWarn * rng.range(0.9, 1.15), aimed, dir: rng() * Math.PI * 2, tilt: rng.range(0.35, 0.7) };
        sim.debris.push(d);
        sim.emit('debrisWarn', { id: d.id, x, y, z });
    }
    function stepHazards(dt) {
        const c = sim.craft;
        // debris: warning, then impact, blast and shock ring
        sim.debrisCd -= dt;
        if (sim.debrisCd <= 0) { spawnDebris(); sim.debrisCd = opts.debrisEvery(sim) * rng.range(0.7, 1.3) * (1 - 0.55 * c.high); }
        for (const d of sim.debris) {
            d.t += dt;
            if (d.t < d.warn) continue;
            d.done = true;
            const dist = Math.hypot(c.x - d.x, c.y - d.y, c.z - d.z);
            sim.emit('impact', { id: d.id, x: d.x, y: d.y, z: d.z, r: d.r, near: Math.max(0, 1 - dist / 90) });
            if (dist < d.r) sim.hurt(HAZ.debrisDamage * (0.35 + 0.65 * (1 - dist / d.r)), 'impact');
            sim.shocks.push({ x: d.x, z: d.z, y: d.y, t: 0, hit: false });
        }
        sim.debris = sim.debris.filter((d) => !d.done);
        for (const s of sim.shocks) {
            s.t += dt;
            const R = s.t * HAZ.shockSpeed;
            const hd = Math.hypot(c.x - s.x, c.z - s.z);
            if (!s.hit && R >= hd && hd < HAZ.shockMax) {
                s.hit = true;
                const k = 1 - hd / HAZ.shockMax;
                const nx = (c.x - s.x) / (hd || 1), nz = (c.z - s.z) / (hd || 1);
                c.px += nx * HAZ.shockPush * k; c.pz += nz * HAZ.shockPush * k; c.py += 5 * k;
                if (c.y < 6) sim.hurt(HAZ.waveHurt * k, 'wave');
                sim.emit('shock', { k });
            }
        }
        sim.shocks = sim.shocks.filter((s) => s.t * HAZ.shockSpeed < HAZ.shockMax * 1.2);
        // lightning: a flicker, then a strike. opts.lightning spawns strikes
        // around the craft; a level may push its own into sim.strikes (storm
        // cells), and all of them are resolved here
        const lightning = typeof opts.lightning === 'function' ? opts.lightning(sim) : opts.lightning;
        if (lightning) {
            sim.strikeCd -= dt;
            if (sim.strikeCd <= 0) {
                sim.strikeCd = rng.range(...lightning) * (1 - 0.6 * c.high);
                const near = rng() < 0.3 + HAZ.highNear * c.high;
                const a = rng() * Math.PI * 2, d = near ? rng.range(2, 14) : rng.range(25, 110);
                const x = c.x + Math.cos(a) * d + Math.sin(c.yaw) * c.speed * HAZ.lightningWarn, z = c.z + Math.sin(a) * d - Math.cos(c.yaw) * c.speed * HAZ.lightningWarn;
                sim.strikes.push({ id: sim.nextId++, x, z, y: Math.max(0, world.height(x, z)), t: 0, warn: HAZ.lightningWarn });
                sim.emit('lightningWarn', { x, z, near });
            }
        }
        for (const s of sim.strikes) {
            s.t += dt;
            if (s.done || s.t < s.warn) continue;
            s.done = true;
            const hd = Math.hypot(c.x - s.x, c.z - s.z);
            sim.emit('lightning', { x: s.x, y: s.y, z: s.z, near: Math.max(0, 1 - hd / 60), top: s.top, from: s.base });
            if (hd < HAZ.lightningRadius && c.y > -0.5 && c.y < (s.top ?? Infinity)) sim.hurt(HAZ.lightningDamage, 'lightning');
        }
        sim.strikes = sim.strikes.filter((s) => s.t < s.warn + 0.4);
        // hot plumes over vents
        // (warm ones, like steam vents, do no harm: a level reads them)
        for (const p of sim.plumes) {
            if (p.warm) continue;
            if (Math.hypot(c.x - p.x, c.z - p.z) < p.r && c.y > p.y && c.y < p.y + p.h) {
                sim.hurt((p.damage ?? HAZ.plumeDamage) * dt, 'heat');
                if (sim.t - (p.lastT || -9) > 0.6) { p.lastT = sim.t; sim.emit('plume'); }
            }
        }
    }

    // ---------- observe, don't change: disturbing life ----------
    function stepDisturb() {
        const c = sim.craft;
        for (const s of sim.allSites || sim.sites) {
            if (s.gone || s.untouchable) continue;
            const hd = Math.hypot(c.x - s.x, c.z - s.z);
            const above = c.y - s.y;
            const touch = hd < s.r * 0.95 && above < 2.4;
            const wake = c.boostT > 0 && hd < s.r + 8 && above < 7;
            if ((touch || wake) && sim.t - (s.lastDisturb ?? -9) > HAZ.disturbCooldown) {
                s.lastDisturb = sim.t;
                s.harm = (s.harm || 0) + 1;
                sim.disturbs++;
                sim.penalty += HAZ.disturbPenalty;
                sim.lastDisturb = sim.t;
                sim.emit('disturb', { id: s.id, x: s.x, y: s.y, z: s.z, wake });
            }
        }
    }

    // ---------- the guided start ----------
    // fly to the nearby glowing vent -> sonar -> lamp -> frame -> shoot.
    // Steps: { id, done(sim, inp) }; sim.tutorial = { step, t, site }
    const TUT = [
        { id: 'fly', done: (c, t) => Math.hypot(c.x - t.site.x, c.z - t.site.z) < 38 },
        { id: 'sonar', done: (c) => c.sonarT >= 0 },
        { id: 'lamp', done: (c) => c.light || !opts.needsLamp },
        { id: 'frame', done: (c) => c.framing && c.focus >= 1 },
        { id: 'shoot', done: () => sim.entries.length > 0 },
    ];
    // where a site is, in words, for the journal: "near the big volcano, north"
    sim.hintFor = (site) => placeHint(world, site);
    sim.startTutorial = (site) => { sim.tutorial = { step: 0, id: TUT[0].id, t: 0, site }; };
    function stepTutorial(dt) {
        const tu = sim.tutorial, c = sim.craft;
        tu.t += dt;
        while (tu.step < TUT.length && TUT[tu.step].done(c, tu)) { tu.step++; sim.emit('tutorial', { step: tu.step }); }
        if (tu.step >= TUT.length || sim.entries.length > 0 || tu.t > 75) { sim.tutorial = null; return; }
        tu.id = TUT[tu.step].id;
    }

    const timeUp = () => {
        const lim = typeof opts.timeLimit === 'function' ? opts.timeLimit(sim) : opts.timeLimit;
        return !!lim && sim.t >= lim;
    };
    sim.stepBase = (inp, dt) => {
        if (sim.phase === 'outcome') return false;
        sim.t += dt; sim.phaseT += dt;
        const c = sim.craft;
        if (sim.dead) {
            // the wreck burns; then a new craft rewarps in, or the level ends
            const d = sim.dead;
            d.t += dt;
            if (d.last) { if (d.t >= HAZ.loseDelay) sim.finish(false, d.why === 'crash' || d.why === 'water' ? 'destroyed' : d.why); return sim.phase !== 'outcome'; }
            if (d.t >= HAZ.respawnTime) {
                sim.dead = null;
                recoverCraft(c, world);
                c.safeT = HAZ.graceTime;
                sim.hull = 1;
                sim.debris = sim.debris.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) > q.r + 10);
                sim.emit('respawn', { x: c.x, y: c.y, z: c.z, left: sim.crafts });
            }
            stepHazards(dt);
            if (timeUp()) sim.finish(false, 'time');
            return sim.phase !== 'outcome';
        }
        const wasHigh = c.high > 0;
        for (const [type, data] of stepCraft(c, inp, dt, world, { top: opts.ceiling ? opts.ceiling(sim) : 110, safe: opts.safeAlt, mods: opts.craftMods ? opts.craftMods(sim) : null })) {
            if (type === 'scrape') { sim.emit(type, data); sim.hurt(HAZ.scrapeDamage + HAZ.scrapeExtra * (data.sev || 0), data.water ? 'water' : 'terrain'); continue; }
            if (type === 'crash') {
                sim.emit('crash', data);
                sim.destroy({ why: data.water ? 'water' : 'crash', water: !!data.water });
                break;
            }
            sim.emit(type, data);
        }
        if (sim.dead) return true;
        if (!wasHigh && c.high > 0) sim.emit('high');
        if (c.sonarT === 0) sim.scanT = CRAFT.scanTime;
        sim.scanT = Math.max(0, sim.scanT - dt);
        if (sim.tutorial) stepTutorial(dt);
        if (c.sonarT >= 0) {
            const R = c.sonarT * CRAFT.sonarSpeed;
            for (const s of sim.sites) {
                if (Math.hypot(s.x - c.sonarX, s.z - c.sonarZ) < R && (s.reveal || 0) < CRAFT.revealTime - 0.5) {
                    if (!s.reveal) sim.emit('echo', { id: s.id });
                    s.reveal = CRAFT.revealTime;
                    s.found = true;
                }
            }
        }
        for (const s of sim.sites) if (s.reveal) s.reveal = Math.max(0, s.reveal - dt);
        for (const [type, target] of updateFraming(c, inp, dt, opts.subjects(sim), opts.searchPitch?.(sim))) {
            if (type === 'shoot') {
                const shot = evaluateShot(c, target, target ? sim.lightFor(target) : 0);
                sim.lastShot = { t: sim.t, id: target ? target.id : null, ...shot };
                sim.emit('shutter', { stars: shot.stars, q: shot.q, id: target ? target.id : null, why: !target && opts.emptyWhy ? opts.emptyWhy(sim) : shotWhy(target, shot, c) });
                if (target && shot.stars > 0) opts.onShot(sim, target, shot);
            } else sim.emit(type);
        }
        // keep the last target for the HUD while framing
        stepHazards(dt);
        stepDisturb();
        if (timeUp() && sim.phase !== 'outcome') sim.finish(false, 'time');
        return sim.phase !== 'outcome';
    };
    return sim;
}

// why a photo is not better: the factor that costs it most
//   'empty' (no life in frame), 'focus', 'dist-near', 'dist-far', 'centre',
//   'angle', 'steady', 'light', or '' for a top shot
export function shotWhy(target, shot, c) {
    if (!target) return 'empty';
    if (c.focus < 1) return 'focus';
    const p = shot.parts || {};
    if (p.inFrame === 0) return 'centre';
    const v = viewOf(c, target);
    const list = [['dist', p.dist], ['centre', p.centre], ['angle', p.angle], ['steady', (p.steady - 0.35) / 0.65], ['light', (p.light - 0.7) / 0.3]];
    let w = '', lo = 0.92;
    for (const [k, x] of list) if (x != null && x < lo) { lo = x; w = k; }
    if (w === 'dist') w = v.dist < target.near ? 'dist-near' : 'dist-far';
    return w;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// compass direction of a point from the centre of the world (north = -z)
export const compassOf = (x, z) => COMPASS[((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
export function placeHint(world, site) {
    const isl = world.islands.reduce((m, q) => Math.hypot(q.x - site.x, q.z - site.z) - q.r < Math.hypot(m.x - site.x, m.z - site.z) - m.r ? q : m);
    const bySize = world.islands.slice().sort((a, b) => b.r - a.r);
    const rank = bySize.indexOf(isl);
    const name = rank === 0 ? 'the big volcano' : rank === bySize.length - 1 ? 'the smallest island' : rank === 1 ? 'the second-largest island' : 'an island';
    const where = site.where === 'pool' ? 'in a hot pool on ' : 'on the shelf of ';
    return `${where}${name}, ${compassOf(isl.x, isl.z)}`;
}

// photo points, hull and penalties -> score
export function missionScore(sim, success, bonus = 0) {
    const photos = sim.entries.reduce((s, e) => s + Math.round(e.q * 250) + e.stars * 50, 0);
    return Math.max(0, photos + (success ? 400 + Math.round(sim.hull * 400) : 0) - sim.penalty + bonus);
}
export const meanStars = (entries) => entries.length ? entries.reduce((s, e) => s + e.stars, 0) / entries.length : 0;

// ---------- bot: dodge warnings ----------
// a safe point away from any debris about to land near the craft, or null
export function dodge(sim, margin = 7) {
    const c = sim.craft;
    let ax = 0, az = 0, any = false;
    for (const d of sim.debris) {
        const left = d.warn - d.t;
        if (left > 2.6) continue;
        const hd = Math.hypot(c.x - d.x, c.z - d.z);
        if (hd < d.r + margin) { const k = (d.r + margin - hd) / (hd || 1); ax += (c.x - d.x) * k; az += (c.z - d.z) * k; any = true; }
    }
    for (const s of sim.strikes || []) {
        if (s.done) continue;
        const hd = Math.hypot(c.x - s.x, c.z - s.z);
        if (hd < HAZ.lightningRadius + 4) { ax += (c.x - s.x) / (hd || 1) * 6; az += (c.z - s.z) / (hd || 1) * 6; any = true; }
    }
    if (!any) return null;
    const m = Math.hypot(ax, az) || 1;
    return { x: c.x + ax / m * 40, z: c.z + az / m * 40 };
}
