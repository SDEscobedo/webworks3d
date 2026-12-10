// Day 1-A, "Dark Waters" (pure logic, no three.js).
// The craft visits a dark, hazy early Earth under near-constant bombardment.
// Mission: find and photograph the life around the vents and hot pools
// (stylized), one Field Journal entry per kind. Sonar reveals the glowing
// vents; the searchlight makes better photos. After enough entries a time
// portal opens; reach it through a rising impact storm.
// Observe, don't change history: touching a colony or blasting it with the
// boost wake costs points.
import { createRng } from './core.js';
import { createWorld, placeSites } from './flight/world.js';
import { createMissionBase, missionScore, meanStars, dodge } from './flight/mission.js';
import { flyTo, viewOf, wrapAngle, CRAFT } from './flight/craft.js';

// Each kind of life is one journal entry. Captions are about what such life
// is today; the scenes are stylized (no claims about the dark phase itself).
export const SPECIES_1A = [
    { id: 'mat-red', kind: 'mat', where: 'shelf', title: 'Red vent mat', color: '#ff5a3c', color2: '#ffb347',
        caption: 'Microbial mats are layered sheets of microbes; today they coat rock around hot vents and springs.' },
    { id: 'mat-green', kind: 'mat', where: 'shelf', title: 'Green-gold mat', color: '#c6e85a', color2: '#2fae6e',
        caption: 'Each layer of a mat holds different microbes, so a cut mat shows bands of colour.' },
    { id: 'chimney-colony', kind: 'chimney', where: 'shelf', title: 'Chimney colony', color: '#f4e6c8', color2: '#ff8a3d',
        caption: 'Vent chimneys grow as minerals come out of hot vent water; microbes live on and inside their walls today.' },
    { id: 'chimney-crust', kind: 'chimney', where: 'shelf', title: 'Violet chimney crust', color: '#b48cff', color2: '#ff6aa8',
        caption: 'Microbial crusts can cover the outside of a vent chimney like a living skin.' },
    { id: 'streamers', kind: 'streamers', where: 'shelf', title: 'Vent streamers', color: '#ffd1e8', color2: '#ff7ab8',
        caption: 'In flowing vent water some microbes grow as long filaments that wave in the current, called streamers.' },
    { id: 'pool-amber', kind: 'mat', where: 'pool', title: 'Amber pool rings', color: '#ffb020', color2: '#3fa7ff',
        caption: 'Hot springs today are ringed by colour bands of microbes that change with the water\'s temperature.' },
    { id: 'pool-biofilm', kind: 'biofilm', where: 'pool', title: 'Teal pool biofilm', color: '#2ee6c8', color2: '#0b6b8a',
        caption: 'A biofilm is a thin film of microbes held together in a slime they make themselves.' },
    { id: 'pool-streamers', kind: 'streamers', where: 'pool', title: 'Pale outflow streamers', color: '#fff3c4', color2: '#ffae5a',
        caption: 'Where hot water spills out of a spring, filaments line the outflow channel and point downstream.' },
];

export const DAY1A = {
    need: 6, // entries that open the portal
    timeLimit: 420,
    portalRadius: 7,
};

const CAPTIONS = {
    explore: 'Find and photograph the vent life in the dark. Observe, don\'t change history: do not touch it.',
    portal: 'Enough for the Field Journal: a time portal opened. Reach it through the impact storm.',
    survived: 'Through the portal, with the Field Journal safe.',
    lost: 'All three crafts were lost in the bombardment.',
    timeout: 'The time window closed before you reached the portal.',
};

