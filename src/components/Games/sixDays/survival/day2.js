// Day 2, one continuous level (pure logic, no three.js): "The Expanse",
// about 2.5 to 2.3 billion years ago, from the oxygen makers to the ice.
//   flats      photograph the oxygen makers on the tidal flats (day2a.js):
//              stromatolites, oxygen pearls, the iron front, later blooms,
//              among drifting storm cells (flight/storms.js)
//   oxidation  the Great Oxidation Event, lived in place (DAY2B.oxidationTime
//              s): sim.blue goes 0 -> 1, the ochre haze thins and the sky
//              turns blue. The view blends the looks from sim.blue.
//   climb      climb above the storm tops and photograph the changing sky:
//              thin air (less lift, a stall), ultraviolet wear
//   freeze     the Huronian ice closes in toward the hotspot (the big
//              volcano): the icing gauge, steam vents to thaw in, katabatic
//              gusts, snow bands; photograph the last open water
//   portal     a time portal opens low over the refuge: fly through it.
// Observe, don't change history: touching stromatolites or mats, or blasting
// them with the boost wake, costs points.
import { createRng, clamp, clamp01 } from './core.js';
import { createWorld, baseHeight, fbm, flatWeight } from './flight/world.js';
import { createMissionBase, missionScore, meanStars, compassOf, HAZ } from './flight/mission.js';
import { flyTo, fwdX, fwdZ, viewOf, wrapAngle, CRAFT } from './flight/craft.js';
import { guidedStart, photoBot, avoidTerrain, slotsOf } from './day1a.js';
import { createStorms, stepStorms, shadowAt, cellStrength, STORM } from './flight/storms.js';
import { FLATS_2A, BLOOMS_2A, STORM_ENTRY, DAY2A } from './day2a.js';
import { SKY_2B, FREEZE_2B, DAY2B, iceRadius } from './day2b.js';

export const DAY2 = { portalRadius: 7, portalY: 14 };
export const ICE_N = 64;

const CAPTIONS = {
    flats: 'Tidal flats, about 2.5 billion years ago: photograph the oxygen makers. Storm cells drift across; fly around them. Observe, don\'t change history.',
    oxidation: 'The Great Oxidation Event: oxygen from the flats builds up in the air, the organic haze thins and the sky turns blue. Keep flying.',
    climb: 'Climb above the storm tops and photograph the changing sky. The air thins up high: keep your speed, and mind the ultraviolet.',
    freeze: 'The methane greenhouse collapses: ice closes in (the Huronian glaciations). Thaw in steam vents, and photograph the last open water.',
    portal: 'The last open water is in the Field Journal. A time portal opened low over the refuge: fly through it.',
    survived: 'Through the portal with the Field Journal safe: from the oxygen makers to the ice.',
    lost: 'All three crafts were lost.',
    timeout: 'The time window closed.',
};

const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

// sky subjects sit far away in a fixed direction from the craft, like the Sun
function skyDir(az, elev) { return { x: Math.sin(az) * Math.cos(elev), y: Math.sin(elev), z: -Math.cos(az) * Math.cos(elev) }; }

