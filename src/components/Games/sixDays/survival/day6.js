// Day 6, one continuous level (pure logic, no three.js): "The land fauna".
// One stretch of land in two ages of mammals.
//   grassland  about 12 million years ago, the plains of North America:
//              grass is spreading; three-toed horses, camels, rhinos at a
//              waterhole, gomphotheres, bone-crushing dogs. The herds are
//              shy: fly slowly near them or they bolt (the noise gauge).
//              Far to the west a supervolcano has erupted; its ash cloud is
//              coming. Photograph the waterhole's rhinos before the ash.
//   jump       a time portal: the same land about 12 million years later
//   steppe     the last ice age, about 20,000 years ago: the cold, dry
//              mammoth steppe in front of the ice sheet; mammoths, woolly
//              rhinos, steppe bison, wild horses, cave lions, and people.
//   blizzard   a blizzard rolls off the ice: the wind pushes the craft,
//              the cold is worst high up, the light fails. Photograph how
//              life rides it out, then get out.
//   portal     the last portal: the end of the ice age, the Holocene
// Observe, don't change history: touching life costs points.
import { createRng, clamp01 } from './core.js';
import { createLandWorld, riverPoint } from './flight/landWorld.js';
import { createDaySim, placer, slopeAt, dayBot } from './dayKit.js';
import { avoidTerrain } from './day1a.js';
import { flyTo } from './flight/craft.js';

export const DAY6 = {
    ashStart: 25, // seconds into the grassland before the ash cloud shows
    ashTime: 210, // seconds from then until the ash has buried the land
    noiseR: 45, // metres: how near a shy herd hears the craft
    noiseLow: 30, // metres above the ground: higher up, it is not heard
    quiet: 9, // metres per second: slower than this is quiet
    bolt: 70, // metres a startled herd runs
    blizzardTime: 200, // seconds for the blizzard to grow too strong
    coldHurt: 0.05, // per second, high in the blizzard
    wind: 3.2, // metres per second of drift at full blizzard
};

