// Light Clock: shaders, the sky and the objects drawn in the three panels.
// Everything created here is tracked so the game can dispose it on teardown.
import * as THREE from 'three';
import { BEAM_EXPONENT } from './relativity.js';

// Hex colours are authored in sRGB; the renderer outputs sRGB, so material
// colours are converted to linear (the sky shaders write sRGB directly).
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

export const COLORS = {
    mirror: 0xb9d3ff,
    post: 0x48608a,
    photon: 0xfff2a6,
    glow: 0xffc94a,
    trail: 0xffb347,
    ground: 0x3c5378,
    groundMajor: 0x6b86b8,
    lampShip: 0xffd45a,
    lampStation: 0x5fe0c0,
    station: 0x8ea3c4,
    stationDark: 0x4a5b78,
    panel: 0x9ad0ff,
    ruler: 0x5fe0c0,
    ship: 0xe0902e,
};

export function createAssets() {
    const geometries = [];
    const materials = [];
    const track = (x) => (geometries.push(x), x);
    const trackMaterial = (x) => (materials.push(x), x);
    const basic = (hex, extra = {}) => trackMaterial(new THREE.MeshBasicMaterial({ color: lin(hex), ...extra }));
    return {
        track,
        trackMaterial,
        basic,
        plane: track(new THREE.PlaneGeometry(1, 1)),
        disc: track(new THREE.CircleGeometry(1, 24)),
        dispose() {
            geometries.forEach((x) => x.dispose());
            materials.forEach((x) => x.dispose());
            geometries.length = 0;
            materials.length = 0;
        },
    };
}

// ---------- the sky ----------
// Shared GLSL: aberration of a station-frame direction n into the ship frame.
// Same formula as aberrate() in relativity.js:
//   cos theta' = (cos theta + beta) / (1 + beta cos theta);
// the direction keeps its azimuth around the line of motion.
const ABERRATION_GLSL = /* glsl */ `
uniform float uBeta;
uniform float uGamma;
uniform vec3 uForward;
vec3 aberrateDir(vec3 n, out float cosShip) {
    float c = dot(n, uForward);
    cosShip = (c + uBeta) / (1.0 + uBeta * c);
    vec3 perp = n - c * uForward;
    float pl = length(perp);
    vec3 side = pl > 1e-6 ? perp / pl : vec3(0.0);
    return cosShip * uForward + sqrt(max(0.0, 1.0 - cosShip * cosShip)) * side;
}
`;

