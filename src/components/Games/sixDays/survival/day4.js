// Day 4, one continuous level (pure logic, no three.js): "Lights for
// seasons". Two worlds lit very differently: the steamy coal swamps under
// the equatorial sun, then a forest near the South Pole where the year
// itself sets the light, then the greatest of the mass extinctions.
//   swamp   the Late Carboniferous, about 305 million years ago: coal
//           swamps of scale trees, giant horsetails and tree ferns; the
//           griffinfly Meganeura and the giant millipede Arthropleura. With
//           oxygen higher than today, lightning starts a wildfire that
//           spreads through the swamp: photograph its life ahead of the
//           fire, then the charcoal it leaves.
//   jump    a time portal: the same river plain about 50 million years later,
//           drifted with the continent toward the South Pole.
//   polar   the Late Permian, about 255 million years ago: Glossopteris
//           forests at high southern latitude. Autumn: the sun sinks lower
//           each day and the polar night closes in; the searchlight keeps
//           the photos sharp; an aurora lights the dark sky.
//   dying   the end-Permian extinction, about 251.9 million years ago:
//           far away the Siberian Traps pour out lava and gas; here a front
//           of hot, acid storms sweeps over the land and the forest dies
//           behind it. Photograph the last Glossopteris stand before it is
//           reached, and Lystrosaurus, the survivor.
//   portal  the day's portal
// Observe, don't change history: touching life costs points.
import { createRng, clamp01, smooth } from './core.js';
import { createLandWorld, riverPoint } from './flight/landWorld.js';
import { createDaySim, placer, slopeAt, dayBot } from './dayKit.js';
import { avoidTerrain } from './day1a.js';

export const DAY4 = {
    fireStart: 30, // seconds into the first act
    fireSpeed: 1.3, // metres per second
    fireMax: 200, // metres from the strike
    fireBand: 22, // the burning ring's width
    fireHurt: 0.12, // per second, low in the flames
    nightTime: 150, // seconds for the polar autumn to dim the day
    nightMin: 0.12, // the light left in the polar night
    frontSpeed: 3.6, // metres per second, the acid storm front
    frontHurt: 0.07, // per second, low under the storm line
};

