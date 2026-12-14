// Day 3, one continuous level (pure logic, no three.js): "Dry land and
// seed", from the first wide land to the first forests and their crisis.
//   land       about 2.2 billion years ago: bare continents, rivers running
//              over rock with no plants to hold it. A flash flood starts at
//              the head of the survey river and races down it: photograph
//              the river's places before the flood reaches them.
//   jump       a time portal: the same land about 1.8 billion years later
//   forest     the Middle and Late Devonian, about 385 to 375 million years
//              ago: the first forests (cladoxylopsids, Archaeopteris), spore
//              clouds, a lobe-finned fish with limb-like fins in the
//              shallows, great reefs offshore, rivers held by roots
//   kellwasser the forests' runoff feeds blooms at the river mouths and the
//              sea loses its oxygen (the Kellwasser crisis, about 372 million
//              years ago): dead water spreads from the mouths toward the
//              reefs. Photograph the last living reef before it is reached,
//              and the first seed plants on land.
//   portal     the day's portal; the Hangenberg cooling follows (about 359
//              million years ago).
// Observe, don't change history: touching life costs points.
import { createRng, clamp01 } from './core.js';
import { createLandWorld, riverPoint } from './flight/landWorld.js';
import { createDaySim, placer, slopeAt, dayBot } from './dayKit.js';
import { fwdX, fwdZ } from './flight/craft.js';
import { avoidTerrain } from './day1a.js';

export const DAY3 = {
    floodStart: 15, // seconds into the first act
    floodTime: 120, // seconds for the flood to run from source to mouth
    floodHurt: 0.3, // per second, inside the flood surge
    anoxTime: 140, // seconds for the dead water to spread to its full reach
    anoxMax: 330, // metres from the river mouths
    sporeEvery: 34, // the canopy releases a spore cloud this often
};

