// Day 5, "Swarms in the waters, flying creatures" (pure logic, no three.js).
// Mesozoic. Flourish A (sea): a marine reptile eats fish swarms (action =
// dash bite) while great sea monsters (tanninim) patrol. Then you take to
// the air as a pterosaur. Flourish B (air): hold the action to dive and skim
// fish from the surface, ride updrafts to rest.
// Crisis, the asteroid (K-Pg): a flash on the eastern horizon, then a burning
// front sweeps west with falling debris. Fly west to the cliffs and find the
// shelter under an overhang (subtle cues only); survive until the front passes.
//
// World: x from the coast (west, X_COAST) to the open sea (east); z north-south.
import { createLevelBase, createRng, clamp, clamp01, dist2 } from './core.js';

export const DAY5 = {
    xCoast: -80,
    xEast: 90,
    zHalf: 55,
    seaEnd: 75, // seconds of the sea stage
    toAir: 3, // seconds of the transition
    schools: 8,
    fishPerSchool: 26,
    growthPerFish: 1 / 380,
    // sea
    swim: 7,
    dash: 19,
    dashTime: 0.32,
    dashCooldown: 1,
    hunger: 0.015,
    fishHeal: 0.012,
    predators: 2,
    predPatrol: 4,
    predChase: 6.2,
    predSight: 15,
    predHit: 0.25,
    // air
    fly: 9,
    diveRate: 1.7,
    climbRate: 0.85,
    flightDrain: 0.016,
    climbDrain: 0.02,
    updraftHeal: 0.09,
    updrafts: 3,
    // crisis
    frontStart: 100,
    frontSpeed: 3.2,
    frontBurn: 0.9,
    debrisEvery: 0.55,
    debrisTelegraph: 1.5,
    debrisRadius: 2.6,
    debrisHit: 0.17,
    shelterRadius: 5,
};

const CAPTIONS = {
    flourish: 'You are a marine reptile. Eat the fish swarms (action: dash bite). Keep away from the great sea monsters.',
    crisisWarning: 'A flash on the eastern horizon: an asteroid has struck. Fly west to the cliffs and look for shelter.',
    crisis: 'The burning front is coming from the east. Find the shelter under the cliffs; dodge the falling debris.',
    survived: 'You found shelter; the front has passed.',
    lost: 'You did not survive.',
};
const AIR_CAPTION = 'Now a pterosaur over the same sea. Hold the action to dive and skim fish; rest in the updrafts.';
const TO_AIR_CAPTION = 'You take to the air...';

