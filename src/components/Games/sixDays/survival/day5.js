// Day 5, one continuous level (pure logic, no three.js): "Swarms in the
// waters, flying creatures". One stretch of coast in two ages of reptiles.
//   lagoon     the Late Jurassic, about 150 million years ago: warm, shallow
//              seas among low islands, like the lagoons of Solnhofen. A
//              school of small fish packs into a bait ball and drifts over
//              the sea; ichthyosaurs drive it from below and pterosaurs dive
//              on it from above, until nothing is left. Photograph the hunt
//              before the ball is gone, and the islands' early birds.
//   jump       a time portal: the same coast about 82 million years later
//   cretaceous the end of the Cretaceous, about 68 million years ago: a
//              coastal plain with flowering forests; Triceratops, Edmontosaurus,
//              Tyrannosaurus, the giant pterosaur Quetzalcoatlus walking on
//              the ground, mosasaurs in the sea.
//   impact     66.0 million years ago: the Chicxulub asteroid strikes far
//              away. Molten debris re-enters over the land; the sky heats.
//              Photograph the small animals that will survive (in burrows,
//              in the water) before the sky is too hot to fly.
//   portal     the day's portal
// Observe, don't change history: touching life costs points.
import { createRng, clamp01 } from './core.js';
import { createLandWorld, riverPoint } from './flight/landWorld.js';
import { createDaySim, placer, slopeAt, dayBot } from './dayKit.js';
import { avoidTerrain } from './day1a.js';

export const DAY5 = {
    ballTime: 230, // seconds for the bait ball to be eaten
    ballSpeed: 2.4, // metres per second, its drift
    heatTime: 220, // seconds for the sky to grow too hot
    heatHurt: 0.05, // per second, high in the hot sky
    debrisEvery: 3.2, // seconds between debris strikes at the start
};