export const SWAMP_4A = [
    { id: 'lepidodendron', shown: true, title: 'Scale trees', color: '#6f9a4a', where: 'wood', r: 7, near: 11, far: 40, elevOk: false,
        caption: 'Scale trees such as Lepidodendron grew 30 m tall or more in the coal swamps. Their bark was patterned with diamond-shaped leaf scars.' },
    { id: 'calamites', shown: true, title: 'Giant horsetails', color: '#9ab858', where: 'bank', r: 6, near: 10, far: 34, elevOk: false,
        caption: 'Calamites, a horsetail many metres tall, grew in thickets along the swamp channels, with whorls of needle leaves at each joint.' },
    { id: 'treefern', shown: true, title: 'Tree ferns', color: '#5f9a5a', where: 'wood', r: 6, near: 10, far: 34, elevOk: false,
        caption: 'Tree ferns such as Psaronius stood on trunks wrapped in roots, under crowns of large fronds.' },
    { id: 'meganeura', title: 'Meganeura', color: '#7fd0e0', where: 'air', r: 4, near: 7, far: 26, moving: true, elevOk: false,
        caption: 'Meganeura, a griffinfly related to dragonflies, had wings about 70 cm across (about 300 million years ago). Higher oxygen in the air may have helped such giants.' },
    { id: 'arthropleura', title: 'Arthropleura', color: '#c08a5a', where: 'floor', r: 4, near: 7, far: 26, moving: true,
        caption: 'Arthropleura, a millipede relative up to about 2.5 m long, was the largest land invertebrate known.' },
    { id: 'peat', shown: true, title: 'Coal in the making', color: '#7a6a4a', where: 'bog', r: 9, near: 12, far: 42,
        caption: 'Plant matter piled up in the waterlogged swamps as peat. Buried and pressed, it became the coal beds that give the Carboniferous its name.' },
    { id: 'charcoal', shown: true, title: 'Charcoal after the fire', color: '#4a4440', where: 'burnt', r: 9, near: 12, far: 42, hidden: true,
        caption: 'Charcoal is common in Carboniferous coals: with oxygen higher than today, wildfires burned often through the swamps.' },
];
export const POLAR_4B = [
    { id: 'glossopteris', title: 'Glossopteris forest', color: '#8aa848', where: 'wood', r: 7, near: 11, far: 40, elevOk: false,
        caption: 'Glossopteris trees, with tongue-shaped leaves, covered much of Gondwana in the Permian, even close to the South Pole.' },
    { id: 'rings', title: 'Growth rings in a fallen trunk', color: '#c8a070', where: 'bank', r: 5, near: 8, far: 28,
        caption: 'Fossil Glossopteris wood has sharp growth rings: fast growth in the long polar summer, a stop in the dark winter. The trees likely shed their leaves each autumn.' },
    { id: 'dicynodont', title: 'Dicynodont herd', color: '#b89a6a', where: 'open', r: 6, near: 10, far: 36, moving: true,
        caption: 'Dicynodonts were plant-eaters with a horny beak and often two tusks, relatives of the ancestors of mammals.' },
    { id: 'gorgonopsian', title: 'Gorgonopsian', color: '#a86a5a', where: 'open', r: 4, near: 8, far: 30, moving: true,
        caption: 'Gorgonopsians such as Inostrancevia were the top predators of the Late Permian, with long sabre-like canine teeth.' },
    { id: 'logjam', title: 'River with fallen logs', color: '#6a9ab8', where: 'river', rt: 0.7, r: 9, near: 13, far: 46,
        caption: 'Permian rivers in Gondwana carried and buried Glossopteris logs; their leaves fill the coal beds of India, Africa, Australia and Antarctica.' },
    { id: 'aurora', shown: true, title: 'Aurora in the polar night', color: '#7affb0', where: 'sky', r: 20, near: 25, far: 95, elevOk: false, hidden: true, noTouch: true, glow: true,
        caption: 'Near the poles the charged particles of the solar wind light the night sky. Earth\'s magnetic field was there in the Permian, so the auroras were too.' },
];
export const DYING_4C = [
    { id: 'dieback', shown: true, title: 'The dying forest', color: '#a08a5a', where: 'front', r: 8, near: 10, far: 40, noTouch: true, elevOk: false,
        caption: 'At the end of the Permian (about 251.9 million years ago) the Glossopteris forests vanished. Warming, drought and acid rain from the Siberian Traps\' gases are proposed causes.' },
    { id: 'lystrosaurus', title: 'Lystrosaurus, the survivor', color: '#d0b070', where: 'open', r: 5, near: 9, far: 32, moving: true,
        caption: 'Lystrosaurus, a small dicynodont, survived the extinction and became the commonest land animal of the earliest Triassic.' },
    { id: 'fungal', title: 'Fungi on dead wood', color: '#c8b8a0', where: 'bank', r: 6, near: 9, far: 32, tag: 'debated',
        caption: 'Rocks from the extinction are full of thread-like fossils read as fungi feeding on dead wood; some think they are algae instead (debated).' },
    { id: 'last-forest', title: 'The last Glossopteris stand', color: '#9ad060', where: 'far', r: 7, near: 11, far: 40, elevOk: false,
        caption: 'The extinction killed about 70 percent of land vertebrate species and over 80 percent of marine ones: the greatest dying known.' },
];