export const PLAINS_6A = [
    { id: 'grassland', shown: true, title: 'Open grassland', color: '#c8b860', where: 'plain', r: 10, near: 14, far: 48, elevOk: false,
        caption: 'Grasslands spread across the drying continents in the Miocene; grasses that grow back from the base can take grazing that would kill other plants.' },
    { id: 'horses', title: 'Three-toed horses', color: '#b08a5a', where: 'plain', r: 6, near: 10, far: 38, moving: true, shy: true,
        caption: 'Horses such as Cormohipparion still had three toes on each foot, the middle one carrying the weight; their high-crowned teeth stood up to gritty grass.' },
    { id: 'teleoceras', title: 'Rhinos at the waterhole', color: '#8a7a6a', where: 'pond', r: 6, near: 9, far: 34,
        caption: 'Teleoceras was a short-legged, barrel-bodied rhino that may have lived much like a hippo, in and around water.' },
    { id: 'camels', title: 'Camels', color: '#c8a070', where: 'plain', r: 6, near: 10, far: 38, moving: true, shy: true,
        caption: 'Camels first evolved in North America; long-legged Procamelus grazed and browsed these plains.' },
    { id: 'gomphothere', title: 'Gomphotheres', color: '#7a6a5a', where: 'wood', r: 6, near: 10, far: 38, moving: true,
        caption: 'Gomphotheres were relatives of elephants; many had four tusks, two in the upper jaw and two in a long lower jaw.' },
    { id: 'aelurodon', title: 'Bone-crushing dogs', color: '#8a6a4a', where: 'plain', r: 4, near: 8, far: 30, moving: true, shy: true,
        caption: 'Aelurodon belonged to an extinct branch of the dog family with heavy jaws and teeth able to crack bones, a little like hyenas today.' },
    { id: 'crane', title: 'Crowned cranes', color: '#d8d0c0', where: 'pond', r: 3, near: 7, far: 26,
        caption: 'Crowned cranes, now found only in Africa, once lived in North America too; their bones lie with the rhinos at Ashfall in Nebraska.' },
    { id: 'tortoise', title: 'A giant tortoise', color: '#7a7050', where: 'plain', r: 3, near: 6, far: 24,
        caption: 'Large land tortoises lived on these warm plains, a sign that the winters were mild.' },
    { id: 'ashcloud', shown: true, title: 'The ash cloud', color: '#b0a898', where: 'sky', r: 30, near: 40, far: 140, noTouch: true, elevOk: false, hidden: true,
        caption: 'About 12 million years ago the Bruneau-Jarbidge eruption, in Idaho, on the hotspot that lies under Yellowstone today, spread ash 1,600 km east. At Ashfall in Nebraska it buried a waterhole with whole skeletons of rhinos, horses and camels.' },
];
export const STEPPE_6B = [
    { id: 'mammoths', title: 'Woolly mammoths', color: '#8a5a3a', where: 'plain', r: 7, near: 12, far: 44, moving: true,
        caption: 'Woolly mammoths had small ears, a thick coat over a layer of fat, and long curved tusks; they grazed the cold steppe.' },
    { id: 'woollyrhino', title: 'Woolly rhino', color: '#7a6248', where: 'plain', r: 5, near: 9, far: 34, moving: true,
        caption: 'The woolly rhinoceros carried a long flattened front horn, perhaps used to sweep snow off the grass.' },
    { id: 'bison', title: 'Steppe bison', color: '#6a4a30', where: 'plain', r: 6, near: 10, far: 38, moving: true, shy: true,
        caption: 'Steppe bison, larger than today\'s, roamed from Europe to North America across the land bridge of Beringia.' },
    { id: 'wildhorses', title: 'Wild horses', color: '#a8885a', where: 'plain', r: 6, near: 10, far: 38, moving: true, shy: true,
        caption: 'One-toed horses of the steppe: people painted them on cave walls in this ice age.' },
    { id: 'cavelion', title: 'Cave lions', color: '#c8a878', where: 'plain', r: 4, near: 9, far: 32, moving: true,
        caption: 'Cave lions were close relatives of today\'s lions; frozen cubs found in Siberian permafrost still have their fur.' },
    { id: 'reindeer', title: 'Reindeer', color: '#9a8a70', where: 'plain', r: 5, near: 9, far: 34, moving: true, shy: true,
        caption: 'Reindeer herds were a main food of ice-age hunters in Europe.' },
    { id: 'hunters', title: 'Hunters\' camp', color: '#e8a060', where: 'camp', r: 5, near: 12, far: 44, noTouch: true,
        caption: 'Modern humans lived on the mammoth steppe; at Mezhyrich in Ukraine, about 18,000 years ago, they built huts from mammoth bones.' },
    { id: 'icesheet', shown: true, title: 'The ice sheet', color: '#d8eef8', where: 'ice', r: 30, near: 40, far: 140, noTouch: true, elevOk: false,
        caption: 'At the height of the last ice age, about 20,000 years ago, ice sheets kilometres thick covered northern Europe and North America; the sea stood about 120 m lower.' },
];
export const BLIZZARD_6C = [
    { id: 'huddle', title: 'Mammoths in a huddle', color: '#8a5a3a', where: 'plain', r: 6, near: 10, far: 36,
        caption: 'Elephants today close ranks round their calves in danger; mammoths may have sheltered their young the same way.' },
    { id: 'arcticfox', title: 'Arctic fox', color: '#e8e8e0', where: 'snow', r: 3, near: 6, far: 22,
        caption: 'The Arctic fox, with its thick white winter coat, lived on the ice-age steppe and is still alive today.' },
    { id: 'snowyowl', title: 'Snowy owl', color: '#f0f0e8', where: 'snow', r: 3, near: 6, far: 22,
        caption: 'Snowy owls hunted lemmings on the open steppe; they are still found on the Arctic tundra.' },
    { id: 'hut', title: 'A shelter by firelight', color: '#ffb060', where: 'camp', r: 4, near: 9, far: 32, noTouch: true, glow: true,
        caption: 'Fire, sewn clothing and shelters let people live through ice-age winters on the open steppe.' },
];