export function createDay1ASim(seed = 1) {
    const world = createWorld(seed);
    const rng = createRng(seed * 31 + 7);
    const shelf = SPECIES_1A.filter((s) => s.where === 'shelf');
    const pool = SPECIES_1A.filter((s) => s.where === 'pool');
    const spots = placeSites(world, rng, { shelf: shelf.length, pools: pool.length, minGap: 26 });
    const shelfSpots = spots.filter((s) => s.where === 'shelf');
    const poolSpots = spots.filter((s) => s.where === 'pool');

    const sim = createMissionBase(seed, world, {
        phase0: 'explore',
        captions: CAPTIONS,
        start: [0, 16, 0, rng() * Math.PI * 2],
        debrisFirst: 7,
        debrisEvery: (s) => s.phase === 'portal' ? 1.7 : 7.5 - 2.5 * Math.min(1, s.t / 180),
        aimed: (s) => s.phase === 'portal' ? 0.45 : 0.3,
        lightning: [4, 10],
        ceiling: () => 100, // a gentle push down above this
        safeAlt: 55, // above this the haze is thick and the bombardment finds you
        needsLamp: true,
        timeLimit: DAY1A.timeLimit,
        ambient: (s, site) => site.where === 'pool' ? 0.35 : 0,
        subjects: (s) => s.sites,
        onShot(s, site, shot) {
            s.record({ id: site.id, title: site.title, caption: site.caption, tag: 'stylized', kind: site.kind, color: site.color, day: 1, level: 'day1a' }, shot);
            if (s.phase === 'explore' && s.entries.length >= DAY1A.need) openPortal(s);
        },
        rate(s, success) {
            const n = s.entries.length, ms = meanStars(s.entries);
            const stars = !success ? 0 : 1 + (n >= 6 && ms >= 2 ? 1 : 0) + (n >= 8 && ms >= 2.4 && s.disturbs === 0 && s.hull >= 0.35 ? 1 : 0);
            return { stars, score: missionScore(s, success), found: n, of: SPECIES_1A.length, mean: ms };
        },
    });
    const all = [...shelf.map((sp, i) => [sp, shelfSpots[i]]), ...pool.map((sp, i) => [sp, poolSpots[i]])].filter(([, p]) => p);
    for (const [sp, p] of all) {
        const r = sp.where === 'pool' ? 4.2 : sp.kind === 'chimney' ? 5 : sp.kind === 'streamers' ? 5.5 : 6.5;
        sim.sites.push({ ...sp, x: p.x, y: p.y, z: p.z, r, near: 7, far: sp.where === 'pool' ? 20 : 24, island: p.island, seed: Math.floor(rng() * 1e6) });
        if (sp.kind === 'chimney') sim.plumes.push({ x: p.x, y: p.y, z: p.z, r: 3.2, h: 26 - p.y * 0 });
    }
    // extra smoking vents on the shelves: hazards, no life to photograph
    for (let i = 0; i < 4; i++) {
        const isl = world.islands[i % world.islands.length];
        const a = rng() * Math.PI * 2, k = rng.range(1.1, 1.6);
        const x = isl.x + Math.cos(a) * isl.r * k, z = isl.z + Math.sin(a) * isl.r * k;
        if (sim.sites.some((s) => Math.hypot(s.x - x, s.z - z) < 16)) continue;
        sim.plumes.push({ x, y: world.height(x, z), z, r: 3.2, h: 26, bare: true });
    }
    for (const st of sim.sites) st.hint = sim.hintFor(st);
    // the guided start: begin over open water, facing a nearby vent field
    guidedStart(sim, world, sim.sites.find((q) => q.kind === 'chimney') || sim.sites[0]);
    sim.portal = null;
    sim.species = SPECIES_1A.length;
    // the HUD's mission counter
    sim.objective = () => {
        const n = sim.entries.length;
        if (sim.phase === 'portal' || sim.phase === 'outcome' && sim.portal) {
            const c = sim.craft, p = sim.portal;
            return { state: 'portal', title: 'Portal open: follow the portal marker', dist: p ? Math.round(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)) : 0, have: Math.min(n, DAY1A.need), need: DAY1A.need, slots: slotsOf(sim.entries.slice(0, DAY1A.need)), total: n, of: SPECIES_1A.length };
        }
        return { state: 'collect', title: 'Photos for the portal', have: Math.min(n, DAY1A.need), need: DAY1A.need, slots: slotsOf(sim.entries.slice(0, DAY1A.need)), total: n, of: SPECIES_1A.length };
    };
    sim.need = DAY1A.need;

    function openPortal(s) {
        const c = s.craft;
        // over open water, ahead and away from the islands
        let best = null, bestK = -Infinity;
        for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const x = c.x + Math.cos(a) * 150, z = c.z + Math.sin(a) * 150;
            if (Math.hypot(x, z) > world.radius - 20) continue;
            const clear = Math.min(...world.islands.map((isl) => Math.hypot(isl.x - x, isl.z - z) - isl.r));
            const k = Math.min(clear, 40) - Math.abs(wrapAngle(Math.atan2(x - c.x, -(z - c.z)) - c.yaw)) * 6;
            if (k > bestK) { bestK = k; best = { x, z }; }
        }
        if (!best) best = { x: -c.x * 0.3, z: -c.z * 0.3 };
        s.portal = { x: best.x, y: 24, z: best.z, t: 0 };
        s.setPhase('portal');
        s.debrisCd = 2;
    }

    sim.step = (inp, dt) => {
        if (!sim.stepBase(inp, dt)) return;
        if (sim.portal && !sim.dead) {
            sim.portal.t += dt;
            const c = sim.craft, p = sim.portal;
            if (Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) < DAY1A.portalRadius) { sim.emit('portal'); sim.finish(true); }
        }
    };
    return sim;
}