// the journal entries: what such places and life are known from today
export const LAND_3A = [
    { id: 'falls', title: 'Waterfall on bare rock', color: '#9fd8ff', where: 'river', rt: 'falls', r: 6, near: 10, far: 34, elevOk: false,
        caption: 'With no plants and no soil to hold it, rain on the early continents ran off fast over bare rock, cutting gorges and falls.' },
    { id: 'rust', title: 'Rust-red weathered rock', color: '#d0603a', where: 'slope', r: 7, near: 10, far: 36,
        caption: 'After oxygen rose in the air, iron in rock exposed on land rusted as it weathered; red beds from about 2.2 billion years ago on record it.' },
    { id: 'braided', title: 'Braided river', color: '#c9b48a', where: 'river', rt: 0.62, r: 10, near: 14, far: 46,
        caption: 'Without roots to hold the banks, early rivers spread into many shallow, shifting channels round bars of gravel.' },
    { id: 'delta', title: 'River mouth', color: '#d8c79a', where: 'mouth', rt: 0.985, r: 9, near: 12, far: 42,
        caption: 'Where a river meets the sea it slows and drops its sand and mud, building a delta.' },
    { id: 'plume', shown: true, title: 'Muddy plume in the sea', color: '#b8925a', where: 'sea', r: 14, near: 18, far: 70, hidden: true, noTouch: true,
        caption: 'A flood carries weathered rock out to sea: a brown plume of mud, with dissolved minerals that feed life along the coast.' },
    { id: 'land-mats', title: 'Crust on damp ground', color: '#7c8a52', where: 'flat', r: 7, near: 9, far: 30, tag: 'debated',
        caption: 'Old soils of this age hold signs of microbial life on land, as thin crusts on damp ground; how widespread it was is debated.' },
];
export const FOREST_3B = [
    { id: 'archaeopteris', title: 'Archaeopteris', color: '#4f8a3a', where: 'wood', r: 6, near: 11, far: 38, elevOk: false,
        caption: 'Archaeopteris (about 385 to 360 million years ago) was among the first trees with true wood and leafy, fern-like branches. It spread by spores, not seeds.' },
    { id: 'cladoxylopsid', title: 'Cladoxylopsid grove', color: '#8aa04a', where: 'lowland', r: 7, near: 11, far: 38, elevOk: false,
        caption: 'The oldest known forests (Gilboa, New York, about 385 million years ago) were of cladoxylopsid trees such as Wattieza: tall trunks crowned with branchlets, without leaves.' },
    { id: 'spores', shown: true, title: 'Spore cloud over the canopy', color: '#e8d47a', where: 'air', r: 8, near: 14, far: 50, elevOk: false, moving: true, noTouch: true,
        caption: 'Devonian trees released their spores to the wind, in clouds that drifted over the forest. Seeds were still to come.' },
    { id: 'tiktaalik', title: 'Tiktaalik in the shallows', color: '#6fae9a', where: 'shallows', r: 4, near: 7, far: 26, moving: true,
        caption: 'Tiktaalik (about 375 million years ago) was a fish with sturdy, limb-like fins, a neck and lungs, living in shallow streams and pools.' },
    { id: 'reef', title: 'Devonian reef', color: '#f09a6a', where: 'shelf', r: 11, near: 12, far: 44,
        caption: 'Devonian seas held some of the largest reefs in Earth\'s history, built by stromatoporoid sponges and corals.' },
    { id: 'meander', title: 'River held by roots', color: '#6fa0c8', where: 'river', rt: 0.8, r: 9, near: 14, far: 48,
        caption: 'Once roots held the banks, rivers began to run in single channels that wind across the plain in meanders.' },
];
export const CRISIS_3C = [
    { id: 'bloom', shown: true, title: 'Bloom at a river mouth', color: '#8fd06a', where: 'sea', r: 16, near: 20, far: 70, tag: 'debated', noTouch: true,
        caption: 'Nutrients washed off the new forested land may have fed blooms at the river mouths; it is one proposed cause of the Late Devonian crises (debated).' },
    { id: 'dead-water', shown: true, title: 'Dead water', color: '#6a5a8a', where: 'sea', r: 8, near: 8, far: 40, noTouch: true,
        caption: 'In the Kellwasser crisis (about 372 million years ago) the seas lost their oxygen and black mud settled on the floor; reef life was hit hard.' },
    { id: 'seed', title: 'First seed plant', color: '#c7d65a', where: 'wood', r: 5, near: 8, far: 30, elevOk: false,
        caption: 'True seeds appear near the end of the Devonian, in seed ferns such as Elkinsia (about 365 million years ago).' },
    { id: 'last-reef', title: 'The last living reef', color: '#ff8a7a', where: 'shelf', r: 11, near: 12, far: 44,
        caption: 'Reefs that once covered vast areas shrank in the Late Devonian crises and took millions of years to return.' },
];

const CAPTIONS = {
    land: 'Dry land, about 2.2 billion years ago: bare rock and rivers. A flash flood is coming down the river: photograph its places before the flood reaches them, then its plume in the sea.',
    jump0: 'The new land is in the Field Journal. A time portal opened: through it, the same land about 1.8 billion years later.',
    forest: 'About 380 million years ago: the first forests. Photograph the trees, their spores, the life in the shallows and the reefs offshore.',
    kellwasser: 'The Kellwasser crisis: runoff from the forests feeds blooms, and the sea loses its oxygen. Dead water spreads from the river mouths: reach the last living reef first.',
    portal: 'The last reef is in the Field Journal. A time portal opened; behind you the Hangenberg cooling begins (about 359 million years ago).',
    survived: 'Through the portal with the Field Journal safe: from bare rock to the first forests and seeds.',
    lost: 'All three crafts were lost.',
    'fail-reef': 'The dead water reached the last living reef before it was in the Field Journal.',
    timeout: 'The time window closed.',
};