// Stars: each vertex is a station-frame direction with a blackbody
// temperature and a base flux. The vertex shader aberrates the direction,
// applies the Doppler factor D = 1 / (gamma (1 - beta cos theta')) to the
// temperature (a shifted blackbody is a blackbody at D*T) and beams the flux
// by D^uBeamExp. uBeamExp is BEAM_EXPONENT = 4 (bolometric flux of a point
// source) or 0 with beaming switched off. With beaming on, the visible-band
// share is also approximated: stars fade out below ~2000 K rather than being
// integrated against the eye's response. With it off, only the colour
// changes (clamped at the 1000 K colour), to show the shift alone.
const STAR_VERT = /* glsl */ `
${ABERRATION_GLSL}
attribute float aTemp;
attribute float aFlux;
uniform float uBeamExp;
uniform float uSize;
varying vec3 vColor;
varying float vAlpha;

// Blackbody colour (sRGB, 0..1) for T in kelvin: a standard curve fit
// (Tanner Helland), good to a few per cent from 1000 K to 40000 K.
vec3 blackbody(float T) {
    float t = clamp(T, 1000.0, 40000.0) / 100.0;
    float r = t <= 66.0 ? 1.0 : clamp(1.29293618606 * pow(t - 60.0, -0.1332047592), 0.0, 1.0);
    float g = t <= 66.0 ? clamp(0.39008157876 * log(t) - 0.63184144378, 0.0, 1.0)
                        : clamp(1.12989086089 * pow(t - 60.0, -0.0755148492), 0.0, 1.0);
    float b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.54320678911 * log(t - 10.0) - 1.19625408914, 0.0, 1.0));
    return vec3(r, g, b);
}

void main() {
    float cosShip;
    vec3 d = aberrateDir(normalize(position), cosShip);
    float D = 1.0 / (uGamma * (1.0 - uBeta * cosShip));
    float T = aTemp * D;
    float visible = uBeamExp > 0.0 ? smoothstep(700.0, 2400.0, T) : 1.0;
    float flux = aFlux * pow(D, uBeamExp) * visible;
    vColor = blackbody(T);
    // shown on a log (magnitude-like) scale, as the eye sees it: the
    // faintest stars at rest sit 4 magnitudes above the cut-off, and the
    // scale spans ~8.7 magnitudes before it saturates
    vAlpha = clamp(log(max(flux, 1e-9) / (0.05 / 40.0)) / log(3000.0), 0.0, 1.0);
    gl_PointSize = uSize * min(1.0 + 0.6 * log(1.0 + 2.0 * flux), 2.5);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(d * 100.0, 1.0);
}
`;
const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float a = vAlpha * (1.0 - r2);
    gl_FragColor = vec4(vColor, a);
}
`;

// Star temperatures by rough share of a naked-eye-ish sample.
const STAR_TYPES = [
    [3300, 0.30], [4400, 0.28], [5700, 0.17], [6700, 0.12], [8800, 0.08], [15000, 0.05],
];

function randomDirection(out) {
    const z = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    out[0] = r * Math.cos(a); out[1] = r * Math.sin(a); out[2] = z;
    return out;
}

export function createSky(a, count = 6000) {
    const uniforms = {
        uBeta: { value: 0 },
        uGamma: { value: 1 },
        uForward: { value: new THREE.Vector3(0, 0, -1) },
        uBeamExp: { value: BEAM_EXPONENT },
        uSize: { value: 2 },
    };
    const positions = new Float32Array(count * 3);
    const temps = new Float32Array(count);
    const flux = new Float32Array(count);
    const dir = [0, 0, 0];
    for (let i = 0; i < count; i++) {
        randomDirection(dir);
        positions.set(dir, i * 3);
        let u = Math.random(), k = 0;
        while (k < STAR_TYPES.length - 1 && u > STAR_TYPES[k][1]) { u -= STAR_TYPES[k][1]; k++; }
        temps[i] = STAR_TYPES[k][0] * (0.88 + Math.random() * 0.24);
        // many faint stars, few bright ones
        flux[i] = 0.05 + 1.6 * Math.pow(Math.random(), 7);
    }
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aTemp', new THREE.BufferAttribute(temps, 1));
    geo.setAttribute('aFlux', new THREE.BufferAttribute(flux, 1));
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        uniforms,
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
    }));
    const stars = new THREE.Points(geo, mat);
    stars.frustumCulled = false;

    // Sky grid: station-frame circles of constant angle from the direction
    // of motion (every 30 deg; the 90 deg "side ring" brighter) and meridians,
    // aberrated by the same shader.
    const GRID_VERT = /* glsl */ `
    ${ABERRATION_GLSL}
    attribute float aKind;
    varying float vKind;
    void main() {
        float cosShip;
        vec3 d = aberrateDir(normalize(position), cosShip);
        vKind = aKind;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(d * 100.0, 1.0);
    }`;
    const GRID_FRAG = /* glsl */ `
    uniform float uOpacity;
    varying float vKind;
    void main() {
        vec3 c = mix(vec3(0.25, 0.42, 0.7), vec3(0.45, 0.95, 0.85), vKind);
        gl_FragColor = vec4(c, uOpacity * mix(0.2, 0.75, vKind));
    }`;
    const pts = [], kinds = [];
    const push = (th, ph, kind) => {
        const s = Math.sin(th);
        // forward = -z; x/y around it
        pts.push(s * Math.cos(ph), s * Math.sin(ph), -Math.cos(th));
        kinds.push(kind);
    };
    const DEG = Math.PI / 180;
    const RING = 160;
    for (let th = 30; th <= 150; th += 30) {
        for (let i = 0; i < RING; i++) {
            push(th * DEG, (i / RING) * 2 * Math.PI, th === 90 ? 1 : 0);
            push(th * DEG, ((i + 1) / RING) * 2 * Math.PI, th === 90 ? 1 : 0);
        }
    }
    const MER = 90;
    for (let ph = 0; ph < 360; ph += 30) {
        for (let i = 0; i < MER; i++) {
            const t0 = 4 + (i / MER) * 172, t1 = 4 + ((i + 1) / MER) * 172;
            push(t0 * DEG, ph * DEG, 0);
            push(t1 * DEG, ph * DEG, 0);
        }
    }
    const gridGeo = a.track(new THREE.BufferGeometry());
    gridGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    gridGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kinds), 1));
    const gridUniforms = { ...uniforms, uOpacity: { value: 1 } };
    const gridMat = a.trackMaterial(new THREE.ShaderMaterial({
        uniforms: gridUniforms,
        vertexShader: GRID_VERT,
        fragmentShader: GRID_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: false,
    }));
    const grid = new THREE.LineSegments(gridGeo, gridMat);
    grid.frustumCulled = false;
    grid.renderOrder = -1;

    return {
        stars,
        grid,
        uniforms,
        setSpeed(beta, gamma) {
            uniforms.uBeta.value = beta;
            uniforms.uGamma.value = gamma;
        },
        setBeaming(on) { uniforms.uBeamExp.value = on ? BEAM_EXPONENT : 0; },
        setPixelRatio(pr) { uniforms.uSize.value = 2.2 * pr; },
    };
}

// ---------- panels ----------
function rect(a, mat, w, h, x = 0, y = 0) {
    const m = new THREE.Mesh(a.plane, mat);
    m.scale.set(w, h, 1);
    m.position.set(x, y, 0);
    return m;
}
function disc(a, mat, r, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(a.disc, mat);
    m.scale.set(r, r, 1);
    m.position.set(x, y, z);
    return m;
}

const MIRROR_W = 0.7;
const MIRROR_T = 0.05;

// A light clock: mirrors at y = 0 and y = 1 (units of L), posts at both
// ends. The group's x scale contracts it along the motion.
export function createClock(a) {
    const group = new THREE.Group();
    const body = new THREE.Group(); // contracted part
    const mirrorMat = a.basic(COLORS.mirror);
    const postMat = a.basic(COLORS.post);
    body.add(rect(a, mirrorMat, MIRROR_W, MIRROR_T, 0, -MIRROR_T / 2));
    body.add(rect(a, mirrorMat, MIRROR_W, MIRROR_T, 0, 1 + MIRROR_T / 2));
    body.add(rect(a, postMat, 0.03, 1 + 2 * MIRROR_T, -MIRROR_W / 2 + 0.015, 0.5));
    body.add(rect(a, postMat, 0.03, 1 + 2 * MIRROR_T, MIRROR_W / 2 - 0.015, 0.5));
    group.add(body);
    // tick flash on the bottom mirror
    const flashMat = a.basic(COLORS.glow, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const flash = rect(a, flashMat, MIRROR_W * 1.15, 0.16, 0, -0.03);
    body.add(flash);
    const photon = new THREE.Group();
    photon.add(disc(a, a.basic(COLORS.glow, { transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0.11, 0, 0, 0.1));
    photon.add(disc(a, a.basic(COLORS.photon), 0.045, 0, 0, 0.2));
    group.add(photon);
    return {
        group,
        photon,
        setContraction(f) { body.scale.x = f; },
        flash(v) { flashMat.opacity = v; },
    };
}

// A fading polyline (the photon's path in the station frame).
export function createTrail(a, max = 700) {
    const pos = new Float32Array(max * 3);
    const col = new Float32Array(max * 3);
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, a.trackMaterial(new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })));
    line.frustumCulled = false;
    const base = lin(COLORS.trail);
    let n = 0;
    return {
        line,
        clear() { n = 0; geo.setDrawRange(0, 0); },
        push(x, y) {
            if (n === max) { pos.copyWithin(0, 3); n--; }
            pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = 0;
            n++;
        },
        // keep the numbers small on long runs
        shift(dx) { for (let i = 0; i < n; i++) pos[i * 3] -= dx; },
        update() {
            for (let i = 0; i < n; i++) {
                const k = Math.pow((i + 1) / n, 1.5);
                col[i * 3] = base.r * k; col[i * 3 + 1] = base.g * k; col[i * 3 + 2] = base.b * k;
            }
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
            geo.setDrawRange(0, n);
        },
    };
}

// Ground markers: ticks every 0.5 L (taller every 2 L), period 2 L.
export function createMarkers(a, span = 80, y = -0.22) {
    const pts = [];
    for (let i = 0; i < span; i++) {
        const x = i * 0.5;
        const h = i % 4 === 0 ? 0.16 : 0.07;
        pts.push(x, y, 0, x, y + h, 0);
    }
    pts.push(0, y, 0, span * 0.5, y, 0);
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    return new THREE.LineSegments(geo, a.trackMaterial(new THREE.LineBasicMaterial({ color: lin(COLORS.groundMajor), transparent: true, opacity: 0.7 })));
}

// A small lamp that blinks on each tick of a clock.
export function createLamp(a, hex, r = 0.07) {
    const mat = a.basic(hex, { transparent: true, opacity: 0.25 });
    const m = disc(a, mat, r);
    return { mesh: m, set(v) { mat.opacity = 0.25 + 0.75 * v; } };
}

// The station: 1 unit = 100 m long at rest, centred on x = 0. Drawn as a
// side view; scale.x on the returned group applies the contraction.
export function createStation(a) {
    const g = new THREE.Group();
    const hull = a.basic(COLORS.station);
    const dark = a.basic(COLORS.stationDark);
    const panel = a.basic(COLORS.panel, { transparent: true, opacity: 0.75 });
    const light = a.basic(COLORS.lampStation);
    g.add(rect(a, dark, 1.0, 0.025, 0, 0)); // truss
    [-0.36, -0.12, 0.12, 0.36].forEach((x, i) => g.add(rect(a, i % 2 ? hull : dark, 0.2, i % 2 ? 0.11 : 0.08, x, 0)));
    g.add(rect(a, hull, 0.03, 0.2, -0.5 + 0.015, 0)); // docking rings at both ends
    g.add(rect(a, hull, 0.03, 0.2, 0.5 - 0.015, 0));
    [-0.24, 0.24].forEach((x) => {
        g.add(rect(a, panel, 0.16, 0.14, x, 0.15));
        g.add(rect(a, panel, 0.16, 0.14, x, -0.15));
    });
    g.add(rect(a, light, 0.012, 0.32, -0.5, 0)); // end beacons mark the length
    g.add(rect(a, light, 0.012, 0.32, 0.5, 0));
    // measuring bracket under it
    g.add(rect(a, light, 1.0, 0.008, 0, -0.27));
    g.add(rect(a, light, 0.008, 0.06, -0.5 + 0.004, -0.27));
    g.add(rect(a, light, 0.008, 0.06, 0.5 - 0.004, -0.27));
    return g;
}

// The ship's own 100 m ruler (at rest in the ship frame), ticks every 10 m,
// with a small ship silhouette.
export function createShipRuler(a) {
    const g = new THREE.Group();
    const mat = a.basic(COLORS.ruler, { transparent: true, opacity: 0.9 });
    const ship = a.basic(COLORS.ship);
    g.add(rect(a, mat, 1.0, 0.01, 0, 0));
    for (let i = 0; i <= 10; i++) {
        const h = i % 5 === 0 ? 0.08 : 0.04;
        g.add(rect(a, mat, 0.008, h, -0.5 + i * 0.1, h / 2));
    }
    // hull and nose
    g.add(rect(a, ship, 0.86, 0.07, -0.05, 0.2));
    const nose = new THREE.Mesh(a.track(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0.38, 0.235, 0), new THREE.Vector3(0.38, 0.165, 0), new THREE.Vector3(0.5, 0.2, 0),
    ])), ship);
    g.add(nose);
    g.add(rect(a, a.basic(0x6fd3ff), 0.05, 0.045, -0.5, 0.2));
    return g;
}
