// Day 2, part A, "The oxygen makers" (pure data, no three.js): the life and
// sights of the tidal flats about 2.5 billion years ago, and the numbers of
// that part of the day's level (day2.js). Cyanobacteria build stromatolites
// in the shallows and pour out oxygen; storms cross the flats; where the
// oxygenated shallow water meets iron-rich deep water, rust settles out.
// Captions say what is known today, and mark what is debated.

export const FLATS_2A = [
    { id: 'strom-dome', kind: 'dome', where: 'flat', title: 'Domed stromatolites', color: '#9fbf5a', color2: '#5a4a6a',
        caption: 'Stromatolites are rocks built by microbial mats: the mat traps sediment and binds it, layer on layer. Domed heads like these still grow in Shark Bay, Australia.' },
    { id: 'strom-column', kind: 'column', where: 'flat', title: 'Branching columns', color: '#7fae6a', color2: '#6a4e5e',
        caption: 'Some stromatolites grow as columns that split as they rise. Branching columns are common in rocks of this age.' },
    { id: 'strom-cone', kind: 'cone', where: 'flat', title: 'Conical stromatolites', color: '#a8b86a', color2: '#5e4a58',
        caption: 'Steep cones (Conophyton) grew where the water was quiet; they are typical of Archean and early Proterozoic rocks.' },
    { id: 'mat-cracks', kind: 'cracks', where: 'flat', title: 'Mat with mud cracks', color: '#c2a86a', color2: '#4e6a3a',
        caption: 'Where a mat-covered flat dries at low tide, the mat shrinks and cracks into polygons with curled edges; such cracks are kept in the rock.' },
    { id: 'pearls', kind: 'pearls', where: 'flat', title: 'Oxygen pearls', color: '#e6fff4', color2: '#6abf7a', near: 3, far: 10, r: 3,
        caption: 'In sunlight, cyanobacteria make oxygen faster than the water takes it up, and bubbles gather on the mat. Their oxygen is what changed the air. Only seen in sunlight.' },
    { id: 'iron-front', kind: 'iron', where: 'edge', title: 'The iron front', color: '#c8642e', color2: '#6a9a72', near: 10, far: 36, r: 9,
        caption: 'Deep water rich in dissolved iron meets oxygenated shallow water and rust settles out. Banded iron formations formed mostly in deeper water like this. Green iron-rich water is a recent hypothesis.' },
];

// the storm, photographed from outside: a subject that moves with its cell
export const STORM_ENTRY = {
    id: 'thunderstorm', title: 'Archean thunderstorm', color: '#b8c4d8', kind: 'storm',
    caption: 'A warm climate with much CO2 and methane, and a day of about 17 hours, made frequent storms; storm beds (tempestites) are common in rocks of this age.',
};

const STYL = ' Stylized: when cyanobacteria took to open water in large numbers is debated.';
export const BLOOMS_2A = [
    { id: 'bloom-streaks', kind: 'bloom', where: 'open', title: 'Bloom streaks', color: '#6ad07a', color2: '#2f8a5a',
        caption: 'Blooms of floating cyanobacteria stretch into streaks along the currents, as they do in satellite images today.' + STYL },
    { id: 'bloom-eddy', kind: 'bloom', where: 'open', title: 'Bloom eddy', color: '#8ae08a', color2: '#2a7a6a',
        caption: 'A slow eddy winds a bloom into a spiral.' + STYL },
    { id: 'bloom-iron', kind: 'bloom', where: 'iron', title: 'Bloom over the iron front', color: '#b0c860', color2: '#c8642e',
        caption: 'Nutrients and iron where waters meet feed a bloom above the rust.' + STYL },
];

export const DAY2A = {
    need: 6, // flats and bloom entries that start the oxidation
    timeLimit: 480, // seconds for the flats
    bloomAfter: 3, // blooms show after this many flats entries...
    bloomTime: 180, // ...or at this time
    tide: 1.5, tidePeriod: 90, // the tidal current over the flats
    stormsEarly: 2, stormsLate: 3, lateAt: 180,
};