export const LAGOON_5A = [
    { id: 'baitball', shown: true, title: 'A bait ball', color: '#b8d8f0', where: 'ball', r: 8, near: 10, far: 40, moving: true, noTouch: true,
        caption: 'Small fish such as Leptolepides, common in the Solnhofen limestone, swam in schools. Packed into a ball, a school is harder for any one hunter to pick from.' },
    { id: 'ichthyosaur', title: 'Ichthyosaurs on the hunt', color: '#7aa0c8', where: 'ball', r: 6, near: 9, far: 32, moving: true, noTouch: true,
        caption: 'Ichthyosaurs were dolphin-shaped marine reptiles that bore live young at sea; Aegirosaurus is known from Solnhofen.' },
    { id: 'rhamphorhynchus', title: 'Rhamphorhynchus diving', color: '#d8a060', where: 'ball', r: 5, near: 8, far: 30, moving: true, noTouch: true, elevOk: false,
        caption: 'Rhamphorhynchus, a long-tailed pterosaur with a tail vane, caught fish at the surface; some fossils have fish in the gut.' },
    { id: 'archaeopteryx', title: 'Archaeopteryx', color: '#c8a870', where: 'island', r: 3, near: 6, far: 24, moving: true,
        caption: 'Archaeopteryx (about 150 million years ago) had feathered wings and also teeth, clawed fingers and a long bony tail: a dinosaur close to the first birds.' },
    { id: 'compsognathus', title: 'Compsognathus', color: '#9a8a5a', where: 'island', r: 3, near: 6, far: 24, moving: true,
        caption: 'Compsognathus was a small, quick, meat-eating dinosaur; one fossil holds a lizard in its belly.' },
    { id: 'ammonites', title: 'Ammonites', color: '#e8c890', where: 'shelf', r: 6, near: 8, far: 30,
        caption: 'Ammonites, relatives of squid in coiled shells, swarmed in Jurassic seas; their fast-changing shells date the rocks.' },
    { id: 'spongereef', title: 'Sponge reef', color: '#d8c070', where: 'shelf', r: 9, near: 11, far: 40,
        caption: 'In the Late Jurassic, glass sponges and microbes built reef mounds on the sea floor of what is now southern Germany.' },
    { id: 'lagoon', title: 'A still, salty lagoon', color: '#8ad0c8', where: 'lagoon', r: 10, near: 12, far: 44,
        caption: 'Behind the reefs, still lagoons grew salty and lost their oxygen at the bottom: whatever sank there lay undisturbed, which is why Solnhofen fossils are so fine.' },
    { id: 'plesiosaur', title: 'Plesiosaur', color: '#6a8aa0', where: 'open', r: 6, near: 9, far: 34, moving: true,
        caption: 'Plesiosaurs swam with four long flippers; many had small heads on very long necks.' },
];
export const CRET_5B = [
    { id: 'flowers', title: 'Flowering forest', color: '#d88ab0', where: 'wood', r: 7, near: 11, far: 40, elevOk: false,
        caption: 'By the end of the Cretaceous, flowering plants such as early relatives of magnolias had spread over the land among conifers and ferns.' },
    { id: 'triceratops', title: 'Triceratops herd', color: '#9a7a4a', where: 'plain', r: 7, near: 11, far: 40, moving: true,
        caption: 'Triceratops (about 68 to 66 million years ago) was a large plant-eater with a bony frill and three horns.' },
    { id: 'tyrannosaurus', title: 'Tyrannosaurus', color: '#8a5a3a', where: 'plain', r: 5, near: 10, far: 36, moving: true,
        caption: 'Tyrannosaurus rex, one of the largest meat-eating dinosaurs, lived in western North America at the very end of the Cretaceous.' },
    { id: 'edmontosaurus', title: 'Edmontosaurus by the river', color: '#7a8a5a', where: 'bank', r: 7, near: 10, far: 36, moving: true,
        caption: 'Edmontosaurus, a duck-billed dinosaur, grazed in herds with batteries of hundreds of grinding teeth.' },
    { id: 'quetzalcoatlus', title: 'Quetzalcoatlus', color: '#c8b0a0', where: 'plain', r: 5, near: 9, far: 34, moving: true,
        caption: 'Quetzalcoatlus, a pterosaur with wings about 10 m across, stood as tall as a giraffe and likely hunted small animals on foot.' },
    { id: 'mosasaur', title: 'Mosasaur', color: '#5a7a8a', where: 'open', r: 6, near: 9, far: 34, moving: true,
        caption: 'Mosasaurs were huge marine lizards, top predators of the Late Cretaceous seas.' },
];
export const IMPACT_5C = [
    { id: 'fireball', shown: true, title: 'The Chicxulub impact', color: '#ffb060', where: 'horizon', r: 30, near: 40, far: 120, noTouch: true, elevOk: false, glow: true, hidden: true, tag: 'debated',
        caption: 'About 66.0 million years ago an asteroid some 10 km wide struck what is now Yucatán, Mexico. How hot the sky grew as its debris fell back is debated.' },
    { id: 'burrow', title: 'A mammal at its burrow', color: '#a88a6a', where: 'ground', r: 3, near: 6, far: 22,
        caption: 'Small mammals such as multituberculates, which could shelter in burrows, survived the extinction; about three quarters of species did not.' },
    { id: 'crocodile', title: 'Crocodile in the river', color: '#6a7a4a', where: 'bank', r: 4, near: 7, far: 26, moving: true,
        caption: 'Crocodiles and turtles came through the extinction, sheltered in fresh water and able to go long without food.' },
    { id: 'turtle', title: 'Turtles in the shallows', color: '#7a8a6a', where: 'shallows', r: 4, near: 7, far: 26,
        caption: 'Freshwater turtles are among the survivors; food chains in rivers ran on dead plant matter while the sky was dark.' },
    { id: 'bird', title: 'Early modern birds', color: '#b8a080', where: 'shore', r: 3, near: 6, far: 24, moving: true,
        caption: 'Birds of the modern kind, such as Asteriornis (about 66.7 million years ago), were already living; ground-dwelling birds came through, the other dinosaurs did not.' },
];

