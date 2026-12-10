// Day 1-B, "The Clearing" (pure logic, no three.js).
// The preprint's hypothesis: the haze breaks and light reaches the surface
// of the waters. Photograph the surface life reacting to the light; then the
// adaptation crisis of near-surface life (hypothesis): document which
// colonies draw back into shade or deeper water and last ("survivor") and
// which bleach out at the surface ("lost"). Finale: climb through the
// breaking clouds and photograph the Sun; that photo ends the level.
// The craft heats up in direct sun: cool off in cloud shadow or the water.
import { createRng, clamp01 } from './core.js';
import { createWorld, placeSites } from './flight/world.js';
import { createMissionBase, missionScore, meanStars, dodge } from './flight/mission.js';
import { flyTo, viewOf, fwdX, fwdZ } from './flight/craft.js';
import { photoBot, avoidTerrain, guidedStart, slotsOf } from './day1a.js';

const HYP = 'Scene for the preprint\'s hypothesis; stylized.';
export const COLONIES_1B = [
    { id: 'c-emerald', title: 'Emerald shallows mat', color: '#3ee88a', color2: '#e8ff7a' },
    { id: 'c-rust', title: 'Rust-red film', color: '#ff6a3d', color2: '#ffd36b' },
    { id: 'c-violet', title: 'Violet tufts', color: '#b07bff', color2: '#ffb3f0' },
    { id: 'c-gold', title: 'Golden lagoon mat', color: '#ffc23a', color2: '#7affd1' },
    { id: 'c-teal', title: 'Teal ribbon colony', color: '#2fd6d0', color2: '#c4fff4' },
    { id: 'c-rose', title: 'Rose ring colony', color: '#ff7aa8', color2: '#fff0b8' },
];
export const CAPTIONS_1B = {
    react: 'Near-surface life meets direct light: the colony brightens and spreads into it. ' + HYP,
    survivor: 'This colony drew back into shade and deeper water, and lasted. ' + HYP,
    lost: 'This colony stayed at the surface and bleached out. ' + HYP,
    sun: 'The Sun through the breaking clouds: the clearing. ' + HYP,
};

export const DAY1B = {
    timeLimit: 480,
    react: 5, // reaction entries that start the crisis
    fates: 4, // crisis entries that start the climb (one of each kind at least)
    lightMax: 150, crisisMax: 150,
    fateTime: 30, // seconds for a colony's fate to show
    fateStagger: 40, // colonies meet their fate over this spread
    gapRadius: 26, // the break in the clouds you climb through
    cloudBase: 82,
    sunElev: 0.5,
    heatSun: 0.042, heatShade: 0.07, heatWater: 0.32, overheat: 0.05,
    clouds: 10,
};

const CAPTIONS = {
    light: 'The haze breaks: light reaches the waters (the preprint\'s hypothesis). Photograph the surface life reacting to it.',
    crisis: 'Adaptation crisis of near-surface life (hypothesis): photograph which colonies retreat and last, and which bleach out.',
    sun: 'Climb through the breaking clouds and photograph the Sun.',
    survived: 'The first photo of the Sun is in the Field Journal.',
    lost: 'All three crafts were lost in the storm.',
    timeout: 'The clouds closed before you reached the Sun.',
};

