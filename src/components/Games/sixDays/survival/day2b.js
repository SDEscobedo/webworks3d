// Day 2, part B, "The blue sky and the ice" (pure data, no three.js): the
// Great Oxidation Event and the Huronian glaciations that followed, and the
// numbers of that part of the day's level (day2.js).
//   oxidation  oxygen builds up and the organic haze thins: the sky turns
//              blue, in place (sim.blue 0 -> 1)
//   climb      climb above the storm tops and photograph the change; the air
//              thins, the craft can stall, and with little ozone yet the
//              ultraviolet wears the hull
//   freeze     the methane greenhouse collapses as oxygen rises: ice closes
//              in toward the hotspot, the craft ices up; the last open water
//              is kept by the hotspot
// Whether the whole ocean froze is still debated; a refuge of open water
// fits either view.

export const SKY_2B = [
    { id: 'sky-blue', title: 'The first blue sky', color: '#7ab8ff', kind: 'sky',
        caption: 'With oxygen in the air the organic haze cleared, and air scatters blue light most: the sky turned blue. The Great Oxidation Event began about 2.4 billion years ago.' },
    { id: 'sky-layers', title: 'The layers', color: '#cfe0f0', kind: 'sky',
        caption: 'Storm tops below, clear air above: weather stays in the lowest layer of the air, and above it the sky is thin and dark blue.' },
    { id: 'sky-haze', title: 'The last ochre haze', color: '#d8a868', kind: 'sky',
        caption: 'A last band of the old organic haze on the horizon. The ozone layer was still thin, so ultraviolet light reached high up.' },
];

const DEBATE = ' Whether the whole ocean froze over is still debated.';
export const FREEZE_2B = [
    { id: 'ice-front', title: 'The ice front', color: '#e8f4ff', color2: '#9ac0d8', kind: 'iceFront',
        caption: 'At the edge of new sea ice, slush freezes into round pancake ice. The Huronian glaciations (about 2.45 to 2.22 billion years ago) reached low latitudes.' + DEBATE },
    { id: 'glacier', title: 'A glacier reaching the sea', color: '#d8ecff', color2: '#7aa0c0', kind: 'glacier',
        caption: 'As the methane greenhouse collapsed, ice grew on the land down to the sea. The Makganyene glaciation left ice-made rocks near the equator of its time.' + DEBATE },
    { id: 'refuge', title: 'The last open water', color: '#ffb46a', color2: '#4ad0a0', kind: 'refuge',
        caption: 'Warm springs around a hotspot keep the water open, and mats live on in it. Refuges like this would let life through a deep freeze.' + DEBATE },
];

export const DAY2B = {
    oxidationTime: 45, // seconds of the sky turning blue
    climbTime: 240, // seconds from the oxidation to the end of the climb
    skyNeed: 2, // sky entries that start the freeze
    skyAlt: 120, // the sky subjects show from this height
    freezeTime: 210, // seconds of the freeze
    portalTime: 60, // seconds to reach the portal after the freeze would end
    // the climb
    ceiling: 200, ceilingLow: 118,
    thinFrom: 130, thinSpan: 80, thinLoss: 0.6, // lift factor 1 - loss * clamp((y - from) / span)
    stallAlt: 140, stallSpeed: 9, stallTime: 1.5,
    uvAlt: 135, uv0: 0.008, uv1: 0.003, // hull wear per second at c.high 1, start to end of the climb
    freezeLevel: 70, // storm tops above this ice the craft
    // the ice
    ice0: 320, iceMin: 35, iceT: 150, iceRag: 25, // R(t) = max(min, ice0 (1 - (t / T)^2)) + rag
    refugeR: 100, // the last open water counts once R is below this
    snowTime: 90, // the snow line falls from the peaks to the shore
    glacierAfter: 40, // the glacier reaches the sea this far into the freeze
    // icing per second
    icing: { clear: 0.006, spray: 0.03, snow: 0.05, stormTop: 0.04, steam: -0.25, plume: -0.4, warm: -0.05 },
    ashDamage: 0.06,
    steamVents: 7, loneVents: 2,
    gust: { warn: 1.2, push: 12, time: 1.8, every: [6, 10] },
    snowBands: 3, snowWidth: 25, snowDrift: 4,
};

// open water radius around the hotspot at t seconds into the freeze
export const iceRadius = (t) => Math.max(DAY2B.iceMin, DAY2B.ice0 * (1 - Math.pow(t / DAY2B.iceT, 2)));