const CAPTIONS = {
    lagoon: 'About 150 million years ago: warm, shallow seas among islands. A school of fish has packed into a bait ball and the hunters are closing in. Photograph the hunt before the ball is eaten.',
    jump0: 'The Jurassic lagoon is in the Field Journal. A time portal opened: through it, the same coast about 82 million years later.',
    cretaceous: 'About 68 million years ago: the last of the dinosaurs on a coastal plain, with flowers in the forests. Photograph them; something is coming.',
    impact: '66.0 million years ago: an asteroid has struck far away. Molten debris is falling back over the land and the sky is heating. Photograph the small animals that will survive, then get out.',
    portal: 'The survivors are in the Field Journal. A time portal opened; ahead, the age of mammals.',
    survived: 'Through the portal with the Field Journal safe: from the Jurassic seas to the end of the dinosaurs.',
    lost: 'All three crafts were lost.',
    'fail-ball': 'The bait ball was eaten before the hunt was in the Field Journal.',
    'fail-heat': 'The sky grew too hot to fly before the survivors were in the Field Journal.',
    timeout: 'The time window closed.',
};

export function createDay5Sim(seed = 1) {
    const world = createLandWorld(seed + 5000, { main: { r: 125, h: 24, d: 165 }, islands: [{ r: 50, h: 15 }, { r: 40, h: 12 }, { r: 32, h: 10 }], rivers: 2, seaFloor: -20 });
    const rng = createRng(seed * 71 + 9);
    const P = placer(world, rng);
    const main = world.islands[0];
    const isles = world.islands.slice(1);
    const len = (r) => r.pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z) : 0), 0);
    const rivers = world.rivers.slice().sort((a, b) => len(b) - len(a));
    const R = rivers[0], R2 = rivers[1] || R;
    const sites = [];
    const add = (spec, p, set, era, extra = {}) => {
        if (!p) return null;
        const s = { ...spec, set, era, x: p.x, y: p.y, z: p.z, found: !!spec.shown, seed: Math.floor(rng() * 1e6), ...extra };
        sites.push(s);
        return s;
    };
    // a spot whose ground lies in [lo, hi], near a centre, gentle enough
    const spot = (cx, cz, dLo, dHi, lo, hi, slopeHi = 4, gap = 30, tries = 3000) => P.pick(() => {
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) > world.radius - 30) return null;
        const h = world.height(x, z);
        if (h < lo || h > hi || slopeAt(world, x, z) > slopeHi) return null;
        return { x, y: h, z };
    }, gap, tries);
    const nearRiver = (r, lo, hi, dLo, dHi) => P.pick(() => {
        const q = riverPoint(r, rng.range(0.3, 0.9));
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d, h = world.height(x, z);
        return h >= lo && h <= hi && slopeAt(world, x, z) < 3.5 ? { x, y: h, z } : null;
    }, 30);

    // ---------- the bait ball's path: a loop over open sea away from the land ----------
    const seaPts = [];
    for (let k = 0; k < 400 && seaPts.length < 6; k++) {
        const q = P.any(world.radius - 60);
        if (world.height(q.x, q.z) < -12 && seaPts.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 70)) seaPts.push(q);
    }
    if (seaPts.length < 3) seaPts.push({ x: -main.x * 0.8, z: -main.z * 0.8 }, { x: -main.x * 0.5 + 60, z: -main.z * 0.5 }, { x: -main.x * 0.6, z: -main.z * 0.6 - 60 });
    // order the points into a loop round their centre
    const cx = seaPts.reduce((s, p) => s + p.x, 0) / seaPts.length, cz = seaPts.reduce((s, p) => s + p.z, 0) / seaPts.length;
    seaPts.sort((p, q) => Math.atan2(p.z - cz, p.x - cx) - Math.atan2(q.z - cz, q.x - cx));
    const ballPath = { pts: seaPts, seg: 0, k: 0 };

    // ---------- act 1: the Jurassic lagoon ----------
    const isle = (i) => isles[i % Math.max(1, isles.length)] || main;
    for (const sp of LAGOON_5A) {
        let p = null, extra = {};
        if (sp.where === 'ball') { p = { x: seaPts[0].x, y: -2.5, z: seaPts[0].z }; extra = { ball: true }; }
        else if (sp.where === 'island') { const I = isle(sp.id === 'archaeopteryx' ? 0 : 1); p = spot(I.x, I.z, 5, I.r * 0.7, 1.2, 12, 3.5); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'shelf') { const I = isle(sp.id === 'ammonites' ? 2 : 0); p = spot(I.x, I.z, I.r * 0.8, I.r * 1.6, -9, -3, 6, 30); if (p && sp.id === 'ammonites') p.y = Math.min(-2.5, p.y + 3); }
        else if (sp.where === 'lagoon') {
            for (let i = 0; i < 3 && !p; i++) { const I = isle(1 + i); p = spot(I.x, I.z, I.r * 0.5, I.r * 1.4, -2.6, -0.3, 4, 26); }
            if (!p) p = spot(main.x, main.z, main.r * 0.6, main.r * 1.3, -2.6, -0.3, 4, 26);
        }
        else if (sp.where === 'open') { p = spot(0, 0, 40, world.radius - 60, -40, -10, 99, 40); if (p) { p.y = -3; extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; } }
        add(sp, p, 'lagoon', 0, extra);
    }
    // ---------- act 2: the end of the Cretaceous ----------
    for (const sp of CRET_5B) {
        let p = null, extra = {};
        if (sp.where === 'wood') p = nearRiver(R, 2, 18, 16, 50);
        else if (sp.where === 'plain') { p = spot(main.x, main.z, 20, main.r * 0.75, 1.5, 14, 2.6, 34); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'bank') { p = nearRiver(R2, 0.6, 5, 7, 18); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'open') { p = spot(main.x, main.z, main.r + 20, main.r + 90, -30, -8, 99, 40); if (p) { p.y = -3; extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; } }
        add(sp, p, 'cretaceous', 1, extra);
    }
    // ---------- act 3: the impact ----------
    for (const sp of IMPACT_5C) {
        let p = null, extra = {};
        if (sp.where === 'horizon') {
            // high over the sea on the far side of the map from the land: the
            // view draws the fireball's glow on the horizon beyond it
            const a = Math.atan2(-main.z, -main.x);
            p = { x: Math.cos(a) * (world.radius - 60), y: 75, z: Math.sin(a) * (world.radius - 60) };
            P.placed.push(p);
        } else if (sp.where === 'ground') p = spot(main.x, main.z, 10, main.r * 0.7, 2, 16, 3, 30);
        else if (sp.where === 'bank') { p = nearRiver(R, 0.4, 3, 5, 12) || nearRiver(R2, 0.4, 4, 5, 18) || nearRiver(R, 0.3, 6, 4, 24); if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 }; }
        else if (sp.where === 'shallows') { const q = riverPoint(R2, 0.88); p = { x: q.x, y: Math.max(-1.2, Math.min(-0.3, q.bed + 0.4)), z: q.z }; P.placed.push(p); }
        else if (sp.where === 'shore') {
            p = spot(main.x, main.z, main.r * 0.6, main.r * 1.2, 0.4, 3.5, 3.5, 26) || nearRiver(R2, 0.4, 4, 6, 24) || spot(main.x, main.z, 10, main.r * 1.2, 0.4, 8, 5, 20);
            if (p) extra = { cx: p.x, cz: p.z, ang: rng() * 6.28 };
        }
        add(sp, p, 'impact', 1, { ...extra, hidden: true });
    }
    const ball = sites.filter((s) => s.ball);
    const ballSite = sites.find((s) => s.id === 'baitball');
    const fireball = sites.find((s) => s.id === 'fireball');

    let ballT0 = null, impactT0 = null;
    const acts = [
        { phase: 'lagoon', era: 0, title: 'The Jurassic Seas', label: 'Photograph the hunt at the bait ball', caption: CAPTIONS.lagoon, need: 6, time: 330, sites: 'lagoon', then: 'jump',
            objective: (s) => (!s.entry('baitball') ? null : s.actEntries().length >= 5 ? 'One more for the Field Journal' : null),
            done: (s) => !!s.entry('baitball'), onStart: (s) => { ballT0 = s.t; } },
        { phase: 'cretaceous', era: 1, title: 'The Last Dinosaurs', label: 'Photograph the life of the coastal plain', caption: CAPTIONS.cretaceous, need: 5, time: 330, sites: 'cretaceous', then: 'next' },
        { phase: 'impact', era: 1, title: 'The Impact', label: 'Photograph the survivors before the sky is too hot', caption: CAPTIONS.impact, need: 3, time: 260, sites: 'impact', then: 'portal',
            onStart: (s) => {
                impactT0 = s.t;
                for (const q of s.allSites) if (q.set === 'impact') q.hidden = false;
                s.debrisCd = 5;
                s.emit('chicxulub', fireball ? { x: fireball.x, y: fireball.y, z: fireball.z } : {});
            } },
    ];

    const sim = createDaySim(seed, {
        day: 5, world, captions: CAPTIONS, acts, sites,
        species: LAGOON_5A.length + CRET_5B.length + IMPACT_5C.length,
        era0Level: 'day5a', era1Level: 'day5b',
        stars: { two: [12, 2], three: [14, 2.4] },
        hintName: (s) => hint(s),
        emptyWhy: (s) => emptyWhy(s),
        debrisEvery: (s) => (s.phase === 'impact' ? DAY5.debrisEvery * (1 - 0.4 * s.heat) : 1e9),
        aimed: (s) => (s.phase === 'impact' ? 0.25 : 0),
        step: (s, dt) => step(s, dt),
        gauge: (s) => gauge(s),
        yearsAgo: (s) => (s.era === 0 ? 'About 150 million years ago' : 'About 68 million years ago'),
        toasts: (s) => toasts(s),
        ambient: (s, site) => (site.glow ? 1 : s.phase === 'impact' ? 1 - 0.35 * s.heat : 1),
    });
    sim.ball = 1; // the bait ball's size, 1 -> 0
    sim.heat = 0; // the sky's heat in the impact act, 0 -> 1
    sim.ballPath = ballPath;
    sim.main = main;
    sim.botCruise = 24;

    function hint(s) {
        const dir = (x, z) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
        if (s.where === 'ball') return 'out in the open sea, drifting';
        if (s.where === 'horizon') return 'in the sky over the far sea';
        if (s.where === 'island' || s.where === 'lagoon') return `on an island, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'shelf') return `in the shallow sea round an island, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'open') return `in the open sea, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'bank' || s.where === 'shallows') return `by a river, ${dir(s.x, s.z)} of the middle`;
        return `on the land, ${dir(s.x, s.z)} of the middle`;
    }

    function step(s, dt) {
        const c = s.craft;
        s.hot = false;
        // ---------- the bait ball: drifts round its loop, shrinking ----------
        if (s.phase === 'lagoon' && ballT0 != null && s.ball > 0) {
            s.ball = Math.max(0, 1 - (s.t - ballT0) / DAY5.ballTime);
            const pts = ballPath.pts, A = pts[ballPath.seg % pts.length], B = pts[(ballPath.seg + 1) % pts.length];
            const L = Math.max(1, Math.hypot(B.x - A.x, B.z - A.z));
            ballPath.k += (DAY5.ballSpeed * dt) / L;
            if (ballPath.k >= 1) { ballPath.k -= 1; ballPath.seg++; }
            const bx = A.x + (B.x - A.x) * ballPath.k, bz = A.z + (B.z - A.z) * ballPath.k;
            ballPath.dx = (B.x - A.x) / L; ballPath.dz = (B.z - A.z) / L;
            for (const q of ball) {
                if (q.id === 'baitball') { q.x = bx; q.z = bz; q.y = -2.2; }
                if (q.id === 'ichthyosaur') { const a = s.t * 0.5; q.x = bx + Math.cos(a) * 9; q.z = bz + Math.sin(a) * 9; q.y = -4; }
                if (q.id === 'rhamphorhynchus') { const a = -s.t * 0.4; q.x = bx + Math.cos(a) * 7; q.z = bz + Math.sin(a) * 7; q.y = 4 + Math.abs(Math.sin(s.t * 0.7)) * 5; }
            }
            if (s.ball <= 0) {
                for (const q of ball) { q.gone = true; s.emit('ballGone', { id: q.id }); }
                if (!s.entry('baitball') && !s.dead) s.finish(false, 'ball');
            }
        }
        // ---------- the moving life ----------
        for (const q of sites) {
            if (q.cx == null) continue;
            const sea = q.where === 'open';
            const sp = sea ? 0.05 : q.id === 'archaeopteryx' || q.id === 'compsognathus' || q.id === 'bird' ? 0.09 : q.id === 'tyrannosaurus' ? 0.045 : 0.03;
            const rr = sea ? 14 : q.where === 'island' || q.id === 'bird' ? 4 : q.where === 'bank' ? 5 : 10;
            q.ang += dt * sp;
            q.x = q.cx + Math.cos(q.ang) * rr; q.z = q.cz + Math.sin(q.ang) * rr;
            q.y = sea ? -3 : Math.max(0.2, world.height(q.x, q.z));
        }
        // ---------- the impact: the sky heats, then it is too hot ----------
        if (s.phase === 'impact' && impactT0 != null) {
            s.heat = clamp01((s.t - impactT0) / DAY5.heatTime);
            if (!s.dead && c.y > world.height(c.x, c.z) + 45 && s.heat > 0.3) { s.hurt(DAY5.heatHurt * s.heat * dt, 'heat'); s.hot = true; }
            if (s.heat >= 1 && !s.dead) s.finish(false, 'heat');
        }
    }
    function gauge(s) {
        if (s.phase === 'lagoon') return { label: 'Bait ball', value: s.ball, color: '#7dd3fc', note: s.ball > 0.5 ? 'the hunt is on' : s.ball > 0.2 ? 'shrinking fast' : 'almost gone' };
        if (s.phase === 'impact') return { label: 'Sky heat', value: s.heat, color: '#fb923c', note: s.heat < 0.3 ? 'debris falling' : s.heat < 0.7 ? 'fly low: the sky is hot' : 'nearly too hot to fly' };
        return null;
    }
    function toasts(s) {
        const out = [];
        if (s.phase === 'lagoon' && s.ball < 0.25 && !s.entry('baitball')) out.push({ kind: 'warn', text: 'The bait ball is nearly gone' });
        if (s.hot) out.push({ kind: 'bad', text: 'The sky is hot up here: fly low' });
        if (s.phase === 'impact' && s.phaseT < 12) out.push({ kind: 'warn', text: 'Debris incoming: dodge the warning rings' });
        return out;
    }
    function emptyWhy(s) {
        if (s.phase === 'lagoon' && s.ball <= 0) return 'The bait ball is gone: the hunters have moved on';
        return '';
    }

    sim.start();
    return sim;
}

// ---------- the bot ----------
// The bait ball first (it will not wait), then the rest nearest-first; in
// the impact it keeps low out of the hot sky.
export function day5Bot(sim) {
    return dayBot(sim, (s, b) => {
        const c = s.craft;
        if (s.hot) return avoidTerrain(s, { mx: 0, my: 0.3, climb: -1, camera: false, boost: false, sonar: false, light: false });
        if (c.framing) return null;
        if (s.phase === 'lagoon') {
            const left = ['baitball', 'ichthyosaur', 'rhamphorhynchus'].map((id) => s.allSites.find((q) => q.id === id)).filter((q) => q && !q.gone && !(s.entry(q.id) && s.entry(q.id).stars >= 2));
            if (left[0] && (!b.target || !b.target.ball || b.target.gone || (s.entry(b.target.id) && s.entry(b.target.id).stars >= 2)) && !(b.skip && b.skip.has(left[0].id))) { b.target = left[0]; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        return null;
    });
}