const CAPTIONS = {
    grassland: 'About 12 million years ago: grass plains under a wide sky. The herds are shy: fly slowly near them. Far to the west a volcano has erupted, and its ash is coming.',
    jump0: 'The grassland is in the Field Journal. A time portal opened: through it, the same land about 12 million years later.',
    steppe: 'About 20,000 years ago, the height of the last ice age: the cold, dry mammoth steppe in front of the ice sheet. Photograph its life.',
    blizzard: 'A blizzard is rolling off the ice sheet. Stay low out of the worst of the wind and cold, and photograph how life rides it out.',
    portal: 'The blizzard is in the Field Journal. The last time portal opened: through it, the ice age ends and the Holocene begins, about 11,700 years ago.',
    survived: 'Through the last portal with the Field Journal safe: from the grasslands to the end of the ice age. The six days are complete.',
    lost: 'All three crafts were lost.',
    'fail-ash': 'The ash buried the waterhole before the rhinos were in the Field Journal.',
    'fail-blizzard': 'The blizzard grew too strong to fly before life in the storm was in the Field Journal.',
    timeout: 'The time window closed.',
};

export function createDay6Sim(seed = 1) {
    const world = createLandWorld(seed + 6000, { main: { r: 150, h: 22, d: 105 }, islands: [{ r: 46, h: 14 }], rivers: 3 });
    const rng = createRng(seed * 83 + 7);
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
    const spot = (cx, cz, dLo, dHi, lo, hi, slopeHi = 3, gap = 34, tries = 3000) => P.pick(() => {
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) > world.radius - 30) return null;
        const h = world.height(x, z);
        if (h < lo || h > hi || slopeAt(world, x, z) > slopeHi || (avoidIce && underIce(x, z))) return null;
        return { x, y: h, z };
    }, gap, tries);
    const nearRiver = (r, lo, hi, dLo, dHi, gap = 30) => P.pick(() => {
        const q = riverPoint(r, rng.range(0.3, 0.9));
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d, h = world.height(x, z);
        return h >= lo && h <= hi && slopeAt(world, x, z) < 3.5 && !(avoidIce && underIce(x, z)) ? { x, y: h, z } : null;
    }, gap);
    const plain = (gap = 34) => spot(main.x, main.z, 10, main.r * 0.8, 1.5, 16, 2.6, gap) || spot(main.x, main.z, 5, main.r * 0.9, 1, 22, 4, 20);
    const moving = (p) => (p ? { cx: p.x, cz: p.z, ang: rng() * 6.28 } : {});
    // the ice sheet lies along the far side of the land from the sea's middle
    const ia = Math.atan2(main.z, main.x);
    const iceP = { x: main.x + Math.cos(ia) * main.r * 0.75, z: main.z + Math.sin(ia) * main.r * 0.75 };
    // a point's place relative to the ice front: lz > 0 is under the ice
    const iceLz = (x, z) => ((x - iceP.x) * Math.cos(ia) + (z - iceP.z) * Math.sin(ia));
    const iceLat = (x, z) => Math.abs(-(x - iceP.x) * Math.sin(ia) + (z - iceP.z) * Math.cos(ia));
    const underIce = (x, z) => iceLz(x, z) > -28 && iceLat(x, z) < 200;
    let avoidIce = false;

    // ---------- act 1: the grassland ----------
    for (const sp of PLAINS_6A) {
        let p = null;
        if (sp.where === 'plain') p = plain();
        else if (sp.where === 'pond') p = nearRiver(R, 0.3, 2.2, 4, 12) || nearRiver(R2, 0.3, 3, 4, 16) || nearRiver(R3, 0.2, 4, 3, 20, 20);
        else if (sp.where === 'wood') p = nearRiver(R2, 1.5, 14, 14, 40) || plain();
        else if (sp.where === 'sky') {
            // the ash cloud comes from the west: low over the land's western edge
            p = { x: main.x - main.r * 0.7, y: 0, z: main.z };
            p.y = Math.max(55, world.height(p.x, p.z) + 45);
            P.placed.push(p);
        }
        add(sp, p, 'grassland', 0, sp.moving ? moving(p) : {});
    }
    // ---------- act 2: the mammoth steppe ----------
    avoidIce = true;
    for (const sp of STEPPE_6B) {
        let p = null;
        if (sp.where === 'plain') p = plain();
        else if (sp.where === 'camp') p = nearRiver(R2, 1.5, 8, 14, 30) || plain();
        else if (sp.where === 'ice') { p = { x: iceP.x, y: 0, z: iceP.z }; p.y = Math.max(40, world.height(p.x, p.z) + 30); P.placed.push(p); }
        add(sp, p, 'steppe', 1, sp.moving ? moving(p) : {});
    }
    // ---------- act 3: the blizzard ----------
    for (const sp of BLIZZARD_6C) {
        let p = null;
        if (sp.where === 'plain') p = plain(26);
        else if (sp.where === 'snow') p = spot(main.x, main.z, 10, main.r * 0.85, 1.5, 24, 3.5, 26) || plain(20);
        else if (sp.where === 'camp') {
            const camp = sites.find((q) => q.id === 'hunters');
            p = camp ? spot(camp.x, camp.z, 24, 60, 1.2, 16, 3, 20) : null;
            p = p || plain(20);
        }
        add(sp, p, 'blizzard', 1, { hidden: true });
    }
    const shy = sites.filter((s) => s.shy);
    const ash = sites.find((s) => s.id === 'ashcloud');
    const wallow = sites.find((s) => s.id === 'teleoceras');

    let grassT0 = null, blizT0 = null;
    const acts = [
        { phase: 'grassland', era: 0, title: 'The Grasslands', label: 'Photograph the plains before the ash', caption: CAPTIONS.grassland, need: 8, time: 330, sites: 'grassland', then: 'jump',
            objective: (s) => (s.actEntries().length >= 4 && !s.entry('teleoceras') ? 'Photograph the rhinos at the waterhole before the ash' : null),
            done: (s) => !!s.entry('teleoceras'), onStart: (s) => { grassT0 = s.t; } },
        { phase: 'steppe', era: 1, title: 'The Mammoth Steppe', label: 'Photograph the life of the ice-age steppe', caption: CAPTIONS.steppe, need: 7, time: 330, sites: 'steppe', then: 'next' },
        { phase: 'blizzard', era: 1, title: 'The Blizzard', label: 'Photograph life in the blizzard, flying low', caption: CAPTIONS.blizzard, need: 4, time: 260, sites: 'blizzard', then: 'portal',
            onStart: (s) => {
                blizT0 = s.t;
                for (const q of s.allSites) if (q.set === 'blizzard') q.hidden = false;
                s.emit('blizzard', {});
            } },
    ];

    const sim = createDaySim(seed, {
        day: 6, world, captions: CAPTIONS, acts, sites,
        species: PLAINS_6A.length + STEPPE_6B.length + BLIZZARD_6C.length,
        era0Level: 'day6a', era1Level: 'day6b',
        stars: { two: [12, 2], three: [14, 2.4] },
        hintName: (s) => hint(s),
        emptyWhy: (s) => emptyWhy(s),
        step: (s, dt) => step(s, dt),
        gauge: (s) => gauge(s),
        yearsAgo: (s) => (s.era === 0 ? 'About 12 million years ago' : 'About 20,000 years ago'),
        toasts: (s) => toasts(s),
        // the last portal opens ahead of the craft, but never over the ice
        portalAt: (s) => {
            const c = s.craft;
            let x = c.x + Math.sin(c.yaw) * 60, z = c.z - Math.cos(c.yaw) * 60;
            const lz = iceLz(x, z);
            if (lz > -40 && iceLat(x, z) < 210) { x -= Math.cos(ia) * (lz + 40); z -= Math.sin(ia) * (lz + 40); }
            return { x, y: Math.min(Math.max(c.y, world.height(x, z) + 16), 90), z };
        },
        ambient: (s, site) => (site.glow ? 1 : s.phase === 'grassland' ? 1 - 0.4 * s.ash : s.phase === 'blizzard' ? 1 - 0.45 * s.blizzard : 1),
    });
    sim.ash = 0; // the ash cloud, 0 -> 1 (the land buried)
    sim.noise = 0; // how much the nearest shy herd has heard, 0 -> 1 (it bolts)
    sim.blizzard = 0; // the blizzard's strength, 0 -> 1 (too strong to fly)
    sim.bolts = 0;
    sim.iceP = iceP;
    sim.iceLz = iceLz;
    sim.underIce = underIce;
    sim.windDir = { x: -Math.cos(ia), z: -Math.sin(ia) }; // off the ice
    sim.main = main;
    sim.botCruise = 24;

    function hint(s) {
        const dir = (x, z) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
        if (s.where === 'pond') return `at a waterhole by a river, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'sky') return 'in the sky to the west';
        if (s.where === 'ice') return 'along the ice sheet at the land\'s far edge';
        if (s.where === 'camp') return `by a river, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'wood') return `in the trees by a river, ${dir(s.x, s.z)} of the middle`;
        return `on the plain, ${dir(s.x, s.z)} of the middle`;
    }

    // a startled herd runs off to a new spot on the plain
    function bolt(s, q) {
        const c = s.craft;
        let best = null;
        for (let k = 0; k < 60 && !best; k++) {
            const away = Math.atan2(q.z - c.z, q.x - c.x) + rng.range(-0.7, 0.7);
            const d = DAY6.bolt * rng.range(0.8, 1.2);
            const x = q.cx + Math.cos(away) * d, z = q.cz + Math.sin(away) * d, h = world.height(x, z);
            if (Math.hypot(x, z) < world.radius - 40 && h > 1.2 && h < 22 && slopeAt(world, x, z) < 3) best = { x, z };
        }
        if (!best) return;
        q.cx = best.x; q.cz = best.z;
        s.bolts++;
        s.emit('bolt', { id: q.id, x: q.x, z: q.z, tx: best.x, tz: best.z });
    }

    function step(s, dt) {
        const c = s.craft;
        s.cold = false;
        // ---------- the herds graze in slow circles; shy ones listen ----------
        for (const q of sites) {
            if (q.cx == null) continue;
            const sp = q.id === 'cavelion' || q.id === 'aelurodon' ? 0.05 : 0.025;
            q.ang += dt * sp;
            // a bolting herd runs to its new centre
            const r = q.shy ? 6 : 8;
            const tx = q.cx + Math.cos(q.ang) * r, tz = q.cz + Math.sin(q.ang) * r;
            const dx = tx - q.x, dz = tz - q.z, d = Math.hypot(dx, dz);
            const v = d > 3 ? 9 : 1.5;
            const k = Math.min(1, (v * dt) / Math.max(d, 1e-6));
            q.x += dx * k; q.z += dz * k;
            q.y = Math.max(0.2, world.height(q.x, q.z));
            q.running = d > 3;
        }
        let near = null, nd = Infinity;
        for (const q of shy) {
            if (q.era !== s.era || q.hidden || q.gone) continue;
            const d = Math.hypot(q.x - c.x, q.z - c.z);
            if (d < nd) { nd = d; near = q; }
        }
        const low = c.y - world.height(c.x, c.z) < DAY6.noiseLow;
        const loud = c.boostT > 0 ? 3 : Math.max(0, (c.speed - DAY6.quiet) / 6);
        if (near && nd < DAY6.noiseR && low && !near.running) s.noise = Math.min(1, s.noise + loud * dt * (1 - nd / DAY6.noiseR + 0.3));
        else s.noise = Math.max(0, s.noise - dt * 0.25);
        s.nearShy = near && nd < DAY6.noiseR * 1.6 ? near : null;
        if (s.noise >= 1 && near) { bolt(s, near); s.noise = 0.3; }
        // ---------- the ice sheet: a wall the craft cannot fly into ----------
        if (s.era === 1) {
            const lz = iceLz(c.x, c.z);
            if (lz > -18 && iceLat(c.x, c.z) < 190 && c.y < 62 + Math.max(0, lz) * 0.12) {
                const k = lz + 18;
                c.x -= Math.cos(ia) * k; c.z -= Math.sin(ia) * k;
            }
        }
        // ---------- the ash cloud ----------
        if (s.phase === 'grassland' && grassT0 != null) {
            const t = s.t - grassT0;
            s.ash = clamp01((t - DAY6.ashStart) / DAY6.ashTime);
            if (ash && ash.hidden && s.ash > 0.02) { ash.hidden = false; s.emit('ash', {}); }
            if (s.ash >= 1 && !s.dead) {
                if (wallow) wallow.gone = true;
                if (!s.entry('teleoceras')) s.finish(false, 'ash');
            }
        }
        // ---------- the blizzard ----------
        if (s.phase === 'blizzard' && blizT0 != null) {
            s.blizzard = clamp01((s.t - blizT0) / DAY6.blizzardTime);
            const b = s.blizzard;
            // the wind off the ice pushes the craft, gusting
            const g = DAY6.wind * b * (0.7 + 0.5 * Math.sin(s.t * 0.9) * Math.sin(s.t * 0.37));
            c.x += s.windDir.x * g * dt; c.z += s.windDir.z * g * dt;
            if (!s.dead && c.y > world.height(c.x, c.z) + 35 && b > 0.25) { s.hurt(DAY6.coldHurt * b * dt, 'cold'); s.cold = true; }
            if (b >= 1 && !s.dead) s.finish(false, 'blizzard');
        }
    }
    function gauge(s) {
        if (s.phase === 'grassland' && s.ash > 0) return { label: 'Ash cloud', value: s.ash, color: '#a8a29e', note: s.ash < 0.4 ? 'coming from the west' : s.ash < 0.8 ? 'ash falling' : 'the waterhole is being buried' };
        if (s.phase === 'blizzard') return { label: 'Blizzard', value: s.blizzard, color: '#e0f2fe', note: s.blizzard < 0.3 ? 'rising' : s.blizzard < 0.7 ? 'fly low: the wind is cold' : 'nearly too strong to fly' };
        if (s.nearShy || s.noise > 0.05) return { label: 'Noise', value: s.noise, color: '#fbbf24', note: s.noise > 0.6 ? 'slow down: the herd is nervous' : 'slow and quiet near the herd' };
        return null;
    }
    function toasts(s) {
        const out = [];
        if (s.noise > 0.6) out.push({ kind: 'warn', text: 'Too loud: slow down near the herd' });
        if (s.phase === 'grassland' && s.ash > 0.7 && !s.entry('teleoceras')) out.push({ kind: 'warn', text: 'The ash is burying the waterhole' });
        if (s.cold) out.push({ kind: 'bad', text: 'The wind is freezing up here: fly low' });
        return out;
    }
    function emptyWhy(s) {
        if (s.nearShy && s.nearShy.running) return 'The herd bolted: you came in too fast';
        return '';
    }

    sim.start();
    return sim;
}

