// Day 1, one continuous level (pure logic, no three.js): from the dark
// waters, through the Great Clearing, to the first sunlight.
//   explore   dark, hazy early Earth under bombardment: find and photograph
//             the vent life (day1a.js); sonar finds it, the lamp lights it.
//   clearing  the Great Clearing Event, lived in place (DAY1.clearTime s):
//             sim.dawn goes 0 -> 1; the haze breaks, rain washes it out,
//             light rises. The view blends dark into light from sim.dawn.
//   light     the preprint's hypothesis (day1b.js): photograph the surface
//             colonies reacting to the light;
//   crisis    then which colonies retreat and last, and which bleach out;
//   sun       climb through a break in the clouds and photograph the Sun;
//   portal    a time portal opens above the clouds: fly through it.
// The craft heats up in direct sun after the clearing: cool off in cloud
// shadow or the water. Observe, don't change history.
import { createRng, clamp01 } from './core.js';
import { createWorld, placeSites } from './flight/world.js';
import { createMissionBase, missionScore, meanStars, dodge } from './flight/mission.js';
import { flyTo, fwdX, fwdZ } from './flight/craft.js';
import { SPECIES_1A, DAY1A, guidedStart, photoBot, avoidTerrain, slotsOf } from './day1a.js';
import { COLONIES_1B, CAPTIONS_1B, DAY1B } from './day1b.js';

export const DAY1 = {
    clearTime: 42, // seconds of the Great Clearing
    portalRadius: 7,
    portalAhead: 110, // the last portal opens this far ahead of the craft
};

const CAPTIONS = {
    explore: 'Find and photograph the vent life in the dark. Observe, don\'t change history: do not touch it.',
    clearing: 'The Great Clearing: the haze is breaking up and light is reaching the waters (the preprint\'s hypothesis). Keep flying.',
    light: 'The haze has broken: light reaches the waters (the preprint\'s hypothesis). Photograph the surface life reacting to it.',
    crisis: 'Adaptation crisis of near-surface life (hypothesis): photograph which colonies retreat and last, and which bleach out.',
    sun: 'Climb through the breaking clouds and photograph the Sun.',
    portal: 'The first photo of the Sun is in the Field Journal. A time portal opened above the clouds: fly through it.',
    survived: 'Through the portal with the Field Journal safe: from the dark waters to the first sunlight.',
    lost: 'All three crafts were lost.',
    timeout: 'The time window closed.',
};

const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const isDark = (sim) => sim.phase === 'explore' || sim.phase === 'clearing' || (sim.phase === 'outcome' && sim.dawn < 1);

