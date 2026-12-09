// Six Days survival: the level list (pure data and logic, no three.js).
// One entry per day of the preprint's table, in order. A playable level
// names its logic (createSim, bot) and the key of its view (views.js, the
// three.js part, loaded only in the browser). The other days are listed as
// "coming soon" so the map shows them locked; to add one, write its logic
// module and view, then fill in its entry here.
// A day may hold several levels (part 'A', 'B', ...); a later part unlocks
// when the one named in `requires` has been completed. kind 'flight' levels
// are craft missions (FlightPlay.vue, lazy-loaded views in flight/);
// the others are the creature levels (LevelPlay.vue).
import { DAYS } from '../timeline.js';
import { createDay1ASim, day1ABot } from './day1a.js';
import { createDay1BSim, day1BBot } from './day1b.js';
import { createDay5Sim, day5Bot } from './day5.js';

const LEVELS = [
    {
        id: 'day1a', day: 1, part: 'A', title: 'Dark Waters', playable: true, kind: 'flight',
        createSim: createDay1ASim, bot: day1ABot, view: 'day1a',
        mission: 'Photograph the vent life in the dark', missionShort: 'Photograph vent life',
        globeT: 4.4e9, // the hazy early Earth at the axis start
    },
    {
        id: 'day1b', day: 1, part: 'B', title: 'The Clearing', playable: true, kind: 'flight', requires: 'day1a',
        createSim: createDay1BSim, bot: day1BBot, view: 'day1b',
        mission: 'Photograph life meeting the light, then the Sun (hypothesis)', missionShort: 'The clearing (hypothesis)',
        globeT: 4.4e9,
    },
    { id: 'day2', day: 2, title: 'The expanse', playable: false, globeT: 3.8e9 },
    { id: 'day3', day: 3, title: 'Dry land and seed', playable: false, globeT: 2.3e9 },
    { id: 'day4', day: 4, title: 'Lights for seasons', playable: false, globeT: 355e6 },
    {
        id: 'day5', day: 5, title: 'Swarms in the waters, flying creatures', playable: true,
        createSim: createDay5Sim, bot: day5Bot, view: 'day5',
        flourishLabel: 'Hunt the swarms', crisisLabel: 'The asteroid (K–Pg)',
        globeT: 120e6,
        controls: { move: 'Swim / fly', action: 'Dash bite', airAction: 'Hold: dive', crisisAction: 'Hold: land' },
        threatEdge: 'bottom', // the burning front comes from behind the camera
    },
    { id: 'day6', day: 6, title: 'The land fauna', playable: false, globeT: 60e6 },
].map((l) => ({ ...l, data: DAYS[l.day - 1] }));

export default LEVELS;
export const levelById = (id) => LEVELS.find((l) => l.id === id) || null;
export const levelsOfDay = (day) => LEVELS.filter((l) => l.day === day);
// a level is open when it is playable and the part it requires is done
export const isUnlocked = (lv, progress) => !!lv && lv.playable && (!lv.requires || !!(progress && progress[lv.requires] && progress[lv.requires].stars > 0));
export const nextPlayable = (id) => {
    const i = LEVELS.findIndex((l) => l.id === id);
    return LEVELS.slice(i + 1).find((l) => l.playable) || null;
};

// ---------- progress (stars and best scores) in localStorage ----------
const KEY = 'webworks3d.sixDays.progress';
export function loadProgress(storage) {
    try {
        const s = storage || globalThis.localStorage;
        const p = JSON.parse(s.getItem(KEY) || '{}');
        return p && typeof p === 'object' ? p : {};
    } catch (e) { return {}; }
}
// record an outcome; returns { progress, newBest }
export function recordOutcome(id, outcome, storage) {
    const progress = loadProgress(storage);
    const cur = progress[id] || { stars: 0, best: 0, plays: 0 };
    const newBest = outcome.score > cur.best;
    progress[id] = {
        stars: Math.max(cur.stars, outcome.stars),
        best: Math.max(cur.best, outcome.score),
        plays: cur.plays + 1,
    };
    try { (storage || globalThis.localStorage).setItem(KEY, JSON.stringify(progress)); } catch (e) { /* storage unavailable */ }
    return { progress, newBest };
}