// ---------- the bot ----------
// Slow near shy herds, low in the blizzard, the waterhole before the ash.
export function day6Bot(sim) {
    const inp = dayBot(sim, (s, b) => {
        // the sweep skips the land under the ice sheet
        if (b.grid && !b.iceDone && s.era === 1) { b.grid = b.grid.filter((q) => !s.underIce(q.x, q.z)); b.iceDone = true; }
        if (s.cold) return avoidTerrain(s, { mx: 0, my: 0.3, climb: -1, camera: false, boost: false, sonar: false, light: false });
        if (s.phase === 'grassland' && s.ash > 0.25 && !s.entry('teleoceras')) {
            // the waterhole first: fly to it and ping it if it has not been found yet
            const w = s.allSites.find((q) => q.id === 'teleoceras');
            if (w && !w.found) {
                const c = s.craft, f = flyTo(c, w.x, Math.max(26, s.world.height(w.x, w.z) + 20), w.z, { slowAt: 6 });
                const d = Math.hypot(w.x - c.x, w.z - c.z);
                return avoidTerrain(s, { mx: f.mx, my: Math.max(f.my, 0), climb: f.climb, pitch: f.pitch, camera: false, boost: false, sonar: d < 40 && c.sonarCd <= 0 && c.energy >= 0.25, light: false });
            }
            if (w && b.target !== w && !(b.skip && b.skip.has(w.id))) { b.target = w; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        return null;
    });
    // quiet near a shy herd: slow down when low and close enough to be heard
    if (sim.nearShy) {
        const c = sim.craft, d = Math.hypot(sim.nearShy.x - c.x, sim.nearShy.z - c.z);
        const low = c.y - sim.world.height(c.x, c.z) < DAY6.noiseLow + 8;
        if (d < DAY6.noiseR * 1.2 && low) { inp.my = Math.min(inp.my ?? 0, -0.3); inp.boost = false; }
    }
    return inp;
}