// counter slots for the HUD
export const slotsOf = (entries) => entries.map((e) => ({ id: e.id, title: e.title, color: e.color, stars: e.stars, tag: e.tag }));

// put the craft over open water some way off a site, facing it, and start
// the guided steps there
export function guidedStart(sim, world, site, dist = 80, y = 18) {
    if (!site) return;
    const c = sim.craft;
    let best = null, bestK = -Infinity;
    for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const x = site.x + Math.cos(a) * dist, z = site.z + Math.sin(a) * dist;
        if (Math.hypot(x, z) > world.radius - 30) continue;
        // clear air on the way in, open water under the start
        let k = -world.height(x, z) * 0.2;
        for (let f = 0.1; f < 0.8; f += 0.1) k -= Math.max(0, world.height(x + (site.x - x) * f, z + (site.z - z) * f) - (y - 6)) * 2;
        if (k > bestK) { bestK = k; best = { x, z }; }
    }
    if (!best) return;
    c.x = best.x; c.z = best.z; c.y = y; c.holdY = y;
    c.yaw = Math.atan2(site.x - c.x, -(site.z - c.z));
    sim.startTutorial(site);
}

// ---------- the scripted bot ----------
// Visits the kinds nearest-first, frames each from about 40 degrees above,
// waits for focus and a steady frame, shoots; dodges debris; then flies to
// the portal. Keeps its plan on the sim (sim._bot).
export function photoSpot(c, s, world, elevDeg = 42) {
    const D = (s.near + s.far) / 2 * 0.9;
    const hd = D * Math.cos(elevDeg / 57.3), up = D * Math.sin(elevDeg / 57.3);
    const a0 = Math.atan2(c.z - s.z, c.x - s.x);
    // the side nearest the craft with clear air over it
    for (let i = 0; i < 12; i++) {
        const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5;
        const p = { x: s.x + Math.cos(a) * hd, y: s.y + up, z: s.z + Math.sin(a) * hd };
        let clear = true;
        for (let k = 0.3; k <= 1.01 && clear; k += 0.35) clear = world.height(s.x + Math.cos(a) * hd * k, s.z + Math.sin(a) * hd * k) < s.y + up * k - 1.5;
        if (clear && world.height(p.x, p.z) < p.y - 3) return p;
    }
    return { x: s.x + Math.cos(a0) * hd, y: s.y + up + 4, z: s.z + Math.sin(a0) * hd };
}

// climb over terrain ahead of the craft
export function avoidTerrain(sim, inp) {
    const c = sim.craft;
    let need = -Infinity;
    const clear = (h) => h + (h < -1 ? 2.5 : 5); // less margin over the sea floor
    for (const d of [4, 8, 14, 24, 36]) need = Math.max(need, clear(sim.world.height(c.x + Math.sin(c.yaw) * d * Math.max(0.5, c.speed / 11), c.z - Math.cos(c.yaw) * d * Math.max(0.5, c.speed / 11))));
    need = Math.max(need, sim.world.height(c.x, c.z) + 2.5);
    if (need > c.y) inp.climb = 1;
    else if (need > 1 && need + 8 > c.y) inp.climb = Math.max(inp.climb ?? 0, (need + 8 - c.y) / 8 - 0.6); // no steep dives near the ground
    if (need > c.y + 4) inp.my = Math.min(inp.my, -0.6);
    // never dive steeply into the water
    if (c.y < 8 && (inp.climb ?? 0) < -0.5 && c.speed > 6) inp.climb = -0.5;
    return inp;
}