export function createDay5Sim(seed = 1) {
    const C = DAY5;
    const rng = createRng(seed);
    const sim = createLevelBase({ flourish: 150, crisisWarning: 8, crisis: 90 }, CAPTIONS);
    sim.stage = 'sea'; // 'sea' | 'toAir' | 'air'
    sim.stageT = 0;
    const me = { x: 40, z: 0, vx: 0, vz: 0, heading: Math.PI, h: 0, dashT: 0, dashCd: 0, invuln: 0, sheltered: false, skimming: false, inUpdraft: false };
    sim.player = me;
    sim.shelter = { x: C.xCoast + 2, z: rng.range(-40, 40), r: C.shelterRadius };
    sim.front = { x: C.frontStart, active: false };
    sim.impact = 0; // seconds since the flash, -1 before
    sim.impactAt = -1;
    sim.debris = [];
    sim.threat = 0;
    sim.gauge = null;
    sim.fishEaten = 0;
    sim.crisisLeft = null; // seconds until the front passes the cliffs
    let debrisTimer = 0;
    let prevAction = false;

    const inSea = (x, z, m = 6) => x > C.xCoast + 12 + m && x < C.xEast - m && Math.abs(z) < C.zHalf - m;
    function placeSchool(s, avoidX, avoidZ) {
        for (let k = 0; k < 30; k++) {
            s.x = rng.range(C.xCoast + 20, C.xEast - 10);
            s.z = rng.range(-C.zHalf + 8, C.zHalf - 8);
            if (dist2(s.x, s.z, avoidX, avoidZ) > 22 * 22) break;
        }
        s.count = C.fishPerSchool;
        const a = rng() * Math.PI * 2;
        s.vx = Math.cos(a) * 1.5; s.vz = Math.sin(a) * 1.5;
        s.wander = rng() * 100;
        s.bitten = 0;
        return s;
    }
    sim.schools = [];
    for (let i = 0; i < C.schools; i++) {
        const s = placeSchool({ id: i }, me.x, me.z);
        if (i === 0) { s.x = me.x - 12; s.z = me.z + 4; } // a first meal in sight
        sim.schools.push(s);
    }
    const schoolR = (s) => 1.4 + 2.2 * Math.sqrt(s.count / C.fishPerSchool);

    sim.predators = [];
    for (let i = 0; i < C.predators; i++) {
        const way = [];
        // they start well away from you
        const cx = rng.range(-35, 0), cz = (i % 2 ? 1 : -1) * rng.range(15, 30);
        for (let k = 0; k < 4; k++) way.push([clamp(cx + rng.range(-28, 28), C.xCoast + 24, C.xEast - 10), clamp(cz + rng.range(-25, 25), -C.zHalf + 8, C.zHalf - 8)]);
        sim.predators.push({ x: way[0][0], z: way[0][1], heading: 0, way, wi: 1, chasing: false, stun: 0, speed: 0 });
    }
    sim.updrafts = [];
    for (let i = 0; i < C.updrafts; i++) {
        const nearCoast = i === 0;
        sim.updrafts.push({
            x: nearCoast ? C.xCoast + 16 : rng.range(-30, 70),
            z: nearCoast ? rng.range(-35, 35) : rng.range(-40, 40),
            r: 5.5, phase: rng() * 6,
        });
    }

    function steer(input, dt, speed, accel) {
        let mx = input.mx || 0, mz = -(input.my || 0);
        const m = Math.hypot(mx, mz);
        if (m > 1) { mx /= m; mz /= m; }
        const k = 1 - Math.exp(-accel * dt);
        me.vx += (mx * speed - me.vx) * k;
        me.vz += (mz * speed - me.vz) * k;
        me.x += me.vx * dt; me.z += me.vz * dt;
        const sp = Math.hypot(me.vx, me.vz);
        if (sp > 0.5) me.heading = Math.atan2(me.vz, me.vx);
        // bounds: open sea to the east, cliffs to the west
        const xMin = sim.stage === 'sea' ? C.xCoast + 14 : C.xCoast + 1.5;
        if (me.x < xMin) { me.x = xMin; me.vx = Math.max(0, me.vx); }
        if (me.x > C.xEast) { me.x = C.xEast; me.vx = Math.min(0, me.vx); }
        if (Math.abs(me.z) > C.zHalf) { me.z = Math.sign(me.z) * C.zHalf; me.vz = 0; }
    }

    function eat(s, n) {
        const k = Math.min(n, s.count);
        if (k <= 0) return 0;
        s.count -= k;
        sim.fishEaten += k;
        sim.grow(k * C.growthPerFish);
        sim.heal(k * C.fishHeal);
        return k;
    }

    function updateSchools(dt) {
        for (const s of sim.schools) {
            s.wander += dt * 0.4;
            let ax = Math.cos(s.wander * 1.3 + s.id) * 0.8, az = Math.sin(s.wander + s.id * 2) * 0.8;
            // flee the hunter a little (slower than it)
            const d = Math.sqrt(dist2(s.x, s.z, me.x, me.z));
            if (d < 9 && d > 0.01) { ax += (s.x - me.x) / d * 3; az += (s.z - me.z) / d * 3; }
            s.vx += (ax - s.vx) * dt * 1.5; s.vz += (az - s.vz) * dt * 1.5;
            s.x += s.vx * dt; s.z += s.vz * dt;
            if (!inSea(s.x, s.z, 0)) { s.vx = -s.vx; s.vz = -s.vz; s.x = clamp(s.x, C.xCoast + 13, C.xEast - 1); s.z = clamp(s.z, -C.zHalf + 1, C.zHalf - 1); }
            s.bitten = Math.max(0, s.bitten - dt);
            if (s.count < 5 && d > 20) placeSchool(s, me.x, me.z);
            s.r = schoolR(s);
        }
    }

    function sea(input, dt) {
        updateSchools(dt);
        me.dashCd -= dt;
        if (input.action && !prevAction && me.dashCd <= 0) {
            me.dashT = C.dashTime; me.dashCd = C.dashCooldown;
            sim.emit('dash');
        }
        const dashing = me.dashT > 0;
        me.dashT -= dt;
        if (dashing) {
            const sp = Math.hypot(me.vx, me.vz);
            let dx = input.mx || 0, dz = -(input.my || 0);
            if (Math.hypot(dx, dz) < 0.1) { dx = Math.cos(me.heading); dz = Math.sin(me.heading); }
            const m = Math.hypot(dx, dz);
            const v = Math.max(sp, C.dash);
            me.vx = dx / m * v; me.vz = dz / m * v;
            me.x += me.vx * dt; me.z += me.vz * dt;
            steer({ mx: 0, my: 0 }, 0, 0, 0);
        } else steer(input, dt, C.swim, 4);
        // feeding: nibble when close, a big bite on a dash
        for (const s of sim.schools) {
            const d = Math.sqrt(dist2(s.x, s.z, me.x, me.z));
            if (d < s.r + 1.3) {
                if (dashing && s.bitten <= 0) { const k = eat(s, 7); if (k) { s.bitten = 0.6; sim.emit('bite', { x: s.x, z: s.z, n: k }); } }
                else if (Math.floor(sim.t * 2.5) !== Math.floor((sim.t - dt) * 2.5)) { if (eat(s, 1)) sim.emit('eat', { x: s.x, z: s.z }); }
            }
        }
        sim.hurt(C.hunger * dt);
        // the great sea monsters
        me.invuln -= dt;
        for (const p of sim.predators) {
            p.stun -= dt;
            const d = Math.sqrt(dist2(p.x, p.z, me.x, me.z));
            if (!p.chasing && d < C.predSight && p.stun <= 0) { p.chasing = true; sim.emit('chase'); }
            if (p.chasing && (d > C.predSight + 9 || p.stun > 0)) p.chasing = false;
            let tx, tz, sp;
            if (p.chasing) { tx = me.x; tz = me.z; sp = C.predChase; } else {
                const w = p.way[p.wi]; tx = w[0]; tz = w[1]; sp = p.stun > 0 ? C.predPatrol * 1.3 : C.predPatrol;
                if (dist2(p.x, p.z, tx, tz) < 9) p.wi = (p.wi + 1) % p.way.length;
            }
            const want = Math.atan2(tz - p.z, tx - p.x);
            let da = want - p.heading;
            da = Math.atan2(Math.sin(da), Math.cos(da));
            p.heading += clamp(da, -1.6 * dt, 1.6 * dt);
            p.speed += (sp - p.speed) * Math.min(1, dt * 2);
            p.x += Math.cos(p.heading) * p.speed * dt; p.z += Math.sin(p.heading) * p.speed * dt;
            if (d < 2.8 && me.invuln <= 0 && p.stun <= 0) {
                sim.hurt(C.predHit);
                me.invuln = 1.5; p.stun = 3; p.chasing = false;
                p.heading += Math.PI * 0.8;
                const k = 14 / Math.max(d, 0.5);
                me.vx += (me.x - p.x) * k; me.vz += (me.z - p.z) * k;
                sim.emit('hit', { x: me.x, z: me.z });
            }
        }
    }

    function air(input, dt, crisis) {
        if (!crisis) updateSchools(dt);
        steer(input, dt, C.fly, 2.6);
        me.inUpdraft = false;
        for (const u of sim.updrafts) if (dist2(u.x, u.z, me.x, me.z) < u.r * u.r) me.inUpdraft = true;
        const climbing = !input.action;
        me.h = clamp01(me.h + (input.action ? -C.diveRate : (me.inUpdraft ? 1.6 : C.climbRate)) * dt);
        // perched in the shelter: stay down until you fly out of it
        if (me.sheltered && dist2(me.x, me.z, sim.shelter.x, sim.shelter.z) < sim.shelter.r * sim.shelter.r) me.h = 0;
        me.skimming = me.h < 0.14;
        if (me.inUpdraft) {
            if (sim.phase !== 'crisis') sim.heal(C.updraftHeal * dt);
            if (Math.floor(sim.t) !== Math.floor(sim.t - dt)) sim.emit('updraft');
        } else if (!crisis) sim.hurt((C.flightDrain + (climbing && me.h < 1 ? C.climbDrain : 0)) * dt);
        if (me.skimming && !crisis) {
            for (const s of sim.schools) {
                if (dist2(s.x, s.z, me.x, me.z) < (s.r + 1.6) ** 2 && Math.floor(sim.t * 5) !== Math.floor((sim.t - dt) * 5)) {
                    if (eat(s, 1)) sim.emit('catch', { x: me.x, z: me.z });
                }
            }
        }
        if (me.h <= 0 && !me.sheltered && Math.floor(sim.t * 3) !== Math.floor((sim.t - dt) * 3)) { sim.hurt(0.02); sim.emit('splash', { x: me.x, z: me.z }); }
    }

    function crisis(dt, warning) {
        if (warning) {
            if (sim.impactAt < 0) { sim.impactAt = sim.t; sim.emit('impact'); }
            sim.impact = sim.t - sim.impactAt;
            sim.threat = 0;
            return;
        }
        sim.impact = sim.t - sim.impactAt;
        const f = sim.front;
        if (!f.active) { f.active = true; sim.emit('front'); }
        f.x -= C.frontSpeed * dt;
        sim.crisisLeft = Math.max(0, (f.x - (C.xCoast - 4)) / C.frontSpeed);
        const sh = sim.shelter;
        const wasSheltered = me.sheltered;
        me.sheltered = dist2(me.x, me.z, sh.x, sh.z) < sh.r * sh.r && me.h < 0.5;
        if (me.sheltered && !wasSheltered) sim.emit('shelter');
        if (me.sheltered) sim.heal(0.05 * dt);
        sim.threat = clamp01(1 - (f.x - me.x) / 40);
        if (!me.sheltered && me.x > f.x - 1) {
            sim.hurt(C.frontBurn * dt);
            if (Math.floor(sim.t * 3) !== Math.floor((sim.t - dt) * 3)) sim.emit('burn');
        }
        // falling debris: a shadow, then the strike
        debrisTimer -= dt;
        if (debrisTimer <= 0 && f.x > C.xCoast + 4) {
            debrisTimer = C.debrisEvery;
            const a = rng() * Math.PI * 2, r = rng.range(0, 7);
            const x = me.x + me.vx * 1.3 + Math.cos(a) * r, z = me.z + me.vz * 1.3 + Math.sin(a) * r;
            // the shelter's mouth stays clear
            if (dist2(x, z, sh.x, sh.z) > (sh.r + 2) ** 2) sim.debris.push({ x, z, t: 0 });
        }
        for (let i = sim.debris.length - 1; i >= 0; i--) {
            const d = sim.debris[i];
            d.t += dt;
            if (d.t >= C.debrisTelegraph && d.t - dt < C.debrisTelegraph) {
                const hit = dist2(d.x, d.z, me.x, me.z) < C.debrisRadius * C.debrisRadius && !me.sheltered && me.h < 0.85;
                sim.emit('debris', { x: d.x, z: d.z, hit });
                if (hit) sim.hurt(C.debrisHit);
            }
            if (d.t > C.debrisTelegraph + 0.8) sim.debris.splice(i, 1);
        }
        // the front has passed the cliffs: it is over
        if (f.x < C.xCoast - 4) sim.endCrisis();
    }

    sim.step = (input, dt) => {
        if (!sim.tick(dt)) { prevAction = !!input.action; return; }
        sim.stageT += dt;
        if (sim.phase === 'flourish') {
            if (sim.stage === 'sea' && sim.t >= C.seaEnd) {
                sim.stage = 'toAir'; sim.stageT = 0; sim.caption = TO_AIR_CAPTION; sim.emit('toAir');
                me.dashT = 0;
            } else if (sim.stage === 'toAir' && sim.stageT >= C.toAir) {
                sim.stage = 'air'; sim.stageT = 0; sim.caption = AIR_CAPTION; me.h = 1; sim.emit('stage');
                sim.survival = Math.max(sim.survival, 0.7); // a new creature, rested
            }
            if (sim.stage === 'sea') sea(input, dt);
            else if (sim.stage === 'toAir') { me.h = clamp01(sim.stageT / C.toAir); me.vx *= 0.98; me.vz *= 0.98; me.x += me.vx * dt; me.z += me.vz * dt; }
            else air(input, dt, false);
        } else {
            air(input, dt, true);
            crisis(dt, sim.phase === 'crisisWarning');
        }
        sim.gauge = sim.stage === 'air' ? { label: 'Height', value: 1 - me.h, lo: 0.86, hi: 1, down: true } : null;
        prevAction = !!input.action;
    };
    return sim;
}

