// Six Days: the timeline data and the globe's keyframed states.
// Pure module (no three.js, no DOM), so scripts/verify-six-days.mjs can
// check it in Node.
//
// Time is T, in years before present (0 = today). The scrubber position is
// u in [0, 1] on a logarithmic axis of T: u = 0 at 4.5 Ga, u = 1 at the end
// of day 6 (the end of the last glacial period, 11.7 ka). The axis stops
// there: on a log axis the last 11,700 years would take a sixth of the
// width and squeeze the six days. Anything younger sits at u = 1.

export const T_MAX = 4.5e9;
export const T_END = 11.7e3; // the end of day 6's closing crisis (LAST_GLACIAL.to)
const L_MAX = Math.log10(T_MAX);
const L_MIN = Math.log10(T_END);

export const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function uOf(T) {
    const t = Math.min(Math.max(+T || 0, T_END), T_MAX);
    return clamp01((L_MAX - Math.log10(t)) / (L_MAX - L_MIN));
}

export function tOf(u) {
    const x = clamp01(+u || 0);
    return x >= 1 ? T_END : Math.pow(10, L_MAX - x * (L_MAX - L_MIN));
}

const GA = 1e9, MA = 1e6, KA = 1e3;

// "2.40 billion years ago", "252 million years ago", "21,000 years ago", "Today"
export function formatAgo(T) {
    if (T >= 1e9) return `${(T / GA).toFixed(2)} billion years ago`;
    if (T >= 1e8) return `${Math.round(T / MA)} million years ago`;
    if (T >= 1e6) return `${(T / MA).toFixed(1)} million years ago`;
    if (T >= 1e4) return `${(Math.round(T / 100) * 100).toLocaleString('en-US')} years ago`;
    if (T >= 50) return `${(Math.round(T / 10) * 10).toLocaleString('en-US')} years ago`;
    return 'Today';
}

// short axis labels: 4 Ga, 500 Ma, 10 ka
export function formatShort(T) {
    if (T === 0) return 'today';
    if (T >= GA) return `${+(T / GA).toFixed(2)} Ga`;
    if (T >= MA) return `${+(T / MA).toFixed(2)} Ma`;
    return `${+(T / KA).toFixed(2)} ka`;
}

export const TICKS = [4e9, 2e9, 1e9, 500e6, 200e6, 100e6, 50e6, 20e6, 10e6, 1e6, 100e3, T_END];

