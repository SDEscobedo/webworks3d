// Checks Six Days' data (src/components/Games/sixDays/timeline.js): the
// log-time mapping, the epochs, the extinction dates, the six days against
// the preprint's table, and the continuity of the keyframed globe states.
//
// Usage (Node 22+): node scripts/verify-six-days.mjs
//
// Exits non-zero if any check fails.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(here, '../src/components/Games/sixDays/timeline.js');
// package.json has no "type": "module", so load the ES module as a data URL.
const M = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(file, 'utf8')).toString('base64'));

let failed = 0, passed = 0;
function ok(name, cond, detail = '') {
    if (cond) passed++;
    else { failed++; console.log(`FAIL ${name}${detail ? ': ' + detail : ''}`); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------- log-time mapping ----------
ok('u(4.5 Ga) = 0', M.uOf(4.5e9) === 0);
ok('u(end of day 6, 11.7 ka) = 1', M.uOf(11.7e3) === 1);
ok('younger than 11.7 ka sits at the end', M.uOf(0) === 1 && M.uOf(1000) === 1);
ok('t(0) = 4.5 Ga', near(M.tOf(0), 4.5e9, 1e-3), String(M.tOf(0)));
ok('t(1) = 11.7 ka', near(M.tOf(1), 11.7e3, 1e-6), String(M.tOf(1)));
for (const T of [4.5e9, 4e9, 2.4e9, 1e9, 541e6, 252e6, 66e6, 1e6, 26e3, 11.7e3]) {
    const back = M.tOf(M.uOf(T));
    ok(`round trip T=${T}`, Math.abs(back - T) <= Math.max(1e-6, T * 1e-9), `got ${back}`);
}
for (let k = 0; k <= 1000; k++) {
    const u = k / 1000;
    if (!near(M.uOf(M.tOf(u)), u, 1e-12)) { ok(`round trip u=${u}`, false, String(M.uOf(M.tOf(u)))); break; }
}
let mono = true;
for (let k = 1; k <= 1000; k++) if (!(M.tOf(k / 1000) < M.tOf((k - 1) / 1000))) mono = false;
ok('t(u) strictly decreasing', mono);
// log axis: equal ratios give equal steps
ok('log axis', near(M.uOf(1e6) - M.uOf(1e7), M.uOf(1e8) - M.uOf(1e9), 1e-4));

// ---------- epochs ----------
const E = M.EPOCHS;
ok('epochs start at 4.5 Ga', E[0].from === 4.5e9);
ok('epochs end today', E[E.length - 1].to === 0);
E.forEach((e, i) => {
    ok(`epoch ${e.name} from > to`, e.from > e.to);
    if (i > 0) ok(`epoch ${e.name} follows ${E[i - 1].name} without gap or overlap`, e.from === E[i - 1].to);
    const sentences = e.text.split(/(?<=[.!?])\s+/).length;
    ok(`epoch ${e.name}: one or two sentences`, sentences >= 1 && sentences <= 2, `${sentences}`);
});
ok('epochAt(2.4 Ga)', E[M.epochAt(2.4e9)].name === 'Paleoproterozoic');
ok('epochAt(today)', E[M.epochAt(0)].name === 'Holocene');
ok('epochAt(66 Ma) = Paleogene (boundary belongs to the younger)', E[M.epochAt(66e6)].name === 'Paleogene');

// ---------- extinctions ----------
const X = Object.fromEntries(M.EXTINCTIONS.map((x) => [x.name, x.T]));
const WANT_X = {
    'End-Ordovician': 443.8e6,
    'Late Devonian (Kellwasser)': 372e6,
    'Late Devonian (Hangenberg)': 359e6,
    'End-Permian': 251.9e6,
    'End-Triassic': 201.4e6,
    'Cretaceous-Paleogene (K-Pg)': 66.0e6,
};
for (const [k, v] of Object.entries(WANT_X)) ok(`extinction ${k} at ${v / 1e6} Ma`, X[k] === v, String(X[k]));
ok('extinctions ordered', M.EXTINCTIONS.every((x, i, a) => i === 0 || x.T < a[i - 1].T));
ok('cue peaks at End-Permian', M.extinctionCue(M.uOf(251.9e6)).index === 3 && near(M.extinctionCue(M.uOf(251.9e6)).strength, 1, 1e-9));
ok('no cue at 1 Ga', M.extinctionCue(M.uOf(1e9)).index === -1);

// ---------- the six days: the preprint's table, verbatim ----------
const TABLE = [
    [1, 'Heavens and earth; darkness on the deep; light; day and night', '1:1–5', 'Light at the surface of the waters (hypothesis: the great clearing)', '13.8 Ga (beginning)', 'Adaptation crisis of near-surface life (hypothesis)', 13.8e9, 13.8e9],
    [2, 'An expanse separating waters below from waters above', '1:6–8', 'Layered, oxidizing atmosphere; ozone layer; closed water cycle', '4.3–3.42 Ga', 'Huronian glaciations after the Great Oxidation Event', 4.3e9, 3.42e9],
    [3, 'Waters gathered, dry land appears; seed-bearing plants and trees', '1:9–13', 'Emerged continents; rooted, seed-bearing forests', '2.5–2.1 Ga', 'Late Devonian crises (Kellwasser, Hangenberg)', 2.5e9, 2.1e9],
    [4, 'Lights for signs, appointed times, days and years', '1:14–19', 'Astronomical cycles (seasons, tides, orbits, clocks) pacing a land biosphere', '372–340 Ma', 'End-Permian extinction', 372e6, 340e6],
    [5, 'Swarms in the waters; flying creatures; the great tanninim', '1:20–23', 'Sea and air filled by Mesozoic fauna: marine reptiles, pterosaurs, birds', '252–247 Ma', 'Cretaceous–Paleogene extinction', 252e6, 247e6],
    [6, 'Cattle, creeping things, wild animals; humanity in the image of God', '1:24–31', 'The mammalian land fauna; Homo sapiens', '66–56 Ma', 'Last glacial period', 66e6, 56e6],
];
ok('six days', M.DAYS.length === 6);
TABLE.forEach(([n, text, ref, relevant, opening, crisis, from, to], i) => {
    const d = M.DAYS[i] || {};
    ok(`day ${n} number`, d.n === n);
    ok(`day ${n} text`, d.text === text, d.text);
    ok(`day ${n} verses`, d.ref === ref, d.ref);
    ok(`day ${n} what becomes relevant`, d.relevant === relevant, d.relevant);
    ok(`day ${n} opening range label`, d.opening === opening, d.opening);
    ok(`day ${n} closing crisis`, d.crisis === crisis, d.crisis);
    ok(`day ${n} opening range values`, d.openFrom === from && d.openTo === to, `${d.openFrom}-${d.openTo}`);
    if (i > 0) ok(`day ${n} opens after day ${n - 1}`, d.openFrom < M.DAYS[i - 1].openTo);
});
ok('day 1 marked as hypothesis', M.DAYS[0].hypothesis === true && M.DAYS.slice(1).every((d) => !d.hypothesis));
ok('preprint link', M.PREPRINT.url === 'https://doi.org/10.5281/zenodo.24881515');
ok('credit line', M.PREPRINT.credit === 'Based on: The Macro-Dynamic Interpretation of Genesis 1: Relevance, Crisis and the Logarithmic Tempo of Earth History (preprint, Zenodo, 2026).');

const spans = M.daySpans();
ok('day 1 starts off the left end', spans[0].offLeft && spans[0].u0 === 0 && spans.slice(1).every((s) => !s.offLeft));
spans.forEach((s, i) => {
    ok(`day ${s.n} span ordered`, s.u0 <= s.uOpen && s.uOpen <= s.u1);
    if (i > 0) ok(`day ${s.n} starts where day ${s.n - 1} ends`, s.u0 === spans[i - 1].u1);
});
ok('day 6 ends at the last glacial period (115 ka), crisis to 11.7 ka', near(M.tOf(spans[5].u1), 115e3, 1e-3) && near(M.tOf(spans[5].uCrisisEnd), 11.7e3, 1e-3));
ok('dayAt', M.dayAt(4.4e9) === 0 && M.dayAt(3e9) === 1 && M.dayAt(1e9) === 2 && M.dayAt(300e6) === 3 && M.dayAt(100e6) === 4 && M.dayAt(1e6) === 5 && M.dayAt(1e3) === -1);

// ---------- keyframes ----------
const K = M.KEYFRAMES;
ok('keyframes cover the axis', K[0].T === 4.5e9 && K[K.length - 1].T === M.T_END);
K.forEach((k, i) => {
    if (i > 0) ok(`keyframe ${k.T} ordered`, k.T < K[i - 1].T && k.u > K[i - 1].u);
    for (const key of M.NUMERIC_KEYS) ok(`keyframe ${k.T} ${key} finite`, Number.isFinite(k[key]));
    for (const key of M.COLOR_KEYS) ok(`keyframe ${k.T} ${key}`, Array.isArray(k[key]) && k[key].length === 3 && k[key].every((v) => v >= 0 && v <= 1));
    ok(`keyframe ${k.T} layout`, !!M.LAYOUTS[k.layout]);
});
for (const [name, L] of Object.entries(M.LAYOUTS)) {
    ok(`layout ${name} has 16 blobs`, L.length === M.BLOB_RADII.length && L.every(([la, lo]) => Math.abs(la) <= 90 && Math.abs(lo) <= 180));
}

// continuity at every keyframe and on a fine sweep
function maxDiff(a, b) {
    let m = 0;
    for (const k of M.NUMERIC_KEYS) m = Math.max(m, Math.abs(a[k] - b[k]) / (k.startsWith('ice') || k.startsWith('sea') && k !== 'sea' ? 90 : 1));
    for (const k of M.COLOR_KEYS) for (let j = 0; j < 3; j++) m = Math.max(m, Math.abs(a[k][j] - b[k][j]));
    a.blobs.forEach((p, j) => { for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(p[c] - b.blobs[j][c])); });
    return m;
}
const EPS = 1e-9;
K.forEach((k) => {
    const at = M.stateAt(k.u);
    for (const key of M.NUMERIC_KEYS) ok(`state at keyframe ${k.T} matches ${key}`, near(at[key], k[key], 1e-9), `${at[key]} vs ${k[key]}`);
    if (k.u > 0 && k.u < 1) {
        const d = maxDiff(M.stateAt(k.u - EPS), M.stateAt(k.u + EPS));
        ok(`continuous at keyframe ${k.T}`, d < 1e-5, d.toExponential(2));
    }
    const L = M.LAYOUTS[k.layout];
    at.blobs.forEach((b, j) => {
        const v = M.toVec(L[j]);
        if (!(near(b[0], v[0], 1e-9) && near(b[1], v[1], 1e-9) && near(b[2], v[2], 1e-9))) ok(`keyframe ${k.T} blob ${j} at its layout`, false);
    });
});
let worst = 0;
for (let k = 1; k <= 20000; k++) worst = Math.max(worst, maxDiff(M.stateAt((k - 1) / 20000), M.stateAt(k / 20000)));
ok('no jumps on a 20,000-step sweep', worst < 0.2, worst.toFixed(3));
const s0 = M.stateAt(M.uOf(2.3e9));
ok('2.3 Ga is a snowball', s0.iceN < 10 && s0.seaN < 10);
ok('the end of the axis has no haze', M.stateAt(1).haze < 0.05);
ok('Devonian greening', M.stateAt(M.uOf(450e6)).green < M.stateAt(M.uOf(360e6)).green);
ok('LGM ice reaches 45 deg', near(M.stateAt(M.uOf(22e3)).iceN, 45, 1e-9));

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
