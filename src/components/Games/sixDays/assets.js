// Six Days: the globe, its clouds and atmosphere. All surfaces are
// procedural shaders (no texture downloads). Everything created here is
// tracked so the page can dispose it on teardown.
import * as THREE from 'three';
import { BLOB_RADII } from './timeline.js';

export function createAssets() {
    const geometries = [];
    const materials = [];
    const textures = [];
    const hooks = [];
    return {
        onDispose: (fn) => hooks.push(fn),
        track: (x) => (geometries.push(x), x),
        trackMaterial: (x) => (materials.push(x), x),
        trackTexture: (x) => (textures.push(x), x),
        dispose() {
            geometries.forEach((x) => x.dispose());
            materials.forEach((x) => x.dispose());
            textures.forEach((x) => x.dispose());
            hooks.forEach((fn) => fn());
            hooks.length = 0;
            geometries.length = 0;
            materials.length = 0;
            textures.length = 0;
        },
    };
}

const N_BLOBS = BLOB_RADII.length;

// Value noise and fbm on 3D positions (written for this project).
const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}
float fbm(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 4.1); a *= 0.5; }
    return s;
}
`;

const SURFACE_VERT = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
    vObj = normalize(position);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SURFACE_FRAG = /* glsl */ `
#define N_BLOBS ${N_BLOBS}
uniform vec4 uBlobs[N_BLOBS];
uniform float uSea, uMagma, uHaze, uGreen, uIceN, uIceS, uSeaN, uSeaS, uCue, uTime;
uniform vec3 uOcean, uBarren, uHazeCol, uSunDir;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
${NOISE_GLSL}
vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
    vec3 p = normalize(vObj);
    // continents: soft caps round each blob, edges warped by noise
    float warp = fbm(p * 2.6 + 3.0) - 0.5;
    float h = 0.0;
    for (int i = 0; i < N_BLOBS; i++) {
        vec4 b = uBlobs[i];
        float d = acos(clamp(dot(p, b.xyz), -1.0, 1.0)) + warp * 0.32;
        float c = smoothstep(b.w + 0.1, b.w - 0.12, d) * clamp(b.w * 8.0, 0.0, 1.0);
        h = max(h, c);
    }
    float detail = fbm(p * 7.0);
    float elev = h * 0.8 + (detail - 0.5) * 0.45;
    float thr = 0.22 + uSea * 0.36;
    float land = smoothstep(thr, thr + 0.015, elev);
    float alt = clamp((elev - thr) / 0.5, 0.0, 1.0);

    float lat = asin(clamp(p.y, -1.0, 1.0)) * 57.29578;
    float n2 = vnoise(p * 18.0);

    // ocean: deep colour, lighter on the shelves
    vec3 ocean = toLin(uOcean);
    vec3 shelf = toLin(min(uOcean * 1.45 + vec3(0.03, 0.06, 0.05), vec3(1.0)));
    vec3 water = mix(ocean, shelf, smoothstep(thr - 0.14, thr, elev) * 0.55);

    // land: bare rock, vegetation (thinner in the subtropical deserts), mountains
    vec3 bare = toLin(uBarren) * (0.8 + 0.4 * detail);
    float desert = exp(-pow((abs(lat) - 23.0) / 9.0, 2.0)) * (0.55 + 0.6 * n2) + smoothstep(55.0, 72.0, abs(lat)) * 0.6;
    float veg = uGreen * clamp(1.0 - desert, 0.0, 1.0) * (0.75 + 0.5 * fbm(p * 11.0));
    vec3 greenC = mix(toLin(vec3(0.10, 0.34, 0.10)), toLin(vec3(0.22, 0.44, 0.12)), n2);
    vec3 ground = mix(bare, greenC, clamp(veg, 0.0, 1.0));
    ground = mix(ground, toLin(vec3(0.42, 0.38, 0.34)), smoothstep(0.55, 0.9, alt) * 0.6);
    vec3 col = mix(water, ground, land);

    // ice: land ice and sea ice poleward of their edge latitudes
    float jag = (fbm(p * 9.0) - 0.5) * 9.0;
    float latN = lat + jag, latS = -lat + jag;
    float iceL = max(smoothstep(uIceN - 1.5, uIceN + 1.5, latN), smoothstep(uIceS - 1.5, uIceS + 1.5, latS));
    float iceS = max(smoothstep(uSeaN - 1.5, uSeaN + 1.5, latN), smoothstep(uSeaS - 1.5, uSeaS + 1.5, latS));
    float ice = mix(iceS * 0.92, iceL, land);
    col = mix(col, toLin(vec3(0.9, 0.94, 0.98)) * (0.92 + 0.08 * n2), ice);

    // lighting: sun, soft terminator, ocean glint
    vec3 N = normalize(vNormalW);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vPosW);
    float nl = dot(N, L);
    float day = smoothstep(-0.08, 0.25, nl);
    float diff = max(nl, 0.0) * 0.9 + 0.1 * day;
    vec3 lit = col * (diff + 0.012);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 140.0) * (1.0 - land) * (1.0 - ice) * day;
    lit += vec3(1.0, 0.95, 0.85) * spec * 0.3 * (1.0 - uHaze);

    // molten surface glowing through a dark crust
    float crack = smoothstep(0.52, 0.72, fbm(p * 6.0 + vec3(0.0, uTime * 0.03, 0.0)));
    vec3 magma = toLin(vec3(0.08, 0.05, 0.04)) * (diff + 0.05) + toLin(vec3(1.0, 0.38, 0.08)) * crack * 1.4;
    lit = mix(lit, magma, uMagma);

    // haze: a coloured veil, thicker toward the limb, lit by the sun
    float fres = 1.0 - max(dot(N, V), 0.0);
    float hz = uHaze * (0.45 + 0.5 * fres);
    vec3 hazeLit = toLin(uHazeCol) * (smoothstep(-0.3, 0.6, nl) * 0.9 + 0.03);
    lit = mix(lit, hazeLit, hz);

    // extinction cue: a brief darkening with a red cast
    lit = mix(lit, lit * vec3(1.1, 0.45, 0.4), uCue * 0.6);

    gl_FragColor = vec4(pow(lit, vec3(1.0 / 2.2)), 1.0);
}
`;

const CLOUD_FRAG = /* glsl */ `
uniform float uClouds, uHaze, uTime;
uniform vec3 uSunDir;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
${NOISE_GLSL}
void main() {
    vec3 p = normalize(vObj);
    float lat = abs(p.y);
    // bands: more cloud in the storm tracks and the tropics
    float band = 0.75 + 0.25 * cos(lat * 9.0);
    vec3 q = p * 3.2 + vec3(uTime * 0.01, 0.0, -uTime * 0.006);
    float n = fbm(q + fbm(p * 5.0 + uTime * 0.004) * 0.8);
    float a = smoothstep(1.0 - uClouds * 0.85, 1.12 - uClouds * 0.7, n * band + 0.2);
    a *= (1.0 - uHaze * 0.85);
    vec3 N = normalize(vNormalW);
    float nl = dot(N, normalize(uSunDir));
    float lit = smoothstep(-0.15, 0.4, nl) * 0.95 + 0.02;
    gl_FragColor = vec4(vec3(lit), a * 0.85);
}
`;

const ATMO_VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// Back faces of a larger shell: a rim glow round the planet, brighter on the
// sunlit side.
const ATMO_FRAG = /* glsl */ `
uniform vec3 uAtmo, uSunDir;
uniform float uK, uCue;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    // back faces: dot(N, V) runs from about -0.48 at the planet's limb to 0
    // at the shell's edge
    float rim = pow(clamp(-dot(N, V) / 0.48, 0.0, 1.0), 2.2);
    float sun = smoothstep(-0.5, 0.6, dot(N, normalize(uSunDir)));
    vec3 c = mix(uAtmo, vec3(1.0, 0.25, 0.15), uCue * 0.7);
    gl_FragColor = vec4(c * rim * uK * (0.15 + 0.85 * sun), 1.0);
}
`;

export function createGlobe(a) {
    const blobs = Array.from({ length: N_BLOBS }, () => new THREE.Vector4());
    const sunDir = new THREE.Vector3(0.82, 0.3, 0.5).normalize();
    const surfaceMat = a.trackMaterial(new THREE.ShaderMaterial({
        vertexShader: SURFACE_VERT,
        fragmentShader: SURFACE_FRAG,
        uniforms: {
            uBlobs: { value: blobs },
            uSea: { value: 0.5 }, uMagma: { value: 0 }, uHaze: { value: 0 }, uGreen: { value: 0 },
            uIceN: { value: 90 }, uIceS: { value: 90 }, uSeaN: { value: 90 }, uSeaS: { value: 90 },
            uCue: { value: 0 }, uTime: { value: 0 },
            uOcean: { value: new THREE.Vector3() }, uBarren: { value: new THREE.Vector3() },
            uHazeCol: { value: new THREE.Vector3() }, uSunDir: { value: sunDir },
        },
    }));
    const cloudMat = a.trackMaterial(new THREE.ShaderMaterial({
        vertexShader: SURFACE_VERT,
        fragmentShader: CLOUD_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: { uClouds: { value: 0.5 }, uHaze: { value: 0 }, uTime: { value: 0 }, uSunDir: { value: sunDir } },
    }));
    const atmoMat = a.trackMaterial(new THREE.ShaderMaterial({
        vertexShader: ATMO_VERT,
        fragmentShader: ATMO_FRAG,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uAtmo: { value: new THREE.Vector3() }, uK: { value: 1 }, uCue: { value: 0 }, uSunDir: { value: sunDir } },
    }));

    const sphere = a.track(new THREE.SphereGeometry(1, 128, 96));
    const cloudGeo = a.track(new THREE.SphereGeometry(1.012, 96, 72));
    const atmoGeo = a.track(new THREE.SphereGeometry(1.14, 96, 72));

    const tilt = new THREE.Group(); // axial tilt
    tilt.rotation.z = THREE.MathUtils.degToRad(23.4);
    const spin = new THREE.Group(); // daily turn (stylized)
    tilt.add(spin);
    const surface = new THREE.Mesh(sphere, surfaceMat);
    const clouds = new THREE.Mesh(cloudGeo, cloudMat);
    spin.add(surface);
    spin.add(clouds);
    const atmo = new THREE.Mesh(atmoGeo, atmoMat);
    tilt.add(atmo);

    const su = surfaceMat.uniforms, cu = cloudMat.uniforms, au = atmoMat.uniforms;
    return {
        group: tilt,
        spin,
        clouds,
        sunDir,
        // push a timeline state (from stateAt) and the extinction cue
        apply(s, cue) {
            s.blobs.forEach((b, i) => blobs[i].set(b[0], b[1], b[2], b[3]));
            su.uSea.value = s.sea;
            su.uMagma.value = s.magma;
            su.uHaze.value = s.haze;
            su.uGreen.value = s.green;
            su.uIceN.value = s.iceN; su.uIceS.value = s.iceS;
            su.uSeaN.value = s.seaN; su.uSeaS.value = s.seaS;
            su.uOcean.value.fromArray(s.ocean);
            su.uBarren.value.fromArray(s.barren);
            su.uHazeCol.value.fromArray(s.hazeCol);
            su.uCue.value = cue;
            cu.uClouds.value = s.clouds;
            cu.uHaze.value = s.haze;
            au.uAtmo.value.fromArray(s.atmo);
            au.uK.value = s.atmoK;
            au.uCue.value = cue;
        },
        setTime(t) { su.uTime.value = t; cu.uTime.value = t; },
    };
}
