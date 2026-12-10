// Day 1, act A, "Dark Waters" (pure data and helpers, no three.js): the
// vent life of the dark, hazy early Earth, and the helpers the day's level
// (day1.js) and its bot share: the guided start, the counter slots and the
// photo bot. Observe, don't change history: touching a colony or blasting it
// with the boost wake costs points.
import { dodge } from './flight/mission.js';
import { flyTo, viewOf, CRAFT } from './flight/craft.js';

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
    need: 6, // entries that start the clearing
    timeLimit: 420, // seconds for the dark part
};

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

export { CRAFT };