// ---------- epochs (contiguous, oldest first; ICS boundaries) ----------
export const EPOCHS = [
    { name: 'Hadean', from: 4.5e9, to: 4.0e9, color: '#7c2d12',
        text: 'Earth forms, and a collision with a Mars-sized body probably makes the Moon. The magma ocean cools, and liquid water is present by about 4.4 billion years ago under a thick, hot atmosphere.' },
    { name: 'Archean', from: 4.0e9, to: 2.5e9, color: '#92400e',
        text: 'Oceans cover almost everything; volcanic islands and the first continental crust rise above them. Microbial life is present by about 3.5 billion years ago, under oxygen-free air that was probably hazy with methane.' },
    { name: 'Paleoproterozoic', from: 2.5e9, to: 1.6e9, color: '#0f766e',
        text: 'Oxygen made by cyanobacteria builds up in the air in the Great Oxidation Event, about 2.4 billion years ago, and the Huronian glaciations follow. Later the continents gather into Columbia (Nuna).' },
    { name: 'Mesoproterozoic', from: 1.6e9, to: 1.0e9, color: '#0e7490',
        text: 'A long, stable stretch sometimes called the "boring billion". Eukaryotes diversify in the oceans, and the continents assemble into Rodinia by about 1 billion years ago.' },
    { name: 'Neoproterozoic', from: 1.0e9, to: 538.8e6, color: '#1d4ed8',
        text: 'Rodinia breaks apart. Two near-global "snowball" glaciations, about 717 to 635 million years ago, are followed by the first large multicellular animals of the Ediacaran.' },
    { name: 'Cambrian to Silurian', from: 538.8e6, to: 419.2e6, color: '#4338ca',
        text: 'Animal life diversifies rapidly in the Cambrian seas. Simple plants begin to colonize the land by about 470 million years ago; Gondwana lies in the south.' },
    { name: 'Devonian', from: 419.2e6, to: 358.9e6, color: '#15803d',
        text: 'Vascular plants spread and the first forests appear, with seed plants late in the period. Fish diversify, and the first four-limbed vertebrates come ashore.' },
    { name: 'Carboniferous and Permian', from: 358.9e6, to: 251.9e6, color: '#3f6212',
        text: 'Coal-swamp forests grow while ice sheets cover the southern polar lands. The continents merge into Pangaea, where reptiles and the ancestors of mammals spread.' },
    { name: 'Triassic', from: 251.9e6, to: 201.4e6, color: '#a16207',
        text: 'Life recovers slowly on a hot, dry Pangaea after the End-Permian extinction. The first dinosaurs, pterosaurs and mammals appear, and marine reptiles fill the seas.' },
    { name: 'Jurassic', from: 201.4e6, to: 145.0e6, color: '#0369a1',
        text: 'Pangaea splits and the Atlantic begins to open. Dinosaurs dominate the land, and the first birds appear.' },
    { name: 'Cretaceous', from: 145.0e6, to: 66.0e6, color: '#047857',
        text: 'A warm greenhouse world with no permanent polar ice and high seas flooding the continents. Flowering plants spread.' },
    { name: 'Paleogene', from: 66.0e6, to: 23.03e6, color: '#b45309',
        text: 'Mammals diversify quickly after the K-Pg extinction. The climate is warmest around 50 million years ago; an ice sheet forms on Antarctica by about 34 million years ago.' },
    { name: 'Neogene', from: 23.03e6, to: 2.58e6, color: '#ca8a04',
        text: 'The continents near their present positions and the climate cools; grasslands spread. The human lineage separates from that of chimpanzees in Africa, roughly 7 million years ago.' },
    { name: 'Pleistocene', from: 2.58e6, to: 115e3, color: '#0284c7',
        text: 'Northern ice sheets grow and shrink in cycles paced by changes in Earth\'s orbit. Homo sapiens appears in Africa about 300,000 years ago.' },
    { name: 'Last glacial period', from: 115e3, to: 11.7e3, color: '#38bdf8',
        text: 'Ice sheets reach their maximum about 26,000 to 19,000 years ago, covering much of North America and northern Europe, with sea level about 120 m lower. Modern humans spread to every continent but Antarctica.' },
    { name: 'Holocene', from: 11.7e3, to: 0, color: '#22c55e',
        text: 'A stable, warm interglacial. Farming begins about 11,000 years ago, and towns and civilizations follow.' },
];

export function epochAt(T) {
    for (let i = 0; i < EPOCHS.length; i++) if (T > EPOCHS[i].to) return i;
    return EPOCHS.length - 1;
}

// ---------- major mass extinctions ----------
export const EXTINCTIONS = [
    { name: 'End-Ordovician', T: 443.8e6, text: 'Linked to a short, intense glaciation; most marine species are lost.' },
    { name: 'Late Devonian (Kellwasser)', T: 372e6, text: 'The first of the Late Devonian crises; reef ecosystems collapse.' },
    { name: 'Late Devonian (Hangenberg)', T: 359e6, text: 'A second crisis closes the Devonian, hitting marine life and early forests.' },
    { name: 'End-Permian', T: 251.9e6, text: 'The largest known mass extinction; most marine species and many land groups disappear.' },
    { name: 'End-Triassic', T: 201.4e6, text: 'Volcanism as Pangaea rifts; many groups vanish and dinosaurs rise to dominance.' },
    { name: 'Cretaceous-Paleogene (K-Pg)', T: 66.0e6, text: 'An asteroid impact ends the non-avian dinosaurs and about three-quarters of species.' },
];

// Strength of the extinction cue at scrubber position u (0..1, a narrow
// bump round each event) and which event it belongs to.
export const CUE_WIDTH = 0.006;
export function extinctionCue(u) {
    let best = -1, strength = 0;
    EXTINCTIONS.forEach((e, i) => {
        const d = (u - uOf(e.T)) / CUE_WIDTH;
        const s = Math.exp(-d * d);
        if (s > strength) { strength = s; best = i; }
    });
    return { index: strength > 0.05 ? best : -1, strength: strength > 0.05 ? strength : 0 };
}

// ---------- the six days ----------
// Exactly the preprint's table. openFrom/openTo bound the opening range
// (years before present); for day 1 the opening is the beginning, 13.8 Ga,
// before Earth exists, so it starts off the left end of the axis.
export const PREPRINT = {
    url: 'https://doi.org/10.5281/zenodo.24881515',
    credit: 'Based on: The Macro-Dynamic Interpretation of Genesis 1: Relevance, Crisis and the Logarithmic Tempo of Earth History (preprint, Zenodo, 2026).',
};