export function createDay1Sim(seed = 1) {
    const world = createWorld(seed);
    const rng = createRng(seed * 31 + 7);
    const shelf = SPECIES_1A.filter((s) => s.where === 'shelf');
    const pool = SPECIES_1A.filter((s) => s.where === 'pool');
    const spots = placeSites(world, rng, { shelf: shelf.length, pools: pool.length, shore: COLONIES_1B.length, minGap: 26 });
    const of = (w) => spots.filter((s) => s.where === w);
    const sunAz = rng() * Math.PI * 2;
    const sun = { yaw: sunAz, elev: DAY1B.sunElev, dx: Math.sin(sunAz) * Math.cos(DAY1B.sunElev), dy: Math.sin(DAY1B.sunElev), dz: -Math.cos(sunAz) * Math.cos(DAY1B.sunElev) };
    let lightT0 = null; // when the clearing began
    let litT0 = null; // when the light part began

    const sim = createMissionBase(seed, world, {
        phase0: 'explore',
        captions: CAPTIONS,
        start: [0, 16, 0, rng() * Math.PI * 2],
        debrisFirst: 7,
        debrisEvery: (s) => {
            const dark = 7.5 - 2.5 * Math.min(1, s.t / 180);
            if (s.phase === 'explore') return dark;
            if (s.phase === 'portal') return 6;
            return dark + (13 - dark) * smooth(s.dawn);
        },
        aimed: (s) => s.phase === 'explore' ? 0.3 : 0.22,
        // lightning: frequent in the dark, rarer in the light
        get lightning() { return [4 + 4 * sim.dawn, 10 + 6 * sim.dawn]; },
        // the dark: a gentle push down above 100; the light: the cloud deck
        // holds you down until the break opens
        ceiling: (s) => isDark(s) ? 100 : (s.gap && Math.hypot(s.craft.x - s.gap.x, s.craft.z - s.gap.z) < s.gap.r) || s.craft.y > DAY1B.cloudBase ? 130 : DAY1B.cloudBase - 8,
        // above this the dark haze is thick and the bombardment finds you;
        // the danger lifts with the clearing
        get safeAlt() { return isDark(sim) ? 55 + 70 * smooth(sim.dawn * 1.5) : 0; },
        needsLamp: true,
        timeLimit: () => (lightT0 == null ? DAY1A.timeLimit : lightT0 + DAY1.clearTime + DAY1B.timeLimit),
        // daylight rises with the clearing
        ambient: (s, site) => Math.max(site.where === 'pool' ? 0.35 : 0, smooth(s.dawn)),
        // Keep looking up while the player turns toward the Sun.
        searchPitch: (s) => s.phase === 'sun' && s.craft.y > DAY1B.cloudBase ? sun.elev : undefined,
        subjects(s) {
            if (s.phase === 'sun') {
                const c = s.craft;
                // a target from the cloud deck up, where the Sun marker shows (view1.js)
                return c.y > DAY1B.cloudBase ? [{ id: 'sun', x: c.x + sun.dx * 4000, y: c.y + sun.dy * 4000, z: c.z + sun.dz * 4000, near: 0, far: 1e7, elevOk: false }] : [];
            }
            return isDark(s) ? s.sites : s.allSites;
        },
        // an empty frame in the Sun phase: say what is missing
        emptyWhy: (s) => s.phase !== 'sun' ? 'empty' : s.craft.y > DAY1B.cloudBase ? 'sun-turn' : 'sun-climb',
        onShot(s, site, shot) {
            if (site.id === 'sun') {
                s.record({ id: 'sun', title: 'The Sun, first light', caption: CAPTIONS_1B.sun, tag: 'hypothesis', kind: 'sun', color: '#fff3c0', day: 1, level: 'day1b' }, shot);
                s.emit('sunPhoto');
                openPortal();
                return;
            }
            if (site.set === 'vent') {
                s.record({ id: site.id, title: site.title, caption: site.caption, tag: 'stylized', kind: site.kind, color: site.color, day: 1, level: 'day1a' }, shot);
                if (s.phase === 'explore' && ventEntries().length >= DAY1A.need) startClearing();
                return;
            }
            if (s.phase === 'crisis' && site.fate >= 0.5) {
                const tag = site.survives ? 'survivor' : 'lost';
                s.record({ id: site.id + ':fate', title: site.title, caption: CAPTIONS_1B[tag], tag, kind: 'colony', color: site.color, day: 1, level: 'day1b' }, shot);
            } else {
                s.record({ id: site.id, title: site.title, caption: CAPTIONS_1B.react, tag: 'reacting to light', kind: 'colony', color: site.color, day: 1, level: 'day1b' }, shot);
            }
        },
        rate(s, success) {
            const n = s.entries.length, ms = meanStars(s.entries);
            const stars = !success ? 0 : 1 + (n >= 15 && ms >= 2 ? 1 : 0) + (n >= 18 && ms >= 2.4 && s.hull >= 0.4 && s.disturbs === 0 ? 1 : 0);
            return { stars, score: missionScore(s, success), found: n, of: s.species, mean: ms };
        },
    });

    // ---------- the life: vents (dark) and shore colonies (light) ----------
    const vents = [], colonies = [];
    const ventPairs = [...shelf.map((sp, i) => [sp, of('shelf')[i]]), ...pool.map((sp, i) => [sp, of('pool')[i]])].filter(([, p]) => p);
    for (const [sp, p] of ventPairs) {
        const r = sp.where === 'pool' ? 4.2 : sp.kind === 'chimney' ? 5 : sp.kind === 'streamers' ? 5.5 : 6.5;
        vents.push({ ...sp, set: 'vent', level: 'day1a', x: p.x, y: p.y, z: p.z, r, near: 7, far: sp.where === 'pool' ? 20 : 24, island: p.island, seed: Math.floor(rng() * 1e6) });
        if (sp.kind === 'chimney') sim.plumes.push({ x: p.x, y: p.y, z: p.z, r: 3.2, h: 26 });
    }
    // the deeper half of the colonies can draw back and lasts (hypothesis scene)
    const shore = of('shore');
    const byDepth = [...shore].sort((a, b) => a.y - b.y);
    COLONIES_1B.forEach((sp, i) => {
        const p = shore[i];
        if (!p) return;
        const survives = byDepth.indexOf(p) < Math.ceil(shore.length / 2);
        colonies.push({ ...sp, kind: 'colony', set: 'colony', level: 'day1b', beaconTint: 0xfff0c0, x: p.x, y: p.y, z: p.z, r: 6, near: 7, far: 24, found: true, survives, fate: 0, react: 0, fateAt: rng() * DAY1B.fateStagger, island: p.island, seed: Math.floor(rng() * 1e6) });
    });
    // extra smoking vents on the shelves: hazards, no life to photograph
    for (let i = 0; i < 4; i++) {
        const isl = world.islands[i % world.islands.length];
        const a = rng() * Math.PI * 2, k = rng.range(1.1, 1.6);
        const x = isl.x + Math.cos(a) * isl.r * k, z = isl.z + Math.sin(a) * isl.r * k;
        if ([...vents, ...colonies].some((s) => Math.hypot(s.x - x, s.z - z) < 16)) continue;
        sim.plumes.push({ x, y: world.height(x, z), z, r: 3.2, h: 26, bare: true });
    }
    for (const st of vents) st.hint = sim.hintFor(st);
    for (const st of colonies) st.hint = sim.hintFor(st).replace('on the shelf of ', 'on the shore of ');
    sim.sites = vents;
    sim.allSites = [...vents, ...colonies];
    sim.colonies = colonies;
    // the guided start: begin over open water, facing a nearby vent field
    guidedStart(sim, world, vents.find((q) => q.kind === 'chimney') || vents[0]);

    sim.sun = sun;
    sim.portal = null;
    sim.need = DAY1A.need;
    sim.species = vents.length + colonies.length * 2 + 1;
    sim.dawn = 0; // the clearing, 0 (dark) .. 1 (light)
    sim.clear = 0; // after the clearing: how far the clouds keep thinning, 0..1
    sim.sunlight = 0; // 0..1, how much direct light reaches the surface
    sim.rain = 0; // 0..1
    sim.heat = null; // the heat meter shows from the light part on
    sim.inShade = false;
    sim.gust = null;
    sim.gustCd = rng.range(8, 12);
    sim.lightNeeded = true;
    sim.clouds = [];
    for (let i = 0; i < DAY1B.clouds; i++) {
        const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 260;
        sim.clouds.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r0: rng.range(26, 46), r: 0 });
    }
    sim.wind = { x: Math.cos(sunAz + 1.3) * 2.6, z: Math.sin(sunAz + 1.3) * 2.6 };
    sim.gap = null;
    sim.shadeAt = (x, z) => sim.dawn > 0.5 && sim.clouds.some((k) => Math.hypot(k.x - x, k.z - z) < k.r);
    const ventEntries = () => sim.entries.filter((e) => e.level === 'day1a');

    // the HUD's mission counter: the current objective spelled out
    sim.objective = () => {
        const base = { total: sim.entries.length, of: sim.species };
        if (sim.phase === 'portal' || sim.phase === 'outcome' && sim.portal) {
            const c = sim.craft, p = sim.portal;
            return { ...base, state: 'portal', title: 'Portal open: follow the portal marker', dist: p ? Math.round(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)) : 0, have: 1, need: 1, slots: [] };
        }
        if (isDark(sim)) {
            const ve = ventEntries();
            const title = sim.phase === 'clearing' ? 'The Great Clearing: the haze is breaking' : 'Photograph the vent life';
            return { ...base, state: 'collect', title, have: Math.min(ve.length, DAY1A.need), need: DAY1A.need, slots: slotsOf(ve.slice(0, DAY1A.need)) };
        }
        const reacts = sim.entries.filter((e) => e.tag === 'reacting to light');
        const fates = sim.entries.filter((e) => e.tag === 'survivor' || e.tag === 'lost');
        if (sim.phase === 'light') return { ...base, state: 'collect', title: 'Photograph colonies reacting to the light', have: Math.min(reacts.length, DAY1B.react), need: DAY1B.react, slots: slotsOf(reacts.slice(0, DAY1B.react)) };
        if (sim.phase === 'crisis') {
            const both = fates.some((e) => e.tag === 'survivor') && fates.some((e) => e.tag === 'lost');
            return { ...base, state: 'collect', title: both || fates.length < DAY1B.fates ? 'Record the colonies\' fates: survivors and lost' : 'Record the colonies\' fates: need a survivor and a lost one', have: Math.min(fates.length, DAY1B.fates), need: DAY1B.fates, slots: slotsOf(fates.slice(0, DAY1B.fates)) };
        }
        const c = sim.craft, g = sim.gap;
        const sunShot = sim.entry('sun');
        return { ...base, state: 'sun', title: c.y > DAY1B.cloudBase ? 'Above the clouds: frame the Sun and shoot' : 'Climb through the break in the clouds to the Sun', have: sunShot ? 1 : 0, need: 1, slots: sunShot ? slotsOf([sunShot]) : [], dist: g ? Math.round(Math.hypot(g.x - c.x, g.z - c.z)) : 0 };
    };

    function startClearing() {
        lightT0 = sim.t;
        sim.setPhase('clearing');
        sim.debrisCd = Math.max(sim.debrisCd, 5);
    }
    function startLight() {
        litT0 = sim.t;
        sim.dawn = 1;
        sim.sites = colonies;
        sim.lightNeeded = false;
        sim.heat = 0;
        sim.setPhase('light');
    }
    function openGap() {
        // the clouds break first some way off, toward the Sun
        const c = sim.craft;
        let x = c.x + Math.sin(sun.yaw) * 120, z = c.z - Math.cos(sun.yaw) * 120;
        const r = Math.hypot(x, z);
        if (r > 240) { x *= 240 / r; z *= 240 / r; }
        sim.gap = { x, z, r: DAY1B.gapRadius, t: 0 };
        sim.setPhase('sun');
    }
    function openPortal() {
        // above the clouds, ahead of the craft
        const c = sim.craft;
        let x = c.x + fwdX(c.yaw) * DAY1.portalAhead, z = c.z + fwdZ(c.yaw) * DAY1.portalAhead;
        const r = Math.hypot(x, z);
        if (r > world.radius - 20) { x *= (world.radius - 20) / r; z *= (world.radius - 20) / r; }
        sim.portal = { x, y: Math.max(DAY1B.cloudBase + 14, Math.min(120, c.y)), z, t: 0 };
        sim.setPhase('portal');
        sim.debrisCd = 3;
    }

    // for checks and the dev console: start the clearing now
    sim.startClearing = () => { if (sim.phase === 'explore') startClearing(); };

    let wasDead = false;
    sim.step = (inp, dt) => {
        if (!sim.stepBase(inp, dt)) return;
        const c = sim.craft;
        // a rewarped craft arrives cool
        if (wasDead && !sim.dead && sim.heat != null) sim.heat = 0;
        wasDead = !!sim.dead;
        // the Great Clearing: dark into light, in place
        if (sim.phase === 'clearing') {
            sim.dawn = clamp01((sim.t - lightT0) / DAY1.clearTime);
            if (sim.dawn >= 1) startLight();
        }
        const d = smooth(sim.dawn);
        sim.clear = litT0 == null ? 0 : clamp01((sim.t - litT0) / 300);
        // rain washes the haze out: it arrives with the clearing, thins after
        sim.rain = smooth(sim.dawn / 0.3) * (1 - 0.6 * sim.clear);
        sim.sunlight = isDark(sim) ? 0.55 * smooth((sim.dawn - 0.25) / 0.75) : sim.phase === 'light' ? 0.55 + 0.3 * clamp01(sim.phaseT / 90) : 0.92;
        for (const k of sim.clouds) {
            k.r = k.r0 * (1 - 0.3 * sim.clear) * d;
            k.x += sim.wind.x * dt; k.z += sim.wind.z * dt;
            const rr = Math.hypot(k.x, k.z);
            if (rr > 300) { k.x = -k.x * 0.98; k.z = -k.z * 0.98; }
        }
        // heat: direct sun warms the craft; shade and water cool it
        const above = c.y > DAY1B.cloudBase;
        sim.inShade = !above && sim.shadeAt(c.x, c.z);
        if (sim.heat != null) {
            if (c.y < -0.3) sim.heat -= DAY1B.heatWater * dt;
            else if (sim.inShade || sim.phase === 'portal') sim.heat -= DAY1B.heatShade * dt; // the open portal shields the craft
            else sim.heat += DAY1B.heatSun * sim.sunlight * (above ? 1.4 : 1) * dt;
            sim.heat = clamp01(sim.heat);
            if (sim.heat >= 1) {
                sim.overT = (sim.overT || 0) + dt;
                sim.hurt(DAY1B.overheat * dt, 'heat');
                if (sim.overT > 0.8) { sim.overT = 0; sim.emit('overheat'); }
            }
        }
        // storm gusts come with the clearing: a warning, then a push
        if (sim.dawn > 0.3) {
            sim.gustCd -= dt;
            if (!sim.gust && sim.gustCd <= 0) {
                const a = rng() * Math.PI * 2;
                sim.gust = { x: Math.cos(a), z: Math.sin(a), t: 0, warn: 1.2, dur: 1.6 };
                sim.emit('gustWarn', { x: sim.gust.x, z: sim.gust.z });
            }
        }
        if (sim.gust) {
            const g = sim.gust;
            g.t += dt;
            if (g.t > g.warn && g.t < g.warn + g.dur) {
                if (!g.on) { g.on = true; sim.emit('gust'); }
                c.px += g.x * 10 * dt; c.pz += g.z * 10 * dt;
            }
            if (g.t >= g.warn + g.dur) { sim.gust = null; sim.gustCd = rng.range(7, 12); }
        }
        // the colonies react to the light, then meet their fate
        for (const s of colonies) {
            s.react = clamp01(s.react + dt * sim.sunlight * 0.05);
            if ((sim.phase === 'crisis' && sim.phaseT > s.fateAt) || sim.phase === 'sun' || sim.phase === 'portal') s.fate = clamp01(s.fate + dt / DAY1B.fateTime);
        }
        // phase progression in the light
        const reacts = sim.entries.filter((e) => e.tag === 'reacting to light').length;
        const fates = sim.entries.filter((e) => e.tag === 'survivor' || e.tag === 'lost');
        const both = fates.some((e) => e.tag === 'survivor') && fates.some((e) => e.tag === 'lost');
        if (sim.phase === 'light' && (reacts >= DAY1B.react || sim.phaseT > DAY1B.lightMax)) sim.setPhase('crisis');
        else if (sim.phase === 'crisis' && (fates.length >= DAY1B.fates && both || sim.phaseT > DAY1B.crisisMax)) openGap();
        if (sim.gap) sim.gap.t += dt;
        // the time portal at the end of the day
        if (sim.portal && !sim.dead) {
            sim.portal.t += dt;
            const p = sim.portal;
            if (Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) < DAY1.portalRadius) { sim.emit('portal'); sim.finish(true); }
        }
    };
    return sim;
}