export function createDay1BSim(seed = 1) {
    const world = createWorld(seed + 101, { islands: 6 });
    const rng = createRng(seed * 53 + 11);
    const spots = placeSites(world, rng, { shore: COLONIES_1B.length, minGap: 30 });
    // the deeper half of the colonies can draw back and lasts (hypothesis scene)
    const byDepth = [...spots].sort((a, b) => a.y - b.y);
    const sunAz = rng() * Math.PI * 2;
    const sun = { yaw: sunAz, elev: DAY1B.sunElev, dx: Math.sin(sunAz) * Math.cos(DAY1B.sunElev), dy: Math.sin(DAY1B.sunElev), dz: -Math.cos(sunAz) * Math.cos(DAY1B.sunElev) };

    const sim = createMissionBase(seed, world, {
        phase0: 'light',
        captions: CAPTIONS,
        start: [0, 18, 0, rng() * Math.PI * 2],
        debrisFirst: 14,
        debrisEvery: () => 13,
        aimed: () => 0.22,
        lightning: [8, 16],
        // the cloud deck holds you down until the break opens
        ceiling: (s) => (s.gap && Math.hypot(s.craft.x - s.gap.x, s.craft.z - s.gap.z) < s.gap.r) || s.craft.y > DAY1B.cloudBase ? 130 : DAY1B.cloudBase - 8,
        timeLimit: DAY1B.timeLimit,
        ambient: () => 1, // daylight
        subjects(s) {
            if (s.phase === 'sun') {
                const c = s.craft;
                // a target from the cloud deck up, where the Sun marker shows (view1b)
                return c.y > DAY1B.cloudBase ? [{ id: 'sun', x: c.x + sun.dx * 4000, y: c.y + sun.dy * 4000, z: c.z + sun.dz * 4000, near: 0, far: 1e7, elevOk: false }] : [];
            }
            return s.sites;
        },
        // an empty frame in the Sun phase: say what is missing
        emptyWhy: (s) => s.phase !== 'sun' ? 'empty' : s.craft.y > DAY1B.cloudBase ? 'sun-turn' : 'sun-climb',
        onShot(s, site, shot) {
            if (site.id === 'sun') {
                s.record({ id: 'sun', title: 'The Sun, first light', caption: CAPTIONS_1B.sun, tag: 'hypothesis', kind: 'sun', color: '#fff3c0', day: 1, level: 'day1b' }, shot);
                s.emit('sunPhoto');
                s.finish(true);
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
            const stars = !success ? 0 : 1 + (n >= 9 && ms >= 2 ? 1 : 0) + (n >= 10 && ms >= 2.4 && s.hull >= 0.5 && s.disturbs === 0 ? 1 : 0);
            return { stars, score: missionScore(s, success), found: n, of: COLONIES_1B.length * 2 + 1, mean: ms };
        },
    });
    COLONIES_1B.forEach((sp, i) => {
        const p = spots[i];
        if (!p) return;
        const survives = byDepth.indexOf(p) < Math.ceil(spots.length / 2);
        sim.sites.push({ ...sp, kind: 'colony', x: p.x, y: p.y, z: p.z, r: 6, near: 7, far: 24, found: true, survives, fate: 0, react: 0, fateAt: rng() * DAY1B.fateStagger, island: p.island, seed: Math.floor(rng() * 1e6) });
    });
    for (const st of sim.sites) st.hint = sim.hintFor(st).replace('on the shelf of ', 'on the shore of ');
    guidedStart(sim, sim.world, sim.sites.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0], 70, 16);
    sim.sun = sun;
    // the HUD's mission counter: the current objective spelled out
    sim.objective = () => {
        const reacts = sim.entries.filter((e) => e.tag === 'reacting to light');
        const fates = sim.entries.filter((e) => e.tag === 'survivor' || e.tag === 'lost');
        const base = { total: sim.entries.length, of: sim.species };
        if (sim.phase === 'light') return { ...base, state: 'collect', title: 'Photograph colonies reacting to the light', have: Math.min(reacts.length, DAY1B.react), need: DAY1B.react, slots: slotsOf(reacts.slice(0, DAY1B.react)) };
        if (sim.phase === 'crisis') {
            const both = fates.some((e) => e.tag === 'survivor') && fates.some((e) => e.tag === 'lost');
            return { ...base, state: 'collect', title: both || fates.length < DAY1B.fates ? 'Record the colonies\' fates: survivors and lost' : 'Record the colonies\' fates: need a survivor and a lost one', have: Math.min(fates.length, DAY1B.fates), need: DAY1B.fates, slots: slotsOf(fates.slice(0, DAY1B.fates)) };
        }
        const c = sim.craft, g = sim.gap;
        const sunShot = sim.entry('sun');
        return { ...base, state: 'sun', title: c.y > DAY1B.cloudBase ? 'Above the clouds: frame the Sun and shoot' : 'Climb through the break in the clouds to the Sun', have: sunShot ? 1 : 0, need: 1, slots: sunShot ? slotsOf([sunShot]) : [], dist: g ? Math.round(Math.hypot(g.x - c.x, g.z - c.z)) : 0 };
    };
    sim.lightNeeded = false;
    sim.heat = 0;
    sim.sunlight = 0.35; // 0..1, how much direct light reaches the surface
    sim.clear = 0; // how far the haze has cleared, 0..1
    sim.inShade = false;
    sim.gust = null;
    sim.gustCd = rng.range(8, 12);
    sim.species = COLONIES_1B.length * 2 + 1;
    sim.clouds = [];
    for (let i = 0; i < DAY1B.clouds; i++) {
        const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 260;
        sim.clouds.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r0: rng.range(26, 46), r: 0 });
    }
    sim.wind = { x: Math.cos(sunAz + 1.3) * 2.6, z: Math.sin(sunAz + 1.3) * 2.6 };
    let overT = 0;
    sim.gap = null;
    function openGap() {
        // the clouds break first some way off, toward the Sun
        const c = sim.craft;
        let x = c.x + Math.sin(sun.yaw) * 120, z = c.z - Math.cos(sun.yaw) * 120;
        const r = Math.hypot(x, z);
        if (r > 240) { x *= 240 / r; z *= 240 / r; }
        sim.gap = { x, z, r: DAY1B.gapRadius, t: 0 };
        sim.setPhase('sun');
    }

    sim.shadeAt = (x, z) => sim.clouds.some((k) => Math.hypot(k.x - x, k.z - z) < k.r);

    sim.step = (inp, dt) => {
        if (!sim.stepBase(inp, dt)) return;
        const c = sim.craft;
        // the clearing: more light, thinner clouds
        sim.clear = clamp01(sim.t / 300);
        sim.sunlight = sim.phase === 'light' ? 0.55 + 0.3 * clamp01(sim.phaseT / 90) : 0.92;
        for (const k of sim.clouds) {
            k.r = k.r0 * (1 - 0.3 * sim.clear);
            k.x += sim.wind.x * dt; k.z += sim.wind.z * dt;
            const rr = Math.hypot(k.x, k.z);
            if (rr > 300) { k.x = -k.x * 0.98; k.z = -k.z * 0.98; }
        }
        // heat: direct sun warms the craft; shade and water cool it
        const above = c.y > DAY1B.cloudBase;
        sim.inShade = !above && sim.shadeAt(c.x, c.z);
        if (c.y < -0.3) sim.heat -= DAY1B.heatWater * dt;
        else if (sim.inShade) sim.heat -= DAY1B.heatShade * dt;
        else sim.heat += DAY1B.heatSun * sim.sunlight * (above ? 1.4 : 1) * dt;
        sim.heat = clamp01(sim.heat);
        if (sim.heat >= 1) {
            overT += dt;
            sim.hurt(DAY1B.overheat * dt, 'heat');
            if (overT > 0.8) { overT = 0; sim.emit('overheat'); }
        }
        // storm gusts: a warning, then a push
        sim.gustCd -= dt;
        if (!sim.gust && sim.gustCd <= 0) {
            const a = rng() * Math.PI * 2;
            sim.gust = { x: Math.cos(a), z: Math.sin(a), t: 0, warn: 1.2, dur: 1.6 };
            sim.emit('gustWarn', { x: sim.gust.x, z: sim.gust.z });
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
        for (const s of sim.sites) {
            s.react = clamp01(s.react + dt * sim.sunlight * 0.05);
            if ((sim.phase === 'crisis' && sim.phaseT > s.fateAt) || sim.phase === 'sun') s.fate = clamp01(s.fate + dt / DAY1B.fateTime);
        }
        // phase progression
        const reacts = sim.entries.filter((e) => e.tag === 'reacting to light').length;
        const fates = sim.entries.filter((e) => e.tag === 'survivor' || e.tag === 'lost');
        const both = fates.some((e) => e.tag === 'survivor') && fates.some((e) => e.tag === 'lost');
        if (sim.phase === 'light' && (reacts >= DAY1B.react || sim.phaseT > DAY1B.lightMax)) sim.setPhase('crisis');
        else if (sim.phase === 'crisis' && (fates.length >= DAY1B.fates && both || sim.phaseT > DAY1B.crisisMax)) openGap();
        if (sim.gap) sim.gap.t += dt;
    };
    return sim;
}

// ---------- the scripted bot ----------
export function day1BBot(sim) {
    const c = sim.craft;
    const b = sim._bot || (sim._bot = {});
    const out = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };
    // cool off first (but finish a framed shot)
    if (sim.phase !== 'sun' || c.y < 70) {
        if (sim.heat > 0.7 && !c.framing) b.cooling = true;
        if (b.cooling && sim.heat < 0.12) { b.cooling = false; b.coolSpot = null; }
    } else b.cooling = false;
    if (b.cooling) {
        const ev = dodge(sim);
        if (!b.coolSpot) {
            // the nearest open water deep enough to dip into (off the colonies), or a cloud shadow
            let best = null, bd = Infinity;
            for (let i = 0; i < 32; i++) {
                const a = i / 32 * Math.PI * 2;
                for (const r of [0, 15, 30, 50, 80, 120, 160]) {
                    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
                    if (r >= bd || sim.world.height(x, z) > -5 || [0, 1.57, 3.14, 4.71].some((q) => sim.world.height(x + Math.cos(q) * 8, z + Math.sin(q) * 8) > -3.5) || sim.sites.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 10) || Math.hypot(x, z) > 280) continue;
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
export { viewOf, fwdX, fwdZ };
