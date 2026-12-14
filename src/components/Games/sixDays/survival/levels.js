// Six Days survival: the level list (pure data and logic, no three.js).
// One entry per day of the preprint's table, in order. A playable level
// names its logic (createSim, bot) and the key of its view (views.js, the
// three.js part, loaded only in the browser). The other days are listed as
// "coming soon" so the map shows them locked; to add one, write its logic
// module and view, then fill in its entry here.
// A day may hold several levels (part 'A', 'B', ...); a later part unlocks
// when the one named in `requires` has been completed. kind 'flight' levels
// are craft missions (FlightPlay.vue, lazy-loaded views in flight/).
import { DAYS } from '../timeline.js';
import { createDay1Sim, day1Bot } from './day1.js';
import { createDay2Sim, day2Bot } from './day2.js';
import { createDay3Sim, day3Bot } from './day3.js';
import { createDay4Sim, day4Bot } from './day4.js';
import { createDay5Sim, day5Bot } from './day5.js';
import { createDay6Sim, day6Bot } from './day6.js';

const LEVELS = [
    {
        id: 'day1', day: 1, title: 'Dark Waters to the Clearing', playable: true, kind: 'flight',
        createSim: createDay1Sim, bot: day1Bot, view: 'day1',
        mission: 'Photograph the vent life in the dark, live through the Great Clearing, then photograph life meeting the light and the Sun (hypothesis)',
        missionShort: 'Dark waters, the clearing',
        phases: 'explore>clearing>light>crisis>sun>portal>outcome',
        globeT: 4.4e9, // the hazy early Earth at the axis start
    },
    {
        id: 'day2', day: 2, title: 'The expanse', playable: true, kind: 'flight',
        createSim: createDay2Sim, bot: day2Bot, view: 'day2',
        mission: 'Photograph the oxygen makers on the tidal flats among the storms, see the sky turn blue, climb above the storms, then photograph the last open water as the ice closes in',
        missionShort: 'Oxygen makers, the blue sky, the ice',
        phases: 'flats>oxidation>climb>freeze>portal>outcome',
        controls: { lamp: false, climbHold: true }, // no lamp in daylight; the Climb button takes its place
        globeT: 3.8e9,
    },
    {
        id: 'day3', day: 3, title: 'Dry land and seed', playable: true, kind: 'flight',
        createSim: createDay3Sim, bot: day3Bot, view: 'day3',
        mission: 'Photograph the bare new land ahead of a flash flood, jump through time to the first forests, then reach the last living reef as the sea loses its oxygen',
        missionShort: 'Bare land, the first forests, dead water',
        phases: 'land>jump>forest>kellwasser>portal>outcome',
        controls: { lamp: false, climbHold: true },
        ui: {
            journal: { groups: [{ level: 'day3a', label: 'The New Land', of: 6 }, { level: 'day3b', label: 'The First Forests', of: 10 }], note: 'Two eras of one coast: about 2.2 billion and about 380 million years ago. Entries marked debated are open questions in the science.' },
            stars: ['For 2 stars: 11 or more journal entries with a mean of 2 stars.', 'For 3 stars: 13 or more entries with a mean of 2.4 stars, 40% hull left, nothing disturbed.'],
        },
        globeT: 2.3e9,
    },
    {
        id: 'day4', day: 4, title: 'Lights for seasons', playable: true, kind: 'flight',
        createSim: createDay4Sim, bot: day4Bot, view: 'day4',
        mission: 'Photograph the coal swamp ahead of a wildfire, jump through time to a forest near the South Pole as the polar night falls, then reach the last forest before the great dying',
        missionShort: 'Coal swamp fire, polar night, the great dying',
        phases: 'swamp>jump>polar>dying>portal>outcome',
        controls: { climbHold: true }, // the searchlight is needed in the polar night
        ui: {
            journal: { groups: [{ level: 'day4a', label: 'The Coal Swamp', of: 7 }, { level: 'day4b', label: 'The Polar Forest', of: 10 }], note: 'Two eras of one coast: about 305 and about 255 million years ago. Entries marked debated are open questions in the science.' },
            stars: ['For 2 stars: 11 or more journal entries with a mean of 2 stars.', 'For 3 stars: 13 or more entries with a mean of 2.4 stars, 40% hull left, nothing disturbed.'],
        },
        globeT: 305e6,
    },
    {
        id: 'day5', day: 5, title: 'Swarms in the waters, flying creatures', playable: true, kind: 'flight',
        createSim: createDay5Sim, bot: day5Bot, view: 'day5',
        mission: 'Photograph a Jurassic hunt at a bait ball before it is eaten, jump through time to the last dinosaurs, then find the survivors as the asteroid\'s debris falls',
        missionShort: 'Jurassic seas, the last dinosaurs, the impact',
        phases: 'lagoon>jump>cretaceous>impact>portal>outcome',
        controls: { lamp: false, climbHold: true },
        ui: {
            journal: { groups: [{ level: 'day5a', label: 'The Jurassic Seas', of: 9 }, { level: 'day5b', label: 'The End of the Cretaceous', of: 11 }], note: 'Two eras of one coast: about 150 and about 68 to 66 million years ago. Entries marked debated are open questions in the science.' },
            stars: ['For 2 stars: 12 or more journal entries with a mean of 2 stars.', 'For 3 stars: 14 or more entries with a mean of 2.4 stars, 40% hull left, nothing disturbed.'],
        },
        globeT: 150e6,
    },
    {
        id: 'day6', day: 6, title: 'The land fauna', playable: true, kind: 'flight',
        createSim: createDay6Sim, bot: day6Bot, view: 'day6',
        mission: 'Creep up on the grassland herds of 12 million years ago before a volcano\'s ash buries them, jump through time to the mammoth steppe of the last ice age, then ride out a blizzard off the ice sheet',
        missionShort: 'Grassland herds, the mammoth steppe, the blizzard',
        phases: 'grassland>jump>steppe>blizzard>portal>outcome',
        controls: { lamp: false, climbHold: true },
        ui: {
            journal: { groups: [{ level: 'day6a', label: 'The Grasslands', of: 9 }, { level: 'day6b', label: 'The Last Ice Age', of: 12 }], note: 'Two ages of one land: about 12 million and about 20,000 years ago.' },
            stars: ['For 2 stars: 12 or more journal entries with a mean of 2 stars.', 'For 3 stars: 14 or more entries with a mean of 2.4 stars, 40% hull left, nothing disturbed.'],
        },
        globeT: 12e6,
    },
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
        if (!p || typeof p !== 'object') return {};
        // day 1 was two levels (1-A, 1-B); completing 1-B completed the day
        if (!p.day1 && p.day1b) p.day1 = { ...p.day1b };
        return p;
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