export function createDay2Sim(seed = 1) {
    const world = createWorld(seed, { flats: 3 });
    const rng = createRng(seed * 37 + 11);
    const hot = world.islands[0]; // the hotspot: the big volcano
    const flatIsl = world.islands.filter((i) => i.flatA != null);
    const windA = rng() * Math.PI * 2;
    const storms = createStorms(createRng(seed * 53 + 5), windA);
    let tO = null, tF = null, tP = null; // when the oxidation, freeze, portal began
    const sunAz = rng() * Math.PI * 2;
    const sun = { yaw: sunAz, elev: 0.62, dx: Math.sin(sunAz) * Math.cos(0.62), dy: Math.sin(0.62), dz: -Math.cos(sunAz) * Math.cos(0.62) };
    // the sky subjects: overhead (the blue), the layers (toward the deck, down
    // wind), the last haze (on the horizon away from the Sun)
    const SKYPOS = {
        'sky-blue': { az: sunAz + Math.PI * 0.5, elev: 1.13 },
        'sky-layers': { az: windA + Math.PI / 2, elev: -0.2 },
        'sky-haze': { az: sunAz + Math.PI, elev: 0.02 },
    };

    const sim = createMissionBase(seed, world, {
        phase0: 'flats',
        captions: CAPTIONS,
        start: [0, 16, 0, rng() * Math.PI * 2],
        debrisFirst: Infinity, // no bombardment on day 2
        debrisEvery: () => 1e9,
        aimed: () => 0,
        lightning: [40, 70], // rare far flashes as atmosphere; the cells bring the rest
        ceiling: (s) => s.phase === 'climb' ? DAY2B.ceiling : s.phase === 'freeze' || s.phase === 'portal' ? 150 : DAY2B.ceilingLow,
        get safeAlt() { return sim.phase === 'climb' || sim.phase === 'freeze' || sim.phase === 'portal' ? DAY2B.uvAlt : 0; },
        needsLamp: false,
        timeLimit: () => tO == null ? DAY2A.timeLimit : tF == null ? tO + DAY2B.climbTime : tP == null ? tF + DAY2B.freezeTime : Math.max(tF + DAY2B.freezeTime, tP + DAY2B.portalTime),
        // daylight, dimmed under a storm's rain shadow
        ambient: (s, site) => site.set === 'sky' || site.id === 'thunderstorm' ? 1 : 1 - (1 - STORM.shadowLight) * shadowAt(storms, site.x, site.z),
        // the gimbal looks up by itself for the sky
        searchPitch: (s) => s.craft.y > DAY2B.skyAlt && skyOpen(s) ? 0.6 : undefined,
        subjects: (s) => subjects(s),
        emptyWhy: (s) => emptyWhy(s),
        craftMods: (s) => mods(s),
        onShot(s, site, shot) {
            if (site.set === 'sky') {
                s.record({ id: site.id, title: site.title, caption: site.caption, tag: 'the blue sky', kind: 'sky', color: site.color, day: 2, level: 'day2b' }, shot);
                if (s.phase === 'climb' && skyEntries().length >= DAY2B.skyNeed) startFreeze();
                return;
            }
            if (site.id === 'thunderstorm') {
                s.record({ ...STORM_ENTRY, tag: 'weather', day: 2, level: 'day2a' }, shot);
            } else {
                const tag = site.set === 'bloom' ? 'stylized' : site.set === 'freeze' ? 'the ice' : 'oxygen maker';
                s.record({ id: site.id, title: site.title, caption: site.caption, tag: site.tag || tag, kind: site.kind, color: site.color, day: 2, level: site.level }, shot);
            }
            if (s.phase === 'flats' && flatsEntries().length >= DAY2A.need) startOxidation();
            if (site.id === 'refuge' && (s.phase === 'freeze')) openPortal();
        },
        rate(s, success) {
            const n = s.entries.length, ms = meanStars(s.entries);
            const stars = !success ? 0 : 1 + (n >= 11 && ms >= 2 ? 1 : 0) + (n >= 13 && ms >= 2.4 && s.hull >= 0.4 && s.disturbs === 0 ? 1 : 0);
            return { stars, score: missionScore(s, success), found: n, of: s.species, mean: ms };
        },
    });

    // ---------- the places ----------
    const placed = [];
    const far = (x, z, gap) => placed.every((p) => Math.hypot(p.x - x, p.z - z) > gap) && Math.hypot(x, z) > 30;
    const slope = (x, z) => Math.abs(baseHeight(world, x + 3, z) - baseHeight(world, x - 3, z)) + Math.abs(baseHeight(world, x, z + 3) - baseHeight(world, x, z - 3));
    function pick(test, tries = 4000) {
        for (let i = 0; i < tries; i++) {
            const p = test(i);
            if (p) { placed.push(p); return p; }
        }
        return null;
    }
    // on a tidal flat, in a metre or two of water
    const onFlat = (isl, gap = 26) => pick(() => {
        const a = isl.flatA + rng.range(-isl.flatW, isl.flatW) * 0.8, k = rng.range(1.05, 1.85);
        const x = isl.x + Math.cos(a) * isl.r * k, z = isl.z + Math.sin(a) * isl.r * k;
        const h = baseHeight(world, x, z);
        if (h < -2.4 || h > -0.8 || flatWeight(isl, x, z) < 0.7 || slope(x, z) > 2.5 || !far(x, z, gap) || Math.hypot(x, z) > world.radius - 30) return null;
        return { x, y: h, z, island: isl };
    });
    const flatsSites = [];
    FLATS_2A.forEach((sp, i) => {
        let p = null;
        if (sp.where === 'flat') {
            for (let k = 0; k < flatIsl.length && !p; k++) p = onFlat(flatIsl[(i + k) % flatIsl.length], sp.kind === 'pearls' ? 20 : 26);
        } else {
            // the iron front: where a flat's shelf drops into deeper water
            for (let k = 0; k < flatIsl.length && !p; k++) {
                const isl = flatIsl[(i + k) % flatIsl.length];
                p = pick(() => {
                    const a = isl.flatA + rng.range(-0.6, 0.6) * isl.flatW, kk = rng.range(1.6, 2.6);
                    const x = isl.x + Math.cos(a) * isl.r * kk, z = isl.z + Math.sin(a) * isl.r * kk;
                    const h = baseHeight(world, x, z);
                    if (h < -13.5 || h > -8 || !far(x, z, 30) || Math.hypot(x, z) > world.radius - 35) return null;
                    return { x, y: h, z, island: isl };
                }, 1500);
            }
        }
        if (!p) return;
        flatsSites.push({ ...sp, set: 'flats', level: 'day2a', x: p.x, y: p.y, z: p.z, r: sp.r || 9, near: sp.near || 7, far: sp.far || 24, found: true, island: p.island, seed: Math.floor(rng() * 1e6), untouchable: sp.kind === 'iron' });
    });
    const iron = flatsSites.find((s) => s.kind === 'iron');
    const blooms = [];
    BLOOMS_2A.forEach((sp) => {
        let p;
        if (sp.where === 'iron' && iron) {
            // over the iron front, a little seaward
            const isl = iron.island, a = Math.atan2(iron.z - isl.z, iron.x - isl.x);
            p = { x: iron.x + Math.cos(a) * 14, z: iron.z + Math.sin(a) * 14 };
            placed.push(p);
        } else {
            p = pick(() => {
                const a = rng() * Math.PI * 2, d = rng.range(60, 230);
                const x = Math.cos(a) * d, z = Math.sin(a) * d;
                if (baseHeight(world, x, z) > -10 || !far(x, z, 60) || world.islands.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 1.4 + 20)) return null;
                return { x, y: 0, z };
            });
        }
        if (!p) return;
        blooms.push({ ...sp, set: 'bloom', level: 'day2a', x: p.x, y: 0, z: p.z, r: 20, near: 20, far: 70, found: true, hidden: true, untouchable: true, seed: Math.floor(rng() * 1e6), spin: rng() < 0.5 ? 1 : -1 });
    });
    // the freeze: a glacier on the island nearest the hotspot (close to the
    // steam vents, so it can be reached in the cold), the refuge at the hotspot
    const gap = (q) => Math.hypot(q.x - hot.x, q.z - hot.z) - q.r;
    const glacierIsl = world.islands.slice(1).reduce((m, q) => (gap(q) < gap(m) ? q : m), world.islands[1]);
    const shoreOf = (isl, lo, hi, kLo, kHi, gap) => pick((i) => {
        const a = rng() * Math.PI * 2, k = rng.range(kLo, kHi);
        const x = isl.x + Math.cos(a) * isl.r * k, z = isl.z + Math.sin(a) * isl.r * k;
        const h = baseHeight(world, x, z);
        if (h < lo || h > hi || Math.hypot(x, z) > world.radius - 25 || !far(x, z, gap)) return null;
        if (isl.flatA != null && flatWeight(isl, x, z) > 0.2) return null;
        return { x, y: h, z, island: isl, a };
    }, 3000);
    const freezeSites = [];
    const g = shoreOf(glacierIsl, -1.2, 0.6, 0.75, 1.15, 30);
    if (g) {
        // the glacier comes down the slope behind this point: its head is uphill
        freezeSites.push({ ...FREEZE_2B[1], set: 'freeze', level: 'day2b', x: g.x, y: Math.max(0.3, g.y), z: g.z, r: 10, near: 14, far: 55, found: true, island: glacierIsl, untouchable: true, hidden: true, seed: Math.floor(rng() * 1e6), dir: g.a });
    }
    const rf = shoreOf(hot, -1.6, -0.4, 0.85, 1.3, 20);
    if (rf) freezeSites.push({ ...FREEZE_2B[2], set: 'freeze', level: 'day2b', x: rf.x, y: rf.y, z: rf.z, r: 7, near: 7, far: 26, found: true, island: hot, hidden: true, seed: Math.floor(rng() * 1e6) });
    const glacier = freezeSites.find((s) => s.id === 'glacier');
    const refuge = freezeSites.find((s) => s.id === 'refuge');
    // steam vents on the hotspot's shore, and two lone ones out at sea
    for (let i = 0; i < DAY2B.steamVents; i++) {
        const p = shoreOf(hot, -3, -0.2, 1.0, 1.35, 14);
        if (p) sim.plumes.push({ x: p.x, y: Math.max(p.y, -0.2), z: p.z, r: 4, h: 34, warm: true, kind: 'steam' });
    }
    for (let i = 0; i < DAY2B.loneVents; i++) {
        const p = pick(() => {
            const a = rng() * Math.PI * 2, d = rng.range(120, 230);
            const x = hot.x + Math.cos(a) * d, z = hot.z + Math.sin(a) * d;
            if (Math.hypot(x, z) > world.radius - 40 || baseHeight(world, x, z) > -4 || !far(x, z, 40)) return null;
            return { x, y: 0, z };
        });
        if (p) sim.plumes.push({ x: p.x, y: -0.2, z: p.z, r: 4, h: 34, warm: true, kind: 'steam', lone: true });
    }
    // the volcano's own plume: thaws fast, but its ash hurts
    const craterY = world.height(hot.x, hot.z);
    sim.plumes.push({ x: hot.x, y: craterY + 2, z: hot.z, r: 9, h: 70, damage: DAY2B.ashDamage, kind: 'volcano' });

    const hintOf = (s) => {
        const isl = s.island || world.islands.reduce((m, q) => (Math.hypot(q.x - s.x, q.z - s.z) - q.r < Math.hypot(m.x - s.x, m.z - s.z) - m.r ? q : m));
        const bySize = world.islands.slice().sort((p, q) => q.r - p.r), rank = bySize.indexOf(isl);
        const name = isl === hot ? 'the hotspot volcano' : rank === bySize.length - 1 ? 'the smallest island' : rank === 1 ? 'the second-largest island' : 'an island';
        if (s.set === 'bloom') return `open water, ${compassOf(s.x, s.z)} of the middle`;
        if (s.kind === 'iron') return `off the tidal flat of ${name}, ${compassOf(isl.x, isl.z)}, where the water deepens`;
        if (s.set === 'freeze') return `on the shore of ${name}, ${compassOf(isl.x, isl.z)}`;
        return `on the tidal flat of ${name}, ${compassOf(isl.x, isl.z)}`;
    };
    const all = [...flatsSites, ...blooms, ...freezeSites];
    for (const s of all) s.hint = hintOf(s);
    sim.allSites = all;
    sim.flatsSites = flatsSites;
    sim.blooms = blooms;
    sim.freezeSites = freezeSites;
    sim.sites = flatsSites;
    sim.hotspot = hot;
    sim.glacierIsland = glacierIsl;
    sim.lightNeeded = false;
    sim.sun = sun;
    sim.windA = windA;
    sim.storms = storms;
    sim.blue = 0; // the sky, 0 (ochre haze) .. 1 (blue)
    sim.ice = null; // the icing gauge shows from the climb on
    sim.iceR = Infinity; // open water from the hotspot's shore
    sim.freezeT = 0;
    sim.snow = 0; // the snow line, 0 (peaks) .. 1 (the shore)
    sim.need = DAY2A.need;
    sim.species = FLATS_2A.length + 1 + BLOOMS_2A.length + SKY_2B.length + FREEZE_2B.length;
    sim.portal = null;
    sim.gust = null;
    sim.gustCd = 8;
    sim.stallT = 0;
    sim.tide = 0;
    sim.tideDir = { x: Math.cos(windA + 1.2), z: Math.sin(windA + 1.2) };
    sim.snowBands = [];
    sim.thinK = 1;
    sim.sky = SKY_2B.map((sp) => ({ ...sp, set: 'sky', ...SKYPOS[sp.id] }));
    guidedStart(sim, world, flatsSites.find((s) => s.kind === 'dome') || flatsSites[0]);
    // the flats face the middle; start facing the first field
    const flatsEntries = () => sim.entries.filter((e) => e.level === 'day2a');
    const skyEntries = () => sim.entries.filter((e) => e.tag === 'the blue sky');
    const skyOpen = (s) => s.blue > 0.85 && s.phase !== 'flats';

    // ---------- the ice ----------
    // the edge, as a distance from the hotspot's shore, sampled at ICE_N
    // angles round the hotspot and blended between them (the view draws the
    // same samples, so the ice it shows is the ice the craft meets)
    const edgeS = new Float32Array(ICE_N);
    let edgeAt = -1;
    function edgeSamples() {
        if (edgeAt === sim.freezeT) return edgeS;
        edgeAt = sim.freezeT;
        for (let i = 0; i < ICE_N; i++) {
            const a = i / ICE_N * Math.PI * 2;
            edgeS[i] = sim.iceR + DAY2B.iceRag * (fbm(Math.cos(a) * 1.7 + 7, Math.sin(a) * 1.7 + sim.freezeT * 0.02, 41, 3) - 0.35);
        }
        return edgeS;
    }
    const iceEdge = (ang) => {
        const e = edgeSamples();
        let f = (ang / (Math.PI * 2)) * ICE_N;
        f = ((f % ICE_N) + ICE_N) % ICE_N;
        const i = Math.floor(f), k = f - i;
        return e[i] + (e[(i + 1) % ICE_N] - e[i]) * k;
    };
    sim.iceEdge = iceEdge;
    sim.iceSamples = edgeSamples;
    // how far (x, z) is from the hotspot's shore
    sim.hotDist = (x, z) => Math.hypot(x - hot.x, z - hot.z) - hot.r * 0.95;
    sim.iceAt = (x, z) => tF != null && sim.hotDist(x, z) > iceEdge(Math.atan2(z - hot.z, x - hot.x));
    const baseH = world.height;
    world.height = (x, z) => {
        const h = baseH(x, z);
        return h < 0.4 && tF != null && sim.iceAt(x, z) ? 0.4 : h;
    };

    // ---------- photo subjects ----------
    const pearlsShaded = (s) => shadowAt(storms, s.x, s.z) > 0.35;
    function visible(s) {
        if (s.hidden || s.iced) return false;
        if (s.kind === 'pearls' && pearlsShaded(s)) return false;
        return true;
    }
    function subjects(s) {
        const c = s.craft, list = all.filter(visible);
        for (const q of storms.cells) {
            if (q.stage !== 'mature') continue;
            list.push({ id: 'thunderstorm', title: STORM_ENTRY.title, x: q.x, y: q.top * 0.5, z: q.z, near: 40, far: 140, elevOk: false, cell: q, color: STORM_ENTRY.color });
        }
        if (c.y > DAY2B.skyAlt && skyOpen(s)) {
            for (const k of sim.sky) {
                const d = skyDir(k.az, k.elev);
                list.push({ ...k, x: c.x + d.x * 4000, y: c.y + d.y * 4000, z: c.z + d.z * 4000, near: 0, far: 1e7, elevOk: false });
            }
        }
        const f = iceFront(s);
        if (f) list.push(f);
        return list;
    }
    // the ice front: the edge point on the line from the hotspot to the craft
    function iceFront(s) {
        if (s.phase !== 'freeze' && s.phase !== 'portal') return null;
        const c = s.craft;
        const a = Math.atan2(c.z - hot.z, c.x - hot.x);
        const e = iceEdge(a);
        const d = sim.hotDist(c.x, c.z);
        if (e - d > 90 || d > e + 20) return null;
        const R = e + hot.r * 0.95;
        const x = hot.x + Math.cos(a) * R, z = hot.z + Math.sin(a) * R;
        if (Math.hypot(x, z) > world.radius + 20) return null;
        return { ...FREEZE_2B[0], set: 'freeze', level: 'day2b', x, y: 0.4, z, near: 8, far: 40, r: 8 };
    }
    sim.iceFront = () => iceFront(sim);
    function emptyWhy(s) {
        const c = s.craft;
        const near = (q) => q && Math.hypot(q.x - c.x, q.z - c.z) < 60;
        const pearls = flatsSites.find((q) => q.kind === 'pearls');
        if (near(pearls) && pearlsShaded(pearls)) return 'pearls-shade';
        if (near(refuge) && refuge.hidden) return 'refuge-wait';
        if (near(glacier) && glacier.hidden) return 'glacier-wait';
        if ((s.phase === 'climb' || s.phase === 'oxidation') && c.y <= DAY2B.skyAlt) return 'sky-climb';
        if (s.phase === 'climb' && c.y > DAY2B.skyAlt) return 'sky-turn';
        return 'empty';
    }

    // ---------- the craft's handicaps: ice and thin air ----------
    const M = { speedK: 1, turnK: 1, liftK: 1, sink: 0, stall: false };
    function mods(s) {
        const k = s.ice || 0, c = s.craft;
        const thin = 1 - DAY2B.thinLoss * clamp01((c.y - DAY2B.thinFrom) / DAY2B.thinSpan);
        s.thinK = thin;
        M.speedK = 1 - 0.4 * k;
        M.turnK = 1 - 0.5 * k;
        M.liftK = (1 - 0.5 * k) * thin;
        M.sink = k > 0.6 ? 4 * clamp01((k - 0.6) / 0.4) : 0;
        M.stall = s.stallT > 0;
        return M;
    }

    // ---------- the HUD's objective ----------
    sim.objective = () => {
        const base = { total: sim.entries.length, of: sim.species };
        const c = sim.craft;
        if (sim.phase === 'portal' || (sim.phase === 'outcome' && sim.portal)) {
            const p = sim.portal;
            return { ...base, state: 'portal', title: 'Portal open: follow the portal marker', dist: p ? Math.round(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)) : 0, have: 1, need: 1, slots: [] };
        }
        if (sim.phase === 'flats' || sim.phase === 'oxidation' || (sim.phase === 'outcome' && tO == null)) {
            const fe = flatsEntries();
            const title = sim.phase === 'oxidation' ? 'The air is changing: the sky turns blue' : 'Photograph the oxygen makers';
            return { ...base, state: 'collect', title, have: Math.min(fe.length, DAY2A.need), need: DAY2A.need, slots: slotsOf(fe.slice(0, DAY2A.need)) };
        }
        if (sim.phase === 'climb' || (sim.phase === 'outcome' && tF == null)) {
            const se = skyEntries();
            const title = c.y < DAY2B.skyAlt ? `Climb above the storms to ${DAY2B.skyAlt} m` : 'Photograph the changing sky';
            return { ...base, state: 'collect', title, have: Math.min(se.length, DAY2B.skyNeed), need: DAY2B.skyNeed, slots: slotsOf(se.slice(0, DAY2B.skyNeed)), dist: Math.max(0, Math.round(DAY2B.skyAlt - c.y)) };
        }
        const r = sim.entry('refuge');
        const title = sim.iceR > DAY2B.refugeR ? `Ice closing in: open water ${Math.round(sim.iceR)} m` : 'Photograph the last open water';
        return { ...base, state: 'collect', title, have: r ? 1 : 0, need: 1, slots: r ? slotsOf([r]) : [], dist: refuge ? Math.round(Math.hypot(refuge.x - c.x, refuge.z - c.z)) : 0 };
    };

    function startOxidation() {
        tO = sim.t;
        sim.setPhase('oxidation');
    }
    function startClimb() {
        sim.blue = 1;
        sim.ice = 0;
        sim.setPhase('climb');
    }
    function startFreeze() {
        tF = sim.t;
        sim.ice = sim.ice || 0;
        sim.sites = freezeSites;
        for (let i = 0; i < DAY2B.snowBands; i++) {
            const a = windA + 0.4 + rng.range(-0.3, 0.3);
            sim.snowBands.push({ nx: Math.cos(a), nz: Math.sin(a), off: rng.range(-260, 260), w: DAY2B.snowWidth });
        }
        sim.gustCd = rng.range(...DAY2B.gust.every);
        sim.setPhase('freeze');
    }
    function openPortal() {
        tP = sim.t;
        // low over the refuge, on its seaward side
        const a = Math.atan2(refuge.z - hot.z, refuge.x - hot.x);
        sim.portal = { x: refuge.x + Math.cos(a) * 16, y: DAY2.portalY, z: refuge.z + Math.sin(a) * 16, t: 0 };
        sim.setPhase('portal');
    }
    // for checks and the dev console
    sim.startOxidation = () => { if (sim.phase === 'flats') startOxidation(); };
    sim.startFreeze = () => { if (sim.phase === 'flats') startOxidation(); if (sim.phase === 'oxidation') startClimb(); if (sim.phase === 'climb') startFreeze(); };
    sim.inSnow = (x, z) => sim.snowBands.some((b) => Math.abs(x * b.nx + z * b.nz - b.off) < b.w / 2);
    // the warm column (steam vent or volcano plume) holding the craft, or null
    sim.warmAt = (x, y, z) => sim.plumes.find((p) => (p.warm || p.kind === 'volcano') && Math.hypot(x - p.x, z - p.z) < p.r * 1.3 && y > p.y - 2 && y < p.y + p.h) || null;

    let wasDead = false;
    sim.step = (inp, dt) => {
        sim.inBurst = false;
        if (!sim.stepBase(inp, dt)) return;
        const c = sim.craft;
        // a rewarped craft arrives ice-free
        if (wasDead && !sim.dead && sim.ice != null) sim.ice = 0;
        wasDead = !!sim.dead;
        // storms: two at first, three later; none new in the freeze
        const want = sim.phase === 'flats' ? (sim.t < DAY2A.lateAt ? DAY2A.stormsEarly : DAY2A.stormsLate) : DAY2A.stormsLate;
        stepStorms(sim, storms, dt, { spawn: tF == null, want, freeze: tF != null });
        // the oxidation: the haze thins, the sky turns blue
        if (sim.phase === 'oxidation') {
            sim.blue = clamp01((sim.t - tO) / DAY2B.oxidationTime);
            if (sim.blue >= 1) startClimb();
        }
        // blooms: after the third flats entry or at 3:00
        if (blooms[0] && blooms[0].hidden && (flatsEntries().length >= DAY2A.bloomAfter || sim.t >= DAY2A.bloomTime)) {
            for (const b of blooms) b.hidden = false;
            sim.sites = [...flatsSites, ...blooms];
            sim.emit('blooms');
        }
        // the tidal current over the flats and the shelf
        sim.tide = DAY2A.tide * Math.sin(sim.t * Math.PI * 2 / DAY2A.tidePeriod);
        if (tF == null && c.y < 8 && world.height(c.x, c.z) > -5 && !sim.dead) {
            c.px += sim.tideDir.x * sim.tide * 1.6 * dt; c.pz += sim.tideDir.z * sim.tide * 1.6 * dt;
        }
        // the stall: high, thin air and too slow
        if (sim.stallT > 0) sim.stallT -= dt;
        else if (c.y > DAY2B.stallAlt && c.speed < DAY2B.stallSpeed && !sim.dead) { sim.stallT = DAY2B.stallTime; sim.emit('stall'); }
        // ultraviolet: little ozone yet; it wears the hull up high, less as the climb goes on
        if (c.high > 0 && !sim.dead) {
            const k = tO == null ? 0 : clamp01((sim.t - tO - DAY2B.oxidationTime) / (DAY2B.climbTime - DAY2B.oxidationTime));
            sim.hurt((DAY2B.uv0 + (DAY2B.uv1 - DAY2B.uv0) * k) * c.high * dt, 'uv');
        }
        // the freeze: the ice closes in, the snow line falls
        if (tF != null) {
            sim.freezeT = sim.t - tF;
            sim.iceR = iceRadius(sim.freezeT);
            sim.snow = clamp01(sim.freezeT / DAY2B.snowTime);
            for (const s of all) if (!s.iced && s.set !== 'freeze' && sim.iceAt(s.x, s.z)) { s.iced = true; if (s.set === 'flats' || s.set === 'bloom') sim.emit('iced', { id: s.id }); }
            if (glacier && glacier.hidden && sim.freezeT >= DAY2B.glacierAfter) { glacier.hidden = false; sim.emit('glacier'); }
            if (refuge && refuge.hidden && sim.iceR < DAY2B.refugeR) { refuge.hidden = false; sim.emit('refuge'); }
            for (const b of sim.snowBands) { b.off += DAY2B.snowDrift * dt; if (b.off > 320) b.off -= 640; }
            // katabatic gusts: off the ice toward the open water
            sim.gustCd -= dt;
            if (!sim.gust && sim.gustCd <= 0 && !sim.dead) {
                const a = Math.atan2(hot.z - c.z, hot.x - c.x) + rng.range(-0.4, 0.4);
                sim.gust = { x: Math.cos(a), z: Math.sin(a), t: 0, warn: DAY2B.gust.warn, dur: DAY2B.gust.time };
                sim.emit('gustWarn', { x: sim.gust.x, z: sim.gust.z });
            }
        }
        if (sim.gust) {
            const gu = sim.gust;
            gu.t += dt;
            if (gu.t > gu.warn && gu.t < gu.warn + gu.dur) {
                if (!gu.on) { gu.on = true; sim.emit('gust'); }
                c.px += gu.x * DAY2B.gust.push * dt; c.pz += gu.z * DAY2B.gust.push * dt;
            }
            if (gu.t >= gu.warn + gu.dur) { sim.gust = null; sim.gustCd = rng.range(...DAY2B.gust.every); }
        }
        // the icing gauge
        if (sim.ice != null && !sim.dead) {
            const I = DAY2B.icing;
            let r = 0;
            const freezing = tF != null;
            if (freezing) r += I.clear;
            if (sim.inStorm && c.y > DAY2B.freezeLevel) r += I.stormTop;
            if (freezing && c.y < 8 && !sim.iceAt(c.x, c.z)) {
                const a = Math.atan2(c.z - hot.z, c.x - hot.x);
                if (iceEdge(a) - sim.hotDist(c.x, c.z) < 30) r += I.spray;
            }
            if (freezing && sim.inSnow(c.x, c.z)) r += I.snow;
            const warm = sim.warmAt(c.x, c.y, c.z);
            sim.thawing = warm ? warm.kind : null;
            if (warm) r += warm.kind === 'volcano' ? I.plume : I.steam;
            if (!freezing && c.y < 40) r += I.warm;
            sim.ice = clamp01(sim.ice + r * dt);
            sim.icing = r;
            if (sim.ice >= 1) {
                sim.iceOverT = (sim.iceOverT || 0) + dt;
                sim.hurt(0.03 * dt, 'ice');
                if (sim.iceOverT > 0.8) { sim.iceOverT = 0; sim.emit('iceWarn'); }
            }
        }
        // the time portal at the end of the day
        if (sim.portal && !sim.dead) {
            sim.portal.t += dt;
            const p = sim.portal;
            if (Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) < DAY2.portalRadius) { sim.emit('portal'); sim.finish(true); }
        }
    };
    return sim;
}