export const DAYS = [
    { n: 1, color: '#f8fafc', hypothesis: true,
        text: 'Heavens and earth; darkness on the deep; light; day and night', ref: '1:1–5',
        relevant: 'Light at the surface of the waters (hypothesis: the great clearing)',
        opening: '13.8 Ga (beginning)', openFrom: 13.8e9, openTo: 13.8e9,
        crisis: 'Adaptation crisis of near-surface life (hypothesis)' },
    { n: 2, color: '#7dd3fc',
        text: 'An expanse separating waters below from waters above', ref: '1:6–8',
        relevant: 'Layered, oxidizing atmosphere; ozone layer; closed water cycle',
        opening: '4.3–3.42 Ga', openFrom: 4.3e9, openTo: 3.42e9,
        crisis: 'Huronian glaciations after the Great Oxidation Event' },
    { n: 3, color: '#86efac',
        text: 'Waters gathered, dry land appears; seed-bearing plants and trees', ref: '1:9–13',
        relevant: 'Emerged continents; rooted, seed-bearing forests',
        opening: '2.5–2.1 Ga', openFrom: 2.5e9, openTo: 2.1e9,
        crisis: 'Late Devonian crises (Kellwasser, Hangenberg)' },
    { n: 4, color: '#fde68a',
        text: 'Lights for signs, appointed times, days and years', ref: '1:14–19',
        relevant: 'Astronomical cycles (seasons, tides, orbits, clocks) pacing a land biosphere',
        opening: '372–340 Ma', openFrom: 372e6, openTo: 340e6,
        crisis: 'End-Permian extinction' },
    { n: 5, color: '#c4b5fd',
        text: 'Swarms in the waters; flying creatures; the great tanninim', ref: '1:20–23',
        relevant: 'Sea and air filled by Mesozoic fauna: marine reptiles, pterosaurs, birds',
        opening: '252–247 Ma', openFrom: 252e6, openTo: 247e6,
        crisis: 'Cretaceous–Paleogene extinction' },
    { n: 6, color: '#fca5a5',
        text: 'Cattle, creeping things, wild animals; humanity in the image of God', ref: '1:24–31',
        relevant: 'The mammalian land fauna; Homo sapiens',
        opening: '66–56 Ma', openFrom: 66e6, openTo: 56e6,
        crisis: 'Last glacial period' },
];

// Day 6's closing crisis, the last glacial period (115-11.7 ka).
export const LAST_GLACIAL = { from: 115e3, to: 11.7e3 };

// Where each day sits on the axis: a day runs from its opening to the next
// day's opening; day 6 runs to the last glacial period, shown after it as
// its closing crisis. u values are clamped to the axis (day 1: offLeft).
export function daySpans() {
    return DAYS.map((d, i) => {
        const next = DAYS[i + 1];
        const endT = next ? next.openFrom : LAST_GLACIAL.from;
        return {
            n: d.n,
            offLeft: d.openFrom > T_MAX,
            u0: uOf(d.openFrom), // start (clamped to 0 for day 1)
            uOpen: uOf(d.openTo), // end of the opening range
            u1: uOf(endT),
            uCrisisEnd: next ? null : uOf(LAST_GLACIAL.to),
        };
    });
}

export function dayAt(T) {
    for (let i = DAYS.length - 1; i >= 0; i--) {
        if (T <= DAYS[i].openFrom) return (i === DAYS.length - 1 && T < LAST_GLACIAL.to) ? -1 : i;
    }
    return 0;
}

// ---------- continents ----------
// The land is drawn from 16 soft caps ("blobs") that keep their identity
// and drift between a few stylized layouts. Positions are [lat, lon] in
// degrees; radius in radians at full size. Approximate, not a reconstruction.
export const BLOB_NAMES = [
    'N America N', 'N America S', 'C America', 'S America N', 'S America S', 'Europe', 'Asia W', 'Asia E',
    'China', 'India', 'Africa N', 'Africa S', 'Arabia', 'Australia', 'Antarctica', 'Greenland',
];
export const BLOB_RADII = [0.36, 0.27, 0.09, 0.31, 0.21, 0.2, 0.36, 0.36, 0.24, 0.15, 0.36, 0.29, 0.14, 0.27, 0.38, 0.16];

// Archean-Paleoproterozoic: small scattered cratons (fixed pseudo-random)
function protoLayout() {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    return BLOB_RADII.map(() => [Math.round((rnd() * 2 - 1) * 55), Math.round(rnd() * 360 - 180)]);
}