const CAPTIONS = {
    swamp: 'About 305 million years ago: the coal swamps. Lightning is coming: the air holds more oxygen than today and a fire will spread fast. The survey has marked the plants; the animals need the sonar. Photograph the swamp ahead of the fire, then the charcoal it leaves.',
    jump0: 'The coal swamp is in the Field Journal. A time portal opened: through it, the same river plain about 50 million years later, carried toward the South Pole.',
    polar: 'About 255 million years ago, near the South Pole: Glossopteris forests in autumn. The sun sinks every day; the polar night is coming. Use the searchlight as it gets dark.',
    dying: 'The end of the Permian: far away the Siberian Traps erupt. Hot, acid storms sweep over the land and the forest dies behind them. Photograph the last stand before they reach it.',
    portal: 'The last forest is in the Field Journal. A time portal opened; ahead lies the Triassic, and in time the first dinosaurs.',
    survived: 'Through the portal with the Field Journal safe: from the coal swamps to the polar forests and the great dying.',
    lost: 'All three crafts were lost.',
    'fail-fire': 'The fire burned the swamp before enough of it was in the Field Journal.',
    'fail-forest': 'The storms reached the last Glossopteris stand before it was in the Field Journal.',
    timeout: 'The time window closed.',
};

export function createDay4Sim(seed = 1) {
    const world = createLandWorld(seed + 4000, { continental: { h: 22 }, rivers: 3, wet: true });
    const rng = createRng(seed * 61 + 5);
    const P = placer(world, rng);
    const main = world.islands[0];
    const len = (r) => r.pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z) : 0), 0);
    const rivers = world.rivers.slice().sort((a, b) => len(b) - len(a));
    const R = rivers[0], R2 = rivers[1] || R, R3 = rivers[2] || R2;
    const sites = [];
    const add = (spec, p, set, era, extra = {}) => {
        if (!p) return null;
        const s = { ...spec, set, era, x: p.x, y: p.y, z: p.z, found: !!spec.shown, seed: Math.floor(rng() * 1e6), ...extra };
        sites.push(s);
        return s;
    };
    const near = (r, lo, hi, dLo, dHi, slopeHi, gap = 30, tLo = 0.2, tHi = 0.92, away = null) => P.pick(() => {
        const q = riverPoint(r, rng.range(tLo, tHi));
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
        const h = world.height(x, z), sl = slopeAt(world, x, z);
        if (h < lo || h > hi || sl > slopeHi) return null;
        if (away && Math.hypot(x - away.x, z - away.z) < away.d) return null;
        return { x, y: h, z };
    }, gap);

    // ---------- the strike: on the continent, between the survey rivers ----------
    const sq = riverPoint(R, 0.45), sq2 = riverPoint(R2, 0.45);
    let strike = { x: (sq.x + sq2.x) / 2, z: (sq.z + sq2.z) / 2 };
    if (world.height(strike.x, strike.z) < 1) strike = { x: sq.x, z: sq.z };
    strike.y = world.height(strike.x, strike.z);

    // ---------- act 1: the coal swamp ----------
    const AW = { x: strike.x, z: strike.z, d: 75 };
    for (const sp of SWAMP_4A) {
        let p = null, extra = {};
        if (sp.where === 'wood') p = near(rng() < 0.5 ? R : R2, 1.5, 16, 16, 50, 3.5, 30, 0.15, 0.95, AW);
        else if (sp.where === 'bank') p = near(R, 0.6, 5, 7, 16, 3, 30, 0.15, 0.95, AW);
        else if (sp.where === 'bog') p = near(R3, 0.4, 2.2, 8, 30, 1.6, 30, 0.15, 0.95, AW);
        else if (sp.where === 'floor') { p = near(R2, 1, 10, 12, 40, 3, 30, 0.15, 0.95, AW); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'air') { const q = near(R, 1, 12, 10, 40, 4); if (q) { p = { ...q, y: q.y + 8 }; extra = { cx: q.x, cz: q.z, ang: rng() * 6.28 }; } }
        else if (sp.where === 'burnt') {
            // charred ground near the strike
            p = P.pick(() => {
                const a = rng() * Math.PI * 2, d = rng.range(24, 40);
                const x = strike.x + Math.cos(a) * d, z = strike.z + Math.sin(a) * d, h = world.height(x, z);
                return h > 0.8 && slopeAt(world, x, z) < 4 ? { x, y: h, z } : null;
            }, 10, 3000);
        }
        add(sp, p, 'swamp', 0, extra);
    }
    // ---------- act 2: the polar forest ----------
    for (const sp of POLAR_4B) {
        let p = null, extra = {};
        if (sp.where === 'wood') p = near(R2, 2, 18, 16, 50, 3.5);
        else if (sp.where === 'bank') p = near(R3, 0.6, 5, 6, 14, 3);
        else if (sp.where === 'open') { p = near(sp.id === 'gorgonopsian' ? R : R3, 1, 10, 18, 50, 2.5); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'river') { const q = riverPoint(R, sp.rt); p = { x: q.x, y: Math.max(q.bed + 0.3, 0), z: q.z }; P.placed.push(p); }
        else if (sp.where === 'sky') {
            // over the land, well out from the middle
            const a = Math.atan2(main.z, main.x) + rng.range(-0.6, 0.6), d = main.r * 0.6;
            p = { x: main.x + Math.cos(a) * d, y: 0, z: main.z + Math.sin(a) * d };
            p.y = Math.max(60, world.height(p.x, p.z) + 45);
            P.placed.push(p);
        }
        add(sp, p, 'polar', 1, extra);
    }
    // ---------- act 3: the great dying ----------
    // the front sweeps along n, from the near edge of the map to the far one
    const fa = rng() * Math.PI * 2;
    const n = { x: Math.cos(fa), z: Math.sin(fa) };
    const along = (x, z) => x * n.x + z * n.z;
    for (const sp of DYING_4C) {
        let p = null, extra = {};
        if (sp.where === 'open') { p = near(R2, 1, 10, 16, 46, 2.5); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'bank') p = near(R, 0.6, 5, 6, 14, 3) || near(R2, 0.6, 6, 6, 20, 4, 20) || near(R3, 0.4, 8, 6, 26, 5, 14);
        else if (sp.where === 'front') {
            // a stand in the storms' path, short of the middle of the land
            p = P.pick(() => {
                const q = P.any(main.r * 0.7);
                const x = main.x + q.x * 0.5, z = main.z + q.z * 0.5, h = world.height(x, z);
                return h > 2 && h < 18 && slopeAt(world, x, z) < 3.5 && along(x, z) < along(main.x, main.z) ? { x, y: h, z } : null;
            }, 30, 3000);
        }
        else if (sp.where === 'far') {
            // the wooded spot farthest along the front's path
            let best = null;
            for (let k = 0; k < 400; k++) {
                const q = P.any(world.radius - 50);
                const h = world.height(q.x, q.z);
                if (h < 2 || h > 20 || slopeAt(world, q.x, q.z) > 3.5) continue;
                if (P.placed.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 30)) continue;
                if (!best || along(q.x, q.z) > along(best.x, best.z)) best = { x: q.x, y: h, z: q.z };
            }
            p = best;
            if (p) P.placed.push(p);
        }
        add(sp, p, 'dying', 1, { ...extra, hidden: true });
    }
    const lastForest = sites.find((s) => s.id === 'last-forest');
    const dieback = sites.find((s) => s.id === 'dieback');
    const charcoal = sites.find((s) => s.id === 'charcoal');
    const aurora = sites.find((s) => s.id === 'aurora');

    let fireT0 = null, frontT0 = null;
    const acts = [
        { phase: 'swamp', era: 0, title: 'The Coal Swamp', label: 'Photograph the swamp ahead of the fire',
            objective: (s) => (s.actEntries().length >= 4 && !s.entry('charcoal') ? (charcoal && !charcoal.hidden ? 'Photograph the charcoal the fire left' : 'Wait for the fire to burn through, then find its charcoal') : null),
            caption: CAPTIONS.swamp, need: 5, time: 330, sites: 'swamp', then: 'jump', done: (s) => !!s.entry('charcoal') },
        { phase: 'polar', era: 1, title: 'The Polar Forest', label: 'Photograph the forest before the polar night', caption: CAPTIONS.polar, need: 5, time: 330, sites: 'polar', then: 'next',
            done: (s) => !!s.entry('aurora'),
            objective: (s) => (s.actEntries().length >= 4 && !s.entry('aurora') ? (aurora && !aurora.hidden ? 'Photograph the aurora in the night sky' : 'Wait for the polar night and its aurora') : null),
            onStart: (s) => { s.lightNeeded = true; } },
        { phase: 'dying', era: 1, title: 'The Great Dying', label: 'Reach the last Glossopteris stand', caption: CAPTIONS.dying, need: 3, time: 240, sites: 'dying', then: 'portal',
            onStart: (s) => { s.lightNeeded = false; frontT0 = s.t; for (const q of s.allSites) if (q.set === 'dying' && q !== dieback) q.hidden = false; if (lastForest) lastForest.found = true; s.emit('traps'); } },
    ];

    const sim = createDaySim(seed, {
        day: 4, world, captions: CAPTIONS, acts, sites,
        species: SWAMP_4A.length + POLAR_4B.length + DYING_4C.length,
        era0Level: 'day4a', era1Level: 'day4b',
        stars: { two: [11, 2], three: [13, 2.4] },
        hintName: (s) => hint(s),
        emptyWhy: (s) => emptyWhy(s),
        ambient: (s, site) => (site.glow ? 1 : s.phase === 'polar' ? Math.max(DAY4.nightMin, s.daylight) : 1),
        step: (s, dt) => step(s, dt),
        gauge: (s) => gauge(s),
        yearsAgo: (s) => (s.era === 0 ? 'About 305 million years ago' : 'About 255 million years ago'),
        toasts: (s) => toasts(s),
        portalAt: () => {
            const c = sim.craft;
            const a = Math.atan2(-n.z, -n.x); // back toward the side the storms came from
            return { x: c.x * 0.4 + Math.cos(a) * 60, y: Math.max(c.y, 30), z: c.z * 0.4 + Math.sin(a) * 60 };
        },
    });
    sim.strike = strike;
    sim.fireR = -1; // the fire's radius from the strike (-1: not yet)
    sim.daylight = 1; // the polar autumn's light, 1 -> nightMin
    sim.frontN = n;
    sim.front = -1e9; // the storm front's position along n
    sim.botCruise = 28;
    sim.along = along;

    function hint(s) {
        const dir = (x, z) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
        if (s.where === 'river' || s.where === 'bank' || s.where === 'bog') return `by a river, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'sky') return 'in the sky over the far side of the land';
        if (s.where === 'air') return 'flying over the swamp';
        return `on land, ${dir(s.x, s.z)} of the middle`;
    }
    const fireAt = (x, z) => Math.hypot(x - strike.x, z - strike.z);
    sim.burnt = (x, z) => sim.fireR > 0 && fireAt(x, z) < sim.fireR - DAY4.fireBand;
    sim.burning = (x, z) => { if (sim.fireR <= 0) return false; const d = fireAt(x, z); return d < sim.fireR && d > sim.fireR - DAY4.fireBand && world.height(x, z) > 0.5; };
    sim.dead4 = (x, z) => along(x, z) < sim.front;

    function step(s, dt) {
        const c = s.craft;
        s.inFire = false; s.inStorm4 = false;
        // ---------- the wildfire ----------
        if (s.phase === 'swamp') {
            if (fireT0 == null && s.phaseT >= DAY4.fireStart - 4 && !s.fireWarned) { s.fireWarned = true; s.emit('fireWarn'); }
            if (fireT0 == null && s.phaseT >= DAY4.fireStart) {
                fireT0 = s.t;
                s.emit('lightning', { x: strike.x, y: strike.y, z: strike.z, near: Math.max(0, 1 - Math.hypot(c.x - strike.x, c.z - strike.z) / 60), from: 140 });
                s.emit('fire');
            }
            if (fireT0 != null) {
                s.fireR = Math.min(DAY4.fireMax, (s.t - fireT0) * DAY4.fireSpeed);
                for (const q of sites) {
                    if (q.set !== 'swamp' || q === charcoal || q.gone || q.where === 'air') continue;
                    if (fireAt(q.x, q.z) < s.fireR - 4) { q.gone = true; s.emit('burnt', { id: q.id }); }
                }
                // too little left unburnt to finish the act: it is over
                const left = sites.filter((q) => q.set === 'swamp' && !q.gone && !s.entry(q.id)).length;
                if (s.actEntries().length + left < 5 && !s.dead) s.finish(false, 'fire');
                if (charcoal && charcoal.hidden && s.fireR > fireAt(charcoal.x, charcoal.z) + DAY4.fireBand + 6) { charcoal.hidden = false; s.emit('charcoal'); }
                // low in the flames: the heat pounds the craft
                if (!s.dead && s.burning(c.x, c.z) && c.y < world.height(c.x, c.z) + 18) { s.hurt(DAY4.fireHurt * dt, 'fire'); s.inFire = true; }
            }
        }
        // ---------- the polar autumn ----------
        if (s.phase === 'polar') {
            s.daylight = 1 - (1 - DAY4.nightMin) * smooth(clamp01(s.phaseT / DAY4.nightTime));
            if (aurora && aurora.hidden && s.daylight < 0.5) { aurora.hidden = false; s.emit('aurora'); }
        } else if (s.phase === 'dying') s.daylight = Math.min(1, s.daylight + dt * 0.2);
        // ---------- the moving life ----------
        for (const q of sites) {
            if (q.cx == null) continue;
            if (q.id === 'meganeura') {
                q.ang += dt * 0.35;
                q.x = q.cx + Math.cos(q.ang) * 14 + Math.sin(q.ang * 2.3) * 4; q.z = q.cz + Math.sin(q.ang) * 14;
                q.y = world.height(q.x, q.z) + 7 + Math.sin(q.ang * 3) * 1.5;
            } else {
                const sp = q.id === 'arthropleura' ? 0.05 : q.id === 'gorgonopsian' ? 0.06 : 0.035, rr = q.id === 'arthropleura' ? 5 : 12;
                q.ang += dt * sp;
                q.x = q.cx + Math.cos(q.ang) * rr; q.z = q.cz + Math.sin(q.ang) * rr;
                q.y = Math.max(0.2, world.height(q.x, q.z));
            }
        }
        // ---------- the storm front ----------
        if (s.phase === 'dying' && frontT0 != null) {
            s.front = -world.radius - 30 + (s.t - frontT0) * DAY4.frontSpeed;
            // the dying stand: shown as the storms close on it, gone once they pass
            if (dieback && dieback.hidden && !dieback.gone && along(dieback.x, dieback.z) - s.front < 190) { dieback.hidden = false; s.emit('dieback'); }
            if (dieback && !dieback.gone && along(dieback.x, dieback.z) < s.front - 45) { dieback.gone = true; s.emit('forestDead', { id: 'dieback' }); }
            for (const q of sites) {
                if (q.set !== 'dying' || q.gone || q === dieback || q.id === 'lystrosaurus') continue;
                if (along(q.x, q.z) < s.front - 4) {
                    q.gone = true; s.emit('forestDead', { id: q.id });
                    if (q === lastForest && !s.entry(q.id)) s.finish(false, 'forest');
                }
            }
            const d = along(c.x, c.z) - s.front;
            if (!s.dead && d < 0 && d > -60 && c.y < world.height(c.x, c.z) + 30) { s.hurt(DAY4.frontHurt * dt, 'storm'); s.inStorm4 = true; }
        }
    }
    sim.startFire = () => { fireT0 = sim.t - DAY4.fireStart; };

    function gauge(s) {
        if (s.phase === 'swamp') {
            if (s.fireR < 0) return { label: 'Wildfire', value: 0, color: '#fbbf24', note: `lightning in ${Math.max(0, Math.ceil(DAY4.fireStart - s.phaseT))} s` };
            const d = fireAt(s.craft.x, s.craft.z) - s.fireR;
            return { label: 'Wildfire', value: clamp01(s.fireR / DAY4.fireMax), color: '#f97316', note: d > 0 ? `${Math.round(d)} m ahead of it` : 'burnt ground' };
        }
        if (s.phase === 'polar') return { label: 'Daylight', value: s.daylight, color: '#fcd34d', note: s.daylight > 0.6 ? 'autumn' : s.daylight > 0.3 ? 'dusk: use the light' : 'polar night' };
        if (s.phase === 'dying' && lastForest) {
            const d = along(lastForest.x, lastForest.z) - s.front;
            return { label: 'Storm front', value: clamp01(1 - d / (world.radius * 2)), color: '#a3a33a', note: lastForest.gone ? 'stand lost' : `${Math.max(0, Math.round(d))} m to the last stand` };
        }
        return null;
    }
    function toasts(s) {
        const out = [];
        if (s.phase === 'swamp' && s.fireR < 0 && s.phaseT > DAY4.fireStart - 8) out.push({ kind: 'warn', text: 'Dry lightning over the swamp: a fire is coming' });
        if (s.inFire) out.push({ kind: 'bad', text: 'In the flames: climb out of the heat' });
        if (s.phase === 'polar' && s.daylight < 0.45 && !s.craft.light) out.push({ kind: 'warn', text: 'It is getting dark: switch on the searchlight (L)' });
        if (s.inStorm4) out.push({ kind: 'bad', text: 'Under the acid storm: get out ahead of it' });
        return out;
    }
    function emptyWhy(s) {
        const c = s.craft;
        const nearQ = (q) => q && Math.hypot(q.x - c.x, q.z - c.z) < 70;
        const gone = sites.find((q) => q.gone && nearQ(q) && q.set === s.phase);
        if (gone && s.phase === 'swamp') return 'Burnt: the fire has passed here. Photograph what is still ahead of it';
        if (gone && s.phase === 'dying') return 'Dead: the storms have passed here. Get ahead of them';
        if (nearQ(charcoal) && charcoal.hidden) return 'No charcoal yet: the fire has to burn through first';
        return '';
    }

    sim.start();
    return sim;
}

// ---------- the bot ----------
// Keeps out of the flames and the storm; photographs the swamp nearest the
// fire first; in the crisis the last stand comes first.
export function day4Bot(sim) {
    return dayBot(sim, (s, b) => {
        const c = s.craft;
        if (s.inFire || s.inStorm4) return avoidTerrain(s, { mx: 0, my: 0.35, climb: 1, camera: false, boost: s.inStorm4 && c.energy > 0.3, sonar: false, light: false });
        if (c.framing) return null;
        const done = (q) => { const e = s.entry(q.id); return e && e.stars >= 2; };
        const busy = b.target && !done(b.target) && !b.target.gone && !b.target.hidden && b.tries < 3;
        if (s.phase === 'swamp' && !busy && s.fireR > 0) {
            const left = s.sites.filter((q) => !done(q) && q.found && !(b.skip && b.skip.has(q.id)));
            const fd = (q) => Math.hypot(q.x - s.strike.x, q.z - s.strike.z) - s.fireR;
            left.sort((p, q) => (p.where === 'air' ? 999 : fd(p)) - (q.where === 'air' ? 999 : fd(q)));
            // skip what the fire reaches before the craft can
            const ok = left.filter((q) => q.where === 'air' || q.id === 'charcoal' || fd(q) > Math.hypot(q.x - c.x, q.z - c.z) / 9);
            if (ok[0] && ok[0] !== b.target) { b.target = ok[0]; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        if (s.phase === 'dying') {
            const last = s.allSites.find((q) => q.id === 'last-forest');
            if (last && !s.entry('last-forest') && !last.gone && b.target !== last) { b.target = last; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        return null;
    });
}