// ---------- the scripted bot ----------
// Dark: the vent photos (photoBot); the clearing: more vents, or hover;
// light: the colonies, their fates, the Sun (cooling off when hot); then the
// portal. Keeps its plan on the sim (sim._bot).
export function day1Bot(sim) {
    const c = sim.craft;
    const out = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };
    if (sim.phase === 'portal') {
        const ev = dodge(sim);
        const p = sim.portal;
        const f = flyTo(c, ev ? ev.x : p.x, p.y, ev ? ev.z : p.z, { slowAt: 6 });
        return { ...out, mx: f.mx, my: Math.max(f.my, 0.5), climb: f.climb };
    }
    if (isDark(sim)) {
        const inp = photoBot(sim, sim.sites);
        if (inp) return inp;
        const f = flyTo(c, 0, 24, 0, { slowAt: 20 });
        return avoidTerrain(sim, { ...out, mx: f.mx, my: f.my, climb: f.climb });
    }
    const b = sim._bot || (sim._bot = {});
    // cool off first (but finish a framed shot)
    if (sim.phase !== 'sun' || c.y < 70) {
        if (sim.heat > 0.7 && !c.framing) b.cooling = true;
        if (b.cooling && sim.heat < 0.12) { b.cooling = false; b.coolSpot = null; }
    } else b.cooling = false;
    if (b.cooling) {
        const ev = dodge(sim);
        if (!b.coolSpot) {
            // the nearest open water deep enough to dip into (off the life), or a cloud shadow
            let best = null, bd = Infinity;
            for (let i = 0; i < 32; i++) {
                const a = i / 32 * Math.PI * 2;
                for (const r of [0, 15, 30, 50, 80, 120, 160]) {
                    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
                    if (r >= bd || sim.world.height(x, z) > -5 || [0, 1.57, 3.14, 4.71].some((q) => sim.world.height(x + Math.cos(q) * 8, z + Math.sin(q) * 8) > -3.5) || sim.allSites.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 10) || Math.hypot(x, z) > 280) continue;
                    bd = r; best = { x, z };
                }
            }
            for (const k of sim.clouds) {
                const d = Math.hypot(k.x - c.x, k.z - c.z) - k.r * 0.5;
                if (d < bd * 0.8 && k.r > 14) { bd = d; best = { cloud: k }; }
            }
            b.coolSpot = best || { x: 0, z: 0 };
        }
        const sp = ev || (b.coolSpot.cloud ? b.coolSpot.cloud : b.coolSpot);
        const y = b.coolSpot.cloud && !ev ? 22 : -2.2;
        const f = flyTo(c, sp.x, y, sp.z, { slowAt: 10 });
        if (b.coolSpot.cloud && !ev) return avoidTerrain(sim, { ...out, mx: f.mx, my: f.d < sp.r * 0.4 ? 0 : f.my, climb: f.climb });
        // a shallow glide into the water: a steep dive would hurt the hull
        return avoidTerrain(sim, { ...out, mx: f.mx, my: f.d < 6 ? -1 : Math.min(f.my, 0), climb: Math.max(-0.45, f.d < 20 ? -1 : f.climb) });
    }
    if (sim.phase === 'sun') {
        const ev = dodge(sim);
        if (c.y < 95 || ev) {
            const g = sim.gap, dg = Math.hypot(c.x - g.x, c.z - g.z);
            const tx = ev ? ev.x : g.x, tz = ev ? ev.z : g.z;
            const f = flyTo(c, tx, dg < g.r * 0.6 || c.y > 85 ? 104 : 40, tz, { slowAt: 12 });
            return avoidTerrain(sim, { ...out, mx: f.mx, my: f.my, climb: f.climb });
        }
        const off = Math.atan2(Math.sin(sim.sun.yaw - c.yaw), Math.cos(sim.sun.yaw - c.yaw));
        const mx = Math.max(-1, Math.min(1, off * 3));
        if (!c.framing) return { ...out, mx, my: -1, camera: Math.abs(off) < 0.12 && c.speed < 3 };
        const ready = c.focus >= 1 && c.steady > 0.8 && Math.abs(off) < 0.06 && Math.abs(sim.sun.elev - c.aimPitch) < 0.05;
        return { ...out, mx, my: -1, camera: !ready && c.frameT < 4 };
    }
    let targets, idOf;
    if (sim.phase === 'crisis') {
        targets = sim.sites.filter((s) => s.fate >= 0.55);
        idOf = (s) => s.id + ':fate';
        if (!targets.length) targets = sim.sites;
    } else { targets = sim.sites; idOf = (s) => s.id; }
    if (b.phase !== sim.phase) { b.phase = sim.phase; sim._bot = { phase: sim.phase }; }
    const inp = photoBot(sim, targets, { cruiseY: 20, idOf });
    if (inp) return inp;
    // nothing to do: hover in the nearest shade
    const k = sim.clouds.reduce((m, q) => (Math.hypot(q.x - c.x, q.z - c.z) < Math.hypot(m.x - c.x, m.z - c.z) ? q : m), sim.clouds[0]);
    const f = flyTo(c, k.x, 20, k.z, { slowAt: 15 });
    return avoidTerrain(sim, { ...out, mx: f.mx, my: f.my, climb: f.climb });
}