export const LAYOUTS = {
    proto: protoLayout(),
    columbia: [[30, -110], [12, -105], [0, -95], [-10, -130], [-28, -125], [42, -80], [48, -125], [40, -150], [18, -150], [0, -150], [-12, -90], [-35, -100], [-5, -70], [25, -175], [-5, -175], [55, -100]],
    rodinia: [[5, 0], [-15, 5], [-25, 12], [-30, 32], [-50, 36], [26, 18], [36, 2], [46, 22], [35, -35], [30, -55], [-35, -14], [-55, 2], [-10, -40], [20, -35], [5, -30], [22, -16]],
    gondwana: [[5, -75], [-8, -86], [-15, -92], [-30, -25], [-55, -30], [-40, -58], [12, 140], [28, 162], [5, 112], [-15, 50], [-30, 10], [-55, 10], [-10, 25], [-5, 90], [-22, 72], [16, -60]],
    pangaea: [[40, -40], [22, -30], [10, -18], [-8, -25], [-35, -25], [40, 5], [55, 40], [58, 85], [20, 95], [-35, 40], [10, 5], [-18, 15], [10, 25], [-50, 62], [-62, 25], [56, -24]],
    modern: [[55, -100], [37, -95], [15, -88], [-5, -62], [-32, -66], [50, 15], [58, 75], [58, 120], [30, 108], [20, 78], [15, 12], [-12, 25], [23, 46], [-25, 134], [-88, 30], [73, -40]],
};

// Break-up of Pangaea: in-between layouts on the way to today's.
function mixLayout(a, b, f) {
    return a.map((p, j) => {
        const v = slerp(toVec(p), toVec(b[j]), f);
        return [Math.asin(Math.max(-1, Math.min(1, v[1]))) * 180 / Math.PI, Math.atan2(-v[2], v[0]) * 180 / Math.PI];
    });
}
LAYOUTS.cretaceous = mixLayout(LAYOUTS.pangaea, LAYOUTS.modern, 0.5);
LAYOUTS.eocene = mixLayout(LAYOUTS.pangaea, LAYOUTS.modern, 0.82);

// ---------- the globe's keyframes ----------
// Each keyframe lists what changes; everything else carries forward from the
// one before (resolved below). Colours are sRGB 0..1.
//   layout      continent layout name (see LAYOUTS)
//   landScale   size of the continents (0 = none)
//   sea         sea level (0.5 = today; higher floods the land)
//   magma       molten surface glow
//   haze, hazeCol   haze over the surface (amount, colour)
//   atmo, atmoK     colour and strength of the atmosphere rim
//   ocean       deep-ocean colour; barren = colour of bare land
//   green       vegetation cover
//   iceN, iceS  latitude (deg) poleward of which land is ice-covered (90 = none)
//   seaN, seaS  same for sea ice
//   clouds      cloud cover
export const KEYFRAMES_RAW = [
    { T: 4.5e9, layout: 'proto', landScale: 0, sea: 0.5, magma: 1, haze: 0.9, hazeCol: [0.30, 0.20, 0.15],
        atmo: [0.75, 0.40, 0.20], atmoK: 0.9, ocean: [0.04, 0.06, 0.06], barren: [0.24, 0.22, 0.21], green: 0,
        iceN: 90, iceS: 90, seaN: 90, seaS: 90, clouds: 0.5 },
    { T: 4.4e9, magma: 0, haze: 0.65, hazeCol: [0.42, 0.30, 0.20] },
    { T: 4.3e9, landScale: 0.12 },
    { T: 3.5e9, landScale: 0.3, haze: 0.5, hazeCol: [0.70, 0.45, 0.22], atmo: [0.85, 0.55, 0.25], ocean: [0.05, 0.12, 0.12], clouds: 0.45 },
    { T: 2.7e9, landScale: 0.45, haze: 0.5, hazeCol: [0.78, 0.50, 0.22], barren: [0.36, 0.30, 0.26] },
    { T: 2.5e9, haze: 0.35, atmo: [0.75, 0.65, 0.55], atmoK: 0.8 },
    // Great Oxidation Event: the haze clears, the sky turns blue, ice spreads
    { T: 2.42e9, haze: 0.12, hazeCol: [0.75, 0.68, 0.60], atmo: [0.45, 0.65, 1.0], ocean: [0.02, 0.10, 0.30], iceN: 55, iceS: 55, seaN: 60, seaS: 60 },
    // Huronian glaciation at its height
    { T: 2.3e9, haze: 0.05, iceN: 4, iceS: 4, seaN: 6, seaS: 6, clouds: 0.3 },
    { T: 2.22e9, haze: 0.03, iceN: 90, iceS: 90, seaN: 90, seaS: 90, clouds: 0.5 },
    { T: 2.0e9, landScale: 0.55, ocean: [0.02, 0.09, 0.32] },
    { T: 1.8e9, layout: 'columbia', landScale: 0.65 },
    { T: 1.0e9, layout: 'rodinia', landScale: 0.82, barren: [0.50, 0.40, 0.31], haze: 0.02 },
    { T: 730e6 },
    // Cryogenian snowball glaciations (Sturtian, Marinoan)
    { T: 700e6, iceN: 5, iceS: 5, seaN: 8, seaS: 8 },
    { T: 640e6 },
    { T: 620e6, iceN: 90, iceS: 90, seaN: 90, seaS: 90 },
    { T: 540e6, layout: 'gondwana', landScale: 0.9 },
    { T: 470e6, green: 0.08 },
    { T: 419e6, green: 0.2 },
    { T: 360e6, green: 0.75 },
    { T: 340e6, iceS: 60, seaS: 62 },
    { T: 300e6, layout: 'pangaea', landScale: 1 },
    { T: 260e6, iceS: 90, seaS: 90, green: 0.7 },
    { T: 252e6, green: 0.65 },
    { T: 245e6, green: 0.45 },
    { T: 200e6, layout: 'pangaea', green: 0.7, sea: 0.6 },
    { T: 100e6, layout: 'cretaceous', sea: 0.75, green: 0.85 },
    { T: 66e6, sea: 0.7 },
    { T: 50e6, layout: 'eocene', green: 0.95, sea: 0.6 },
    { T: 34e6, iceS: 64, seaS: 64 },
    { T: 10e6, layout: 'modern', sea: 0.5, green: 0.85 },
    { T: 2.6e6, iceN: 68, seaN: 72, green: 0.8 },
    { T: 115e3, iceN: 62, seaN: 68, sea: 0.48 },
    // Last Glacial Maximum, 26-19 ka
    { T: 26e3, iceN: 45, seaN: 55, iceS: 60, seaS: 55, sea: 0.38, green: 0.65 },
    { T: 19e3 },
    { T: 11.7e3, iceN: 66, seaN: 72, iceS: 64, seaS: 62, sea: 0.5, green: 0.85 },
];