// A simple scripted player. Sea: chase the richest near swarm, dash into
// it, swerve from predators. Air: skim swarms, rest in updrafts when tired.
// Crisis: head for the shelter (the bot knows where it is), dodge debris.
export function day5Bot(sim) {
    const me = sim.player;
    let mx = 0, mz = 0, action = false;
    const toward = (x, z, w = 1) => { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.01) { mx += dx / d * w; mz += dz / d * w; } return d; };
    const bestSchool = () => {
        let best = null, bv = -1;
        for (const s of sim.schools) {
            if (s.count < 3) continue;
            let v = s.count / (Math.hypot(s.x - me.x, s.z - me.z) + 8);
            for (const p of sim.predators) if (Math.hypot(p.x - s.x, p.z - s.z) < 12) v *= 0.2;
            if (v > bv) { bv = v; best = s; }
        }
        return best;
    };
    if (sim.phase === 'flourish' && sim.stage === 'sea') {
        const s = bestSchool();
        if (s) { const d = toward(s.x, s.z); action = d < s.r + 4 && me.dashCd <= 0 && (sim.t * 60 | 0) % 2 === 0; }
        for (const p of sim.predators) {
            const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
            if (d < 14 && d > 0.01) { const w = 3 * (14 - d) / 14; mx += dx / d * w; mz += dz / d * w; }
        }
        // keep off the edges
        if (me.x > DAY5.xEast - 8) mx -= 1;
        if (Math.abs(me.z) > DAY5.zHalf - 8) mz -= Math.sign(me.z);
    } else if (sim.phase === 'flourish') {
        const tired = sim.survival < 0.45;
        if (tired || me.inUpdraft && sim.survival < 0.8) {
            let u = sim.updrafts[0], bd = 1e9;
            for (const x of sim.updrafts) { const d = Math.hypot(x.x - me.x, x.z - me.z); if (d < bd) { bd = d; u = x; } }
            toward(u.x, u.z, bd > 2 ? 1 : bd / 2);
        } else {
            const s = bestSchool();
            if (s) { const d = toward(s.x, s.z); action = d < s.r + 3 && me.h > 0.03; }
        }
    } else {
        const sh = sim.shelter;
        const d = toward(sh.x, sh.z, 1);
        action = d < 10;
        for (const b of sim.debris) {
            const dx = me.x - b.x, dz = me.z - b.z, dd = Math.hypot(dx, dz);
            if (dd < 4 && dd > 0.01 && d > 6) { mx += dx / dd * 1.5; mz += dz / dd * 1.5; }
        }
    }
    return { mx, my: -mz, action };
}
