// Day 1, act B, "The Clearing" (pure data, no three.js): the near-surface
// colonies, their captions and the numbers of the light part of the day's
// level (day1.js). The preprint's hypothesis: the haze breaks and light
// reaches the surface of the waters; the adaptation crisis of near-surface
// life follows; then the climb through the breaking clouds to the Sun.

const HYP = 'Scene for the preprint\'s hypothesis; stylized.';
export const COLONIES_1B = [
    { id: 'c-emerald', title: 'Emerald shallows mat', color: '#3ee88a', color2: '#e8ff7a' },
    { id: 'c-rust', title: 'Rust-red film', color: '#ff6a3d', color2: '#ffd36b' },
    { id: 'c-violet', title: 'Violet tufts', color: '#b07bff', color2: '#ffb3f0' },
    { id: 'c-gold', title: 'Golden lagoon mat', color: '#ffc23a', color2: '#7affd1' },
    { id: 'c-teal', title: 'Teal ribbon colony', color: '#2fd6d0', color2: '#c4fff4' },
    { id: 'c-rose', title: 'Rose ring colony', color: '#ff7aa8', color2: '#fff0b8' },
];
export const CAPTIONS_1B = {
    react: 'Near-surface life meets direct light: the colony brightens and spreads into it. ' + HYP,
    survivor: 'This colony drew back into shade and deeper water, and lasted. ' + HYP,
    lost: 'This colony stayed at the surface and bleached out. ' + HYP,
    sun: 'The Sun through the breaking clouds: the clearing. ' + HYP,
};

export const DAY1B = {
    timeLimit: 480, // seconds for the light part, from the clearing
    react: 5, // reaction entries that start the crisis
    fates: 4, // crisis entries that start the climb (one of each kind at least)
    lightMax: 150, crisisMax: 150,
    fateTime: 30, // seconds for a colony's fate to show
    fateStagger: 40, // colonies meet their fate over this spread
    gapRadius: 26, // the break in the clouds you climb through
    cloudBase: 82,
    sunElev: 0.5,
    heatSun: 0.042, heatShade: 0.07, heatWater: 0.32, overheat: 0.05,
    clouds: 10,
};