export function createDay3Sim(seed = 1) {
    const world = createLandWorld(seed, { rivers: 3 });
    const rng = createRng(seed * 59 + 3);
    const P = placer(world, rng);
    // the survey river: the longest
    const len = (r) => r.pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z) : 0), 0);
    const rivers = world.rivers.slice().sort((a, b) => len(b) - len(a));
    const R = rivers[0], R2 = rivers[1] || R, R3 = rivers[2] || R2;
    const mouths = world.rivers.map((r) => r.mouth);
    const sites = [];
    const add = (spec, p, set, era, extra = {}) => {
        if (!p) return null;
        const s = { ...spec, set, era, x: p.x, y: p.y, z: p.z, found: !!spec.shown, seed: Math.floor(rng() * 1e6), ...extra };
        sites.push(s);
        return s;
    };
    const onRiver = (r, t) => { const q = riverPoint(r, t); return { x: q.x, y: Math.max(q.bed + 0.3, 0), z: q.z, dx: q.dx, dz: q.dz }; };
    // a place near a river, on land, passing a test of height and slope
    const nearRiver = (r, lo, hi, dLo, dHi, slopeLo, slopeHi, gap = 30) => P.pick(() => {
        const q = riverPoint(r, rng.range(0.25, 0.92));
        const a = rng() * Math.PI * 2, d = rng.range(dLo, dHi);
        const x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
        const h = world.height(x, z), sl = slopeAt(world, x, z);
        if (h < lo || h > hi || sl < slopeLo || sl > slopeHi) return null;
        return { x, y: h, z };
    }, gap);

    // ---------- act 1: the bare land ----------
    for (const sp of LAND_3A) {
        let p = null, extra = {};
        if (sp.where === 'river' || sp.where === 'mouth') {
            const t = sp.rt === 'falls' ? (R.falls + 0.6) / (R.pts.length - 1) : sp.rt;
            p = onRiver(R, t);
            P.placed.push(p);
            extra = { rt: t, river: R.id, dir: Math.atan2(p.dz, p.dx) };
            if (sp.id === 'falls') { const top = riverPoint(R, (R.falls - 0.4) / (R.pts.length - 1)); extra.top = top.bed; p.y = Math.max(p.y, 0) + 3; }
        } else if (sp.where === 'sea') {
            const m = R.mouth, pm = R.pts[R.pts.length - 4];
            const a = Math.atan2(m.z - pm.z, m.x - pm.x);
            p = { x: m.x + Math.cos(a) * 34, y: 0, z: m.z + Math.sin(a) * 34 };
            P.placed.push(p);
            extra = { rt: 1.0 };
        } else if (sp.where === 'slope') p = nearRiver(R, 6, 30, 22, 55, 3.5, 14);
        else if (sp.where === 'flat') p = nearRiver(R, 0.8, 4, 16, 50, 0, 2.2);
        add(sp, p, 'land', 0, extra);
    }
    // ---------- act 2: the forests ----------
    for (const sp of FOREST_3B) {
        let p = null, extra = {};
        if (sp.where === 'wood') p = nearRiver(R2, 3, 18, 18, 50, 0, 3.5);
        else if (sp.where === 'lowland') p = nearRiver(R, 1.5, 8, 14, 36, 0, 3);
        else if (sp.where === 'air') { const q = nearRiver(R, 4, 25, 20, 60, 0, 6); if (q) p = { ...q, y: q.y + 22 }; extra = { cx: p && p.x, cz: p && p.z, spin: rng() < 0.5 ? 1 : -1 }; }
        else if (sp.where === 'shallows') {
            const m = R3.mouth, pm = riverPoint(R3, 0.93);
            p = { x: pm.x + (m.x - pm.x) * 0.5, y: -0.4, z: pm.z + (m.z - pm.z) * 0.5 };
            P.placed.push(p);
            extra = { cx: p.x, cz: p.z, ang: 0 };
        } else if (sp.where === 'shelf') p = shelfSpot(80);
        else if (sp.where === 'river') { p = onRiver(R2, sp.rt); P.placed.push(p); }
        add(sp, p, 'forest', 1, extra);
    }
    // ---------- act 3: the crisis ----------
    function shelfSpot(minMouth, far = false) {
        let best = null, bd = -1;
        for (let k = 0; k < (far ? 8 : 1); k++) {
            const p = P.pick(() => {
                const q = P.any(world.radius - 40);
                const h = world.height(q.x, q.z);
                if (h < -6.5 || h > -2.6) return null;
                if (mouths.some((m) => Math.hypot(m.x - q.x, m.z - q.z) < minMouth)) return null;
                return { x: q.x, y: h, z: q.z };
            }, 40, 4000);
            if (!p) continue;
            const d = Math.min(...mouths.map((m) => Math.hypot(m.x - p.x, m.z - p.z)));
            if (d > bd) { if (best) P.placed.splice(P.placed.indexOf(best), 1); best = p; bd = d; } else P.placed.splice(P.placed.indexOf(p), 1);
        }
        return best;
    }
    for (const sp of CRISIS_3C) {
        let p = null, extra = {};
        if (sp.id === 'bloom') {
            const m = R2.mouth, pm = R2.pts[R2.pts.length - 4];
            const a = Math.atan2(m.z - pm.z, m.x - pm.x);
            p = { x: m.x + Math.cos(a) * 40, y: 0, z: m.z + Math.sin(a) * 40 };
            P.placed.push(p);
        } else if (sp.id === 'dead-water') { p = { x: R.mouth.x, y: 0, z: R.mouth.z }; P.placed.push(p); } // a moving front (moveFront)
        else if (sp.id === 'seed') p = nearRiver(R3, 2, 16, 16, 45, 0, 3.5);
        else if (sp.id === 'last-reef') p = shelfSpot(140, true);
        add(sp, p, 'crisis', 1, { ...extra, hidden: true });
    }
    const dead = sites.find((s) => s.id === 'dead-water');
    const lastReef = sites.find((s) => s.id === 'last-reef');
    const reef = sites.find((s) => s.id === 'reef');

    let floodT0 = null, anoxT0 = null;
    const acts = [
        { phase: 'land', era: 0, title: 'The New Land', label: 'Race the flood down the river',
            objective: (s) => (s.actEntries().length >= 4 && !s.entry('plume') ? 'Wait for the flood\'s plume at the river mouth' : null), caption: CAPTIONS.land, need: 5, time: 330, sites: 'land', then: 'jump', done: (s) => !!s.entry('plume'),
            onStart: () => { floodT0 = null; } },
        { phase: 'forest', era: 1, title: 'The First Forests', label: 'Photograph the first forests', caption: CAPTIONS.forest, need: 5, time: 360, sites: 'forest', then: 'next' },
        { phase: 'kellwasser', era: 1, title: 'The Kellwasser Crisis', label: 'Reach the last living reef', caption: CAPTIONS.kellwasser, need: 3, time: 240, sites: 'crisis', then: 'portal',
            onStart: (s) => { anoxT0 = s.t; for (const q of s.allSites) if (q.set === 'crisis' && q !== dead) q.hidden = false; s.emit('anoxia'); } },
    ];

    const sim = createDaySim(seed, {
        day: 3, world, captions: CAPTIONS, acts, sites,
        species: LAND_3A.length + FOREST_3B.length + CRISIS_3C.length,
        era0Level: 'day3a', era1Level: 'day3b',
        stars: { two: [11, 2], three: [13, 2.4] },
        hintName: (s) => hint(s),
        emptyWhy: (s) => emptyWhy(s),
        lightning: (s) => (s.phase === 'land' && floodT0 != null && s.t - floodT0 < 70 ? [14, 26] : null),
        step: (s, dt) => step(s, dt),
        gauge: (s) => gauge(s),
        yearsAgo: (s) => (s.era === 0 ? 'About 2.2 billion years ago' : 'About 380 million years ago'),
        toasts: (s) => toasts(s),
        portalAt: () => {
            const c = sim.craft;
            const x = c.x + fwdX(c.yaw) * 70, z = c.z + fwdZ(c.yaw) * 70;
            return { x, y: Math.max(c.y, world.height(x, z) + 18, 22), z };
        },
    });
    sim.R = R;
    sim.mouths = mouths;
    sim.flood = -1; // the flood's front, as a river fraction (-1: not yet)
    sim.anoxR = 0; // how far the dead water has spread from the mouths
    sim.sporeT = 0;
    sim.botCruise = 30;

    function hint(s) {
        const dir = (x, z) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
        if (s.where === 'river' || s.where === 'mouth') return `on the river that runs ${dir(s.x - (s.river != null ? world.rivers[s.river].source.x : 0), s.z - (s.river != null ? world.rivers[s.river].source.z : 0))}`;
        if (s.where === 'sea') return 'in the sea off a river mouth';
        if (s.where === 'shelf') return `on the shelf, ${dir(s.x, s.z)} of the middle`;
        if (s.where === 'air') return 'over the forest';
        return `on land, ${dir(s.x, s.z)} of the middle`;
    }

    // ---------- the flood ----------
    const surgeAt = (s) => (floodT0 == null ? -1 : (s.t - floodT0) / DAY3.floodTime);
    // ---------- the dead water ----------
    const mouthDist = (x, z) => Math.min(...mouths.map((m) => Math.hypot(m.x - x, m.z - z)));
    sim.mouthDist = mouthDist;
    sim.deadAt = (x, z) => sim.anoxR > 0 && world.height(x, z) < -0.5 && mouthDist(x, z) < sim.anoxR - 6 * Math.sin(x * 0.05 + z * 0.04);
    // the front of the dead water, on its way from the survey river's mouth to the last reef
    function moveFront(s) {
        if (!dead || !lastReef) return;
        const m = R.mouth, dx = lastReef.x - m.x, dz = lastReef.z - m.z, L = Math.hypot(dx, dz) || 1;
        const k = Math.min(s.anoxR, L - 14) / L;
        dead.x = m.x + dx * k; dead.z = m.z + dz * k; dead.y = 0;
        if (dead.hidden && s.anoxR > 30) { dead.hidden = false; s.emit('deadWater'); }
    }

    function step(s, dt) {
        const c = s.craft;
        if (s.phase === 'land') {
            if (floodT0 == null && s.phaseT >= DAY3.floodStart) { floodT0 = s.t; s.emit('floodWarn'); }
            s.flood = surgeAt(s);
            for (const q of sites) {
                if (q.set !== 'land' || q.rt == null) continue;
                if (q.id === 'plume') { if (q.hidden && s.flood >= 1) { q.hidden = false; s.emit('plume'); } continue; }
                if (!q.gone && s.flood >= q.rt - 0.02) { q.gone = true; s.emit('flooded', { id: q.id }); }
            }
            // inside the surge: the brown water pounds the craft
            if (s.flood > 0 && s.flood < 1.05 && !s.dead && c.y < 30) {
                const r = world.riverAt(c.x, c.z, 20);
                if (r && r.river === R && r.d < r.w + 6 && Math.abs(r.t - s.flood) < 0.035 && c.y < r.bed + 6) {
                    s.hurt(DAY3.floodHurt * dt, 'flood');
                    s.inFlood = true;
                } else s.inFlood = false;
            } else s.inFlood = false;
        } else s.inFlood = false;
        // the canopy lets go of a spore cloud every so often; it drifts in a slow circle
        const sp = sites.find((q) => q.id === 'spores');
        if (sp && sp.cx != null) {
            s.sporeT += dt;
            const a = s.t * 0.05 * sp.spin;
            sp.x = sp.cx + Math.cos(a) * 18; sp.z = sp.cz + Math.sin(a) * 18;
            sp.y = Math.max(world.height(sp.x, sp.z) + 20, 18);
        }
        const tk = sites.find((q) => q.id === 'tiktaalik');
        if (tk && tk.cx != null) {
            tk.ang += dt * 0.12;
            tk.x = tk.cx + Math.cos(tk.ang) * 3; tk.z = tk.cz + Math.sin(tk.ang) * 3;
            tk.y = Math.min(-0.3, world.height(tk.x, tk.z) + 0.3);
        }
        if (s.phase === 'kellwasser' && anoxT0 != null) {
            const k = clamp01((s.t - anoxT0) / DAY3.anoxTime);
            s.anoxR = DAY3.anoxMax * (1 - Math.pow(1 - k, 1.4));
            moveFront(s);
            for (const q of [reef, lastReef]) {
                if (q && !q.gone && mouthDist(q.x, q.z) < s.anoxR) { q.gone = true; s.emit('reefDead', { id: q.id }); if (q === lastReef && !s.entry(q.id)) s.finish(false, 'reef'); }
            }
        }
    }
    sim.startFlood = () => { floodT0 = sim.t - DAY3.floodStart; };
    sim.floodNow = () => floodT0;

    function gauge(s) {
        if (s.phase === 'land') {
            if (s.flood < 0) return { label: 'Flood', value: 0, color: '#7dd3fc', note: `in ${Math.max(0, Math.ceil(DAY3.floodStart - s.phaseT))} s` };
            // where the flood is, and where the craft is, along the river
            const r = world.riverAt(s.craft.x, s.craft.z, 80);
            return { label: 'Flood', value: clamp01(s.flood), color: '#c08a4a', note: r && r.river === R ? (r.t > s.flood ? 'ahead of it' : 'behind it') : '', mark: r && r.river === R ? r.t : null };
        }
        if (s.phase === 'kellwasser' && lastReef) {
            const d = mouthDist(lastReef.x, lastReef.z);
            return { label: 'Dead water', value: clamp01(s.anoxR / d), color: '#8b5cf6', note: lastReef.gone ? 'reef lost' : `${Math.max(0, Math.round(d - s.anoxR))} m to the reef` };
        }
        return null;
    }
    function toasts(s) {
        const out = [];
        if (s.phase === 'land' && s.flood < 0 && s.phaseT > DAY3.floodStart - 6) out.push({ kind: 'warn', text: 'Storm over the river\'s head: a flash flood is coming' });
        if (s.inFlood) out.push({ kind: 'bad', text: 'In the flood surge: climb out of the river' });
        if (s.phase === 'kellwasser' && s.deadAt(s.craft.x, s.craft.z) && s.craft.y < 12) out.push({ kind: 'warn', text: 'Dead water below: no oxygen, no life' });
        return out;
    }
    function emptyWhy(s) {
        const c = s.craft;
        const near = (q) => q && Math.hypot(q.x - c.x, q.z - c.z) < 70;
        const gone = sites.find((q) => q.gone && q.set === 'land' && near(q));
        if (gone && s.phase === 'land') return 'Flooded: the brown water has covered it. Photograph what is still ahead of the flood';
        const plume = sites.find((q) => q.id === 'plume');
        if (near(plume) && plume.hidden) return 'No plume yet: it shows once the flood reaches the sea';
        return '';
    }

    sim.start();
    return sim;
}

// ---------- the bot ----------
// Races the flood: the river's places from the head down, then the rest;
// in the crisis the last reef comes first.
export function day3Bot(sim) {
    return dayBot(sim, (s, b) => {
        const c = s.craft;
        if (s.inFlood) return avoidTerrain(s, { mx: 0, my: 0.3, climb: 1, camera: false, boost: false, sonar: false, light: false });
        if (c.framing) return null;
        const done = (q) => { const e = s.entry(q.id); return e && e.stars >= 2; };
        const busy = b.target && !done(b.target) && !b.target.gone && !b.target.hidden && b.tries < 3;
        if (s.phase === 'land' && !busy) {
            const left = s.sites.filter((q) => !done(q) && !(b.skip && b.skip.has(q.id)));
            left.sort((p, q) => (p.rt ?? 2) - (q.rt ?? 2) || Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z));
            if (left[0] && left[0] !== b.target) { b.target = left[0]; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        if (s.phase === 'kellwasser') {
            const reef = s.allSites.find((q) => q.id === 'last-reef');
            if (reef && !s.entry('last-reef') && !reef.gone && b.target !== reef) { b.target = reef; b.tries = 0; b.spot = null; b.spotAt = null; }
        }
        return null;
    });
}