export function photoBot(sim, targets, { cruiseY = 24, wantStars = 2, idOf = (s) => s.id } = {}) {
    const c = sim.craft;
    const b = sim._bot || (sim._bot = {});
    if (b.lastShotT == null) { b.target = null; b.tries = 0; b.spot = null; b.lastShotT = -9; }
    const out = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };
    const ev = dodge(sim);
    if (ev) {
        const f = flyTo(c, ev.x, Math.max(c.y, 14), ev.z);
        const urgent = sim.debris.some((d) => d.warn - d.t < 1.3 && Math.hypot(c.x - d.x, c.z - d.z) < d.r + 4);
        return avoidTerrain(sim, { ...out, mx: f.mx, my: 1, climb: f.climb, boost: urgent && c.energy > 0.3 && !c.framing });
    }
    // keep the hull out of hot plumes on the way
    const done = (s) => { const e = sim.entry(idOf(s)); return e && (e.stars >= wantStars || b.tries >= 3 && b.target === s); };
    if (b.target && done(b.target)) { (b.skip || (b.skip = new Set())).add(idOf(b.target)); b.target = null; b.tries = 0; }
    if (b.target && !b.target.found && targets.some((t) => t.found && !done(t))) b.target = null;
    if (!b.target) {
        let best = null, bd = Infinity;
        for (const s of targets) {
            if (done(s) || (b.skip && b.skip.has(idOf(s)))) continue;
            const d = Math.hypot(s.x - c.x, s.z - c.z) + (s.found ? 0 : 1000);
            if (d < bd) { bd = d; best = s; }
        }
        b.target = best; b.tries = 0; b.spot = null;
    }
    const s = b.target;
    if (!s) return null; // nothing left: the level decides
    // not found yet: tour the islands and ping the sonar, like a player
    if (!s.found && sim.lightNeeded !== false) {
        if (!b.visited) b.visited = new Set();
        if (!b.points) {
            b.points = [];
            for (const i of sim.world.islands) for (let k = 0; k < 3; k++) {
                const a = k * 2.094 + i.seed;
                b.points.push({ x: i.x + Math.cos(a) * i.r * 1.35, z: i.z + Math.sin(a) * i.r * 1.35 });
            }
        }
        const pt = b.points.filter((q) => !b.visited.has(q)).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
        if (!pt) { b.visited.clear(); return { ...out, my: 0.4 }; }
        const px = pt.x, pz = pt.z, isl = pt;
        const f = flyTo(c, px, cruiseY, pz, { slowAt: 8 });
        if (f.d < 25 && c.sonarCd <= 0 && c.energy >= CRAFT.sonarCost) { b.visited.add(isl); return { ...out, mx: f.mx, my: f.my, climb: f.climb, sonar: true, camera: false }; }
        return avoidTerrain(sim, { ...out, mx: f.mx, my: Math.max(f.my, 0), climb: f.climb });
    }
    const v = viewOf(c, s);
    if (sim.lightNeeded !== false && !s.reveal && c.sonarCd <= 0 && c.energy > 0.5 && v.horiz < 90 && !c.framing) out.sonar = true;
    if (!c.light && c.battery > 0.3 && v.horiz < 45 && sim.lightNeeded !== false) out.light = true;
    if (!b.spot || b.spotFor !== s) { b.spot = photoSpot(c, s, sim.world); b.spotFor = s; }
    const sp = b.spot;
    const dSpot = Math.hypot(c.x - sp.x, c.z - sp.z);
    if (dSpot > 4 || Math.abs(c.y - sp.y) > 3) {
        // travel high, then descend on the spot
        const far = dSpot > 30;
        const f = flyTo(c, sp.x, far ? Math.max(cruiseY, sp.y) : sp.y, sp.z, { slowAt: 22 });
        if (c.framing) return { ...out, camera: false };
        return avoidTerrain(sim, { ...out, mx: f.mx, my: f.my, climb: f.climb });
    }
    // on the spot: face the subject, hover, frame, wait, shoot
    const mx = Math.max(-1, Math.min(1, v.off * 3));
    const climb = Math.max(-1, Math.min(1, (sp.y - c.y) * 0.5));
    if (!c.framing) {
        if (Math.abs(v.off) < 0.15 && c.speed < 3 && sim.t - b.lastShotT > 0.5) return { ...out, mx, my: -1, climb, camera: true };
        return { ...out, mx, my: -1, climb };
    }
    const ready = c.focus >= 1 && c.steady > 0.8 && Math.abs(v.off) < 0.08 && Math.abs(v.pitch - c.aimPitch) < 0.05;
    if (ready || c.frameT > 4) { b.tries++; b.lastShotT = sim.t; return { ...out, mx, my: -1, climb, camera: false }; }
    return { ...out, mx, my: -1, climb, camera: true };
}

export function day1ABot(sim) {
    const c = sim.craft;
    if (sim.phase === 'portal' && (sim.entries.length >= sim.species || sim.phaseT > 40 || sim.hull < 0.5)) {
        const ev = dodge(sim);
        const p = sim.portal;
        const tx = ev ? ev.x : p.x, tz = ev ? ev.z : p.z;
        const f = flyTo(c, tx, p.y, tz, { slowAt: 6 });
        return avoidTerrain(sim, { mx: f.mx, my: ev ? 1 : Math.max(f.my, 0.6), climb: f.climb, camera: false, boost: !!ev && c.energy > 0.4, sonar: false, light: false });
    }
    const inp = photoBot(sim, sim.sites);
    if (inp) return inp;
    const p = sim.portal || { x: 0, y: 24, z: 0 };
    const f = flyTo(c, p.x, p.y, p.z, { slowAt: 6 });
    return { mx: f.mx, my: Math.max(f.my, 0.4), climb: f.climb, camera: false, boost: false, sonar: false, light: false };
}
export { CRAFT };