// ---------- the scripted bot ----------
// Flats: the stromatolites and the rest (photoBot), a storm from outside,
// keeping out of mature cells; then up to the sky band for the sky photos;
// in the freeze the ice front, the glacier and the refuge, thawing in steam
// vents when the ice builds up; then the portal. Keeps its plan on sim._bot.
const OUT = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };

// a point to flee to from storm hazards (strikes, downbursts, a mature cell
// the craft is in when its target is outside), or null
function stormEscape(sim, target) {
    const c = sim.craft;
    let ax = 0, az = 0, any = false;
    for (const s of sim.strikes) {
        if (s.done) continue;
        const hd = Math.hypot(c.x - s.x, c.z - s.z);
        if (hd < HAZ.lightningRadius + 4) { ax += (c.x - s.x) / (hd || 1) * 6; az += (c.z - s.z) / (hd || 1) * 6; any = true; }
    }
    for (const q of sim.storms.cells) {
        if (q.burst) {
            const hd = Math.hypot(c.x - q.burst.x, c.z - q.burst.z);
            if (hd < STORM.burstR + 10) { ax += (c.x - q.burst.x) / (hd || 1) * 8; az += (c.z - q.burst.z) / (hd || 1) * 8; any = true; }
        }
        if (c.y > q.top + 5 || cellStrength(q) < 0.5) continue;
        const hd = Math.hypot(c.x - q.x, c.z - q.z);
        const tIn = target && Math.hypot(target.x - q.x, target.z - q.z) < q.r + 6;
        if (hd < q.r + 8 && !tIn) { ax += (c.x - q.x) / (hd || 1) * 3; az += (c.z - q.z) / (hd || 1) * 3; any = true; }
    }
    if (!any) return null;
    const m = Math.hypot(ax, az) || 1;
    return { x: c.x + ax / m * 40, z: c.z + az / m * 40 };
}
// steer around mature cells on the way to (x, z): a detour point, or the goal
function around(sim, x, z) {
    const c = sim.craft;
    // mature storm cells, and the volcano's ash column
    const obstacles = sim.storms.cells.filter((q) => cellStrength(q) >= 0.4 && c.y <= q.top + 5)
        .concat(sim.plumes.filter((p) => p.damage && c.y < p.y + p.h + 10).map((p) => ({ x: p.x, z: p.z, r: p.r + 12 })));
    for (const q of obstacles) {
        // the closest approach of the straight path to the cell's centre
        const dx = x - c.x, dz = z - c.z, L = Math.hypot(dx, dz) || 1;
        const t = clamp(((q.x - c.x) * dx + (q.z - c.z) * dz) / (L * L), 0, 1);
        const px = c.x + dx * t, pz = c.z + dz * t;
        const d = Math.hypot(px - q.x, pz - q.z);
        if (d < q.r + 10 && t > 0 && t < 1 && Math.hypot(x - q.x, z - q.z) > q.r + 6) {
            // pass on the side the path already leans to
            const side = (dx * (q.z - c.z) - dz * (q.x - c.x)) > 0 ? -1 : 1;
            const nx = -dz / L * side, nz = dx / L * side;
            return { x: q.x + nx * (q.r + 22), z: q.z + nz * (q.r + 22) };
        }
    }
    return { x, z };
}
// the height to hold on the way to (x, z): clear of the ground on the next
// stretch of the straight path
function pathY(sim, x, z, y) {
    const c = sim.craft, d = Math.hypot(x - c.x, z - c.z) || 1;
    let need = y;
    for (let s = 0; s <= Math.min(d, 90); s += 8) {
        const k = s / d;
        need = Math.max(need, sim.world.height(c.x + (x - c.x) * k, c.z + (z - c.z) * k) + 10);
    }
    return need;
}
function fly(sim, x, y, z, opts) {
    const c = sim.craft, p = around(sim, x, z);
    const f = flyTo(c, p.x, pathY(sim, p.x, p.z, y), p.z, opts);
    // no steep dives from up high: the ground comes up fast
    const climb = Math.max(f.climb, c.y > 40 ? -0.55 : -1);
    return avoidTerrain(sim, { ...OUT, mx: f.mx, my: f.my, climb, pitch: climb });
}
// frame a subject at a fixed bearing and pitch (the sky, a storm): turn to
// it, fly level and steady, frame, wait, shoot
function frameAt(sim, bearing, pitch, opts = {}) {
    const c = sim.craft, b = sim._bot;
    const off = wrapAngle(bearing - c.yaw);
    const mx = clamp(off * 3, -1, 1);
    const my = opts.my ?? -1;
    const climb = opts.holdY != null ? clamp((opts.holdY - c.y) * 0.3, -1, 1) : 0;
    if (!c.framing) return { ...OUT, mx, my, climb, pitch: climb, camera: Math.abs(off) < 0.12 && c.steady > 0.6 && sim.t - (b.lastShotT ?? -9) > 0.5 };
    const ready = c.focus >= 1 && c.steady > 0.8 && Math.abs(off) < 0.06 && Math.abs(pitch - c.aimPitch) < 0.05;
    if (ready || c.frameT > 4) { b.lastShotT = sim.t; b.tries = (b.tries || 0) + 1; return { ...OUT, mx, my, climb, pitch: climb, camera: false }; }
    return { ...OUT, mx, my, climb, pitch: climb, camera: true };
}