export const NUMERIC_KEYS = ['landScale', 'sea', 'magma', 'haze', 'atmoK', 'green', 'iceN', 'iceS', 'seaN', 'seaS', 'clouds'];
export const COLOR_KEYS = ['hazeCol', 'atmo', 'ocean', 'barren'];

export const KEYFRAMES = (() => {
    const out = [];
    let prev = null;
    for (const k of KEYFRAMES_RAW) {
        const full = { ...(prev || {}), ...k };
        full.u = uOf(full.T);
        out.push(full);
        prev = full;
    }
    return out;
})();

// unit vector from [lat, lon] (deg); y is the spin axis
export function toVec([lat, lon]) {
    const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
    return [Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)];
}

function slerp(a, b, f) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    d = Math.min(1, Math.max(-1, d));
    const om = Math.acos(d);
    if (om < 1e-6) return a.slice();
    const s = Math.sin(om);
    const wa = Math.sin((1 - f) * om) / s, wb = Math.sin(f * om) / s;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

const lerp = (a, b, f) => a + (b - a) * f;

// The globe's state at scrubber position u: every numeric/colour field,
// plus blobs = [x, y, z, radius] x 16. Linear in u between keyframes, so it
// is continuous at every keyframe.
export function stateAt(u) {
    const x = clamp01(u);
    let i = 0;
    while (i < KEYFRAMES.length - 2 && x > KEYFRAMES[i + 1].u) i++;
    const a = KEYFRAMES[i], b = KEYFRAMES[i + 1];
    const f = b.u > a.u ? clamp01((x - a.u) / (b.u - a.u)) : 0;
    const s = { u: x, T: tOf(x) };
    for (const k of NUMERIC_KEYS) s[k] = lerp(a[k], b[k], f);
    for (const k of COLOR_KEYS) s[k] = a[k].map((v, j) => lerp(v, b[k][j], f));
    const la = LAYOUTS[a.layout], lb = LAYOUTS[b.layout];
    s.blobs = BLOB_RADII.map((r, j) => {
        const p = slerp(toVec(la[j]), toVec(lb[j]), f);
        return [p[0], p[1], p[2], r * s.landScale];
    });
    return s;
}
