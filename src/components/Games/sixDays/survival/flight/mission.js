// Six Days: the shared part of the craft missions (pure logic, no three.js).
// One rule throughout: observe, don't change history. A mission sim holds
// the craft, the hull (survival), energy, the searchlight battery, the photo
// journal of this run, the falling debris and lightning, and the penalties
// for disturbing life. A day's level builds on it (day1a.js, day1b.js).
//
//   sim.step(input, dt)    input: see craft.js
//   sim.phase              level-defined; 'outcome' at the end
//   sim.hull               0..1 (0 = lost)
//   sim.entries            [{ id, title, caption, tag, stars, q }] this run
//   sim.events / drainEvents(), sim.outcome, sim.caption
import { createRng, clamp01 } from '../core.js';
import { createCraft, stepCraft, updateFraming, evaluateShot, viewOf, CRAFT } from './craft.js';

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
    scrapeDamage: 0.04,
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
            sim.hull = clamp01(sim.hull - k);
            sim.emit('hurt', { k, why });
            if (sim.hull <= 0) sim.finish(false, why);
        },
        entry(id) { return sim.entries.find((e) => e.id === id) || null; },
        // record a photo in this run's journal; keeps the best
        record(data, shot) {
            let e = sim.entry(data.id);
            const isNew = !e;
            if (!e) { e = { ...data, stars: 0, q: 0, time: sim.t }; sim.entries.push(e); }
            const better = shot.q > e.q;
            if (better) { e.q = shot.q; e.stars = Math.max(e.stars, shot.stars); }
            sim.emit('entry', { id: e.id, isNew, better, stars: shot.stars, q: shot.q, title: e.title });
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
        const aimed = rng() < opts.aimed(sim);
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
            if (sim.sites.every((s) => Math.hypot(s.x - x, s.z - z) > s.r + 20)) break;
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
        if (sim.debrisCd <= 0) { spawnDebris(); sim.debrisCd = opts.debrisEvery(sim) * rng.range(0.7, 1.3); }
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
        // lightning: a flicker, then a strike
        if (opts.lightning) {
            sim.strikeCd -= dt;
            if (sim.strikeCd <= 0) {
                sim.strikeCd = rng.range(...opts.lightning);
                const near = rng() < 0.3;
                const a = rng() * Math.PI * 2, d = near ? rng.range(2, 14) : rng.range(25, 110);
                const x = c.x + Math.cos(a) * d + Math.sin(c.yaw) * c.speed * HAZ.lightningWarn, z = c.z + Math.sin(a) * d - Math.cos(c.yaw) * c.speed * HAZ.lightningWarn;
                sim.strikes.push({ id: sim.nextId++, x, z, y: Math.max(0, world.height(x, z)), t: 0, warn: HAZ.lightningWarn });
                sim.emit('lightningWarn', { x, z, near });
            }
            for (const s of sim.strikes) {
                s.t += dt;
                if (s.done || s.t < s.warn) continue;
                s.done = true;
                const hd = Math.hypot(c.x - s.x, c.z - s.z);
                sim.emit('lightning', { x: s.x, y: s.y, z: s.z, near: Math.max(0, 1 - hd / 60) });
                if (hd < HAZ.lightningRadius && c.y > -0.5) sim.hurt(HAZ.lightningDamage, 'lightning');
            }
            sim.strikes = sim.strikes.filter((s) => s.t < s.warn + 0.4);
        }
        // hot plumes over vents
        for (const p of sim.plumes) {
            if (Math.hypot(c.x - p.x, c.z - p.z) < p.r && c.y > p.y && c.y < p.y + p.h) {
                sim.hurt(HAZ.plumeDamage * dt, 'heat');
                if (sim.t - (p.lastT || -9) > 0.6) { p.lastT = sim.t; sim.emit('plume'); }
            }
        }
    }

    // ---------- observe, don't change: disturbing life ----------
    function stepDisturb() {
        const c = sim.craft;
        for (const s of sim.sites) {
            if (s.gone) continue;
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

    sim.stepBase = (inp, dt) => {
        if (sim.phase === 'outcome') return false;
        sim.t += dt; sim.phaseT += dt;
        const c = sim.craft;
        for (const [type, data] of stepCraft(c, inp, dt, world, { ceiling: opts.ceiling ? opts.ceiling(sim) : 80 })) {
            if (type === 'scrape') sim.hurt(HAZ.scrapeDamage, 'terrain');
            sim.emit(type, data);
        }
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
        for (const [type, target] of updateFraming(c, inp, dt, opts.subjects(sim))) {
            if (type === 'shoot') {
                const shot = evaluateShot(c, target, target ? sim.lightFor(target) : 0);
                sim.lastShot = { t: sim.t, id: target ? target.id : null, ...shot };
                sim.emit('shutter', { stars: shot.stars, q: shot.q, id: target ? target.id : null });
                if (target && shot.stars > 0) opts.onShot(sim, target, shot);
            } else sim.emit(type);
        }
        // keep the last target for the HUD while framing
        stepHazards(dt);
        stepDisturb();
        if (opts.timeLimit && sim.t >= opts.timeLimit && sim.phase !== 'outcome') sim.finish(false, 'time');
        return sim.phase !== 'outcome';
    };
    return sim;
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