export function day2Bot(sim) {
    const c = sim.craft;
    const b = sim._bot || (sim._bot = {});
    if (sim.dead) return OUT;
    if (b.phase !== sim.phase) { const keep = { thaw: b.thaw }; Object.keys(b).forEach((k) => delete b[k]); Object.assign(b, keep, { phase: sim.phase }); }
    // thaw first when the ice builds up (but finish a framed shot)
    if (sim.ice != null && sim.ice > (sim.phase === 'freeze' ? 0.45 : 0.5) && !c.framing) b.thaw = true;
    if (b.thaw && sim.ice < 0.05) b.thaw = false;
    if (b.thaw && sim.ice != null) {
        const vents = sim.plumes.filter((p) => p.warm);
        const v = vents.reduce((m, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(m.x - c.x, m.z - c.z) ? p : m), vents[0]);
        if (v) {
            const d = Math.hypot(v.x - c.x, v.z - c.z);
            const y = v.y + 10;
            if (d < 3) return avoidTerrain(sim, { ...OUT, mx: 0, my: -1, climb: clamp((y - c.y) * 0.4, -1, 1), pitch: clamp((y - c.y) * 0.4, -1, 1) });
            return fly(sim, v.x, Math.max(y, Math.min(c.y, 30)), v.z, { slowAt: 14 });
        }
    }
    if (sim.phase === 'portal') {
        const p = sim.portal;
        const ev = stormEscape(sim, p);
        const f = flyTo(c, ev ? ev.x : p.x, p.y, ev ? ev.z : p.z, { slowAt: 6 });
        return avoidTerrain(sim, { ...OUT, mx: f.mx, my: Math.max(f.my, 0.3), climb: f.climb, pitch: f.climb });
    }
    // storms: get out of hazards first (unless framing a near-done shot)
    const ev = !c.framing && stormEscape(sim, b.target);
    if (ev) {
        const f = flyTo(c, ev.x, Math.max(c.y, 16), ev.z);
        return avoidTerrain(sim, { ...OUT, mx: f.mx, my: 1, climb: f.climb, pitch: f.climb });
    }
    if (sim.phase === 'climb') return climbBot(sim, b);
    if (sim.phase === 'freeze') return freezeBot(sim, b);
    // flats and oxidation: a storm photo when one is mature and close
    const stormShot = stormBot(sim, b);
    if (stormShot) return stormShot;
    const targets = sim.sites.filter((s) => !s.hidden && !s.iced && !(s.kind === 'pearls' && shadowAt(sim.storms, s.x, s.z) > 0.3));
    const inp = photoBot(sim, targets, { cruiseY: 22 });
    if (inp) return keepOutOfStorms(sim, inp);
    // nothing to do here: in the oxidation, climb early; else wait on open water
    if (sim.phase === 'oxidation') return fly(sim, c.x + fwdX(c.yaw) * 40, 60, c.z + fwdZ(c.yaw) * 40);
    const pearls = sim.flatsSites.find((s) => s.kind === 'pearls');
    const w = pearls && !sim.entry('pearls') ? pearls : { x: 0, z: 0 };
    return fly(sim, w.x, 24, w.z, { slowAt: 30 });
}
// photoBot's travel input, bent around storm cells
function keepOutOfStorms(sim, inp) {
    const c = sim.craft, s = sim._bot.target;
    if (!s || c.framing || Math.hypot(s.x - c.x, s.z - c.z) < 30) return inp;
    const p = around(sim, s.x, s.z);
    if (p.x === s.x && p.z === s.z) return inp;
    const f = flyTo(c, p.x, Math.max(c.y, 18), p.z);
    return avoidTerrain(sim, { ...inp, mx: f.mx, my: Math.max(f.my, 0), climb: f.climb, pitch: f.climb });
}
function stormBot(sim, b) {
    const c = sim.craft;
    const e = sim.entry('thunderstorm');
    if (e && (e.stars >= 2 || (b.stormTries || 0) >= 3)) return null;
    const q = b.storm && sim.storms.cells.includes(b.storm) && b.storm.stage === 'mature' ? b.storm
        : sim.storms.cells.filter((k) => k.stage === 'mature' && k.matureEnd - k.t > 14).sort((p, r) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(r.x - c.x, r.z - c.z))[0];
    if (!q || Math.hypot(q.x - c.x, q.z - c.z) > 200) { b.storm = null; return null; }
    if (b.storm !== q) { b.storm = q; }
    // stand off 95 from the core, on the craft's side, and look at it
    const a = Math.atan2(c.z - q.z, c.x - q.x);
    const sx = q.x + Math.cos(a) * 95, sz = q.z + Math.sin(a) * 95;
    const sy = Math.max(26, sim.world.height(sx, sz) + 14);
    if (Math.hypot(c.x - sx, c.z - sz) > 12 && !c.framing) return fly(sim, sx, sy, sz, { slowAt: 20 });
    const v = viewOf(c, { x: q.x, y: q.top * 0.5, z: q.z });
    const inp = frameAt(sim, v.bearing, v.pitch, { holdY: sy });
    if (!inp.camera && c.framing) b.stormTries = (b.stormTries || 0) + 1;
    return inp;
}
function climbBot(sim, b) {
    const c = sim.craft;
    const band = 128;
    if (c.y < DAY2B.skyAlt + 2 && !c.framing) {
        // climb in clear air: spiral up where no cell is
        const q = sim.storms.cells.find((k) => Math.hypot(k.x - c.x, k.z - c.z) < k.r + 25 && c.y < k.top + 5);
        if (q) {
            const a = Math.atan2(c.z - q.z, c.x - q.x);
            return fly(sim, q.x + Math.cos(a) * (q.r + 50), band, q.z + Math.sin(a) * (q.r + 50));
        }
        const f = flyTo(c, c.x + fwdX(c.yaw + 0.5) * 50, band, c.z + fwdZ(c.yaw + 0.5) * 50);
        return avoidTerrain(sim, { ...OUT, mx: f.mx * 0.5, my: 0.6, climb: 1, pitch: 0.55 });
    }
    // the sky subjects, one by one
    const left = sim.sky.filter((k) => { const e = sim.entry(k.id); return !(e && e.stars >= 2) && !((b.skip || {})[k.id] >= 3); });
    const k = left[0] || sim.sky[0];
    if (b.cur !== k.id) { b.cur = k.id; b.tries = 0; }
    if ((b.tries || 0) >= 3) { (b.skip || (b.skip = {}))[k.id] = 3; b.cur = null; }
    const d = skyDir(k.az, k.elev);
    const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    // fly fast enough not to stall, slow enough to hold steady
    return frameAt(sim, k.az, Math.min(pitch, CRAFT.gimbalMax), { my: 0.2, holdY: band });
}
function freezeBot(sim, b) {
    const c = sim.craft;
    const hot = sim.hotspot;
    // the ice front: hover on open water just inside the edge, facing it
    const fe = sim.entry('ice-front');
    if (!(fe && fe.stars >= 2) && (b.frontTries || 0) < 4 && sim.iceR < 260) {
        const a = Math.atan2(c.z - hot.z, c.x - hot.x);
        const edge = sim.iceEdge(a);
        const want = edge - 22; // distance from the hotspot's shore to hover at
        const R = want + hot.r * 0.95;
        const sx = hot.x + Math.cos(a) * R, sz = hot.z + Math.sin(a) * R;
        const sy = Math.max(15, sim.world.height(sx, sz) + 12);
        const f = sim.iceFront();
        if ((Math.hypot(c.x - sx, c.z - sz) > 8 || Math.abs(c.y - sy) > 4) && !c.framing) return fly(sim, sx, sy, sz, { slowAt: 18 });
        if (f) {
            const v = viewOf(c, f);
            const inp = frameAt(sim, v.bearing, v.pitch, { holdY: sy });
            if (!inp.camera && c.framing) b.frontTries = (b.frontTries || 0) + 1;
            return inp;
        }
    }
    const targets = sim.sites.filter((s) => !s.hidden);
    const inp = photoBot(sim, targets, { cruiseY: 24 });
    if (inp) return keepOutOfStorms(sim, inp);
    // wait by the refuge (in a steam vent, so the ice stays off)
    const r = sim.freezeSites.find((s) => s.id === 'refuge') || hot;
    const vents = sim.plumes.filter((p) => p.warm && !p.lone);
    const v = vents.reduce((m, p) => (Math.hypot(p.x - r.x, p.z - r.z) < Math.hypot(m.x - r.x, m.z - r.z) ? p : m), vents[0] || r);
    if (Math.hypot(v.x - c.x, v.z - c.z) < 3) return avoidTerrain(sim, { ...OUT, my: -1, climb: clamp(((v.y || 0) + 10 - c.y) * 0.4, -1, 1) });
    return fly(sim, v.x, (v.y || 0) + 10, v.z, { slowAt: 14 });
}
