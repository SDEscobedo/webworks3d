// Six Days, day 1: the ocean (three.js). A camera-following grid with
// summed directional waves in the vertex shader, scrolling detail normals,
// Fresnel sky reflection, glints, shore foam from the terrain height
// texture, translucent shallows, the vent glow seen through the water, the
// sonar ring, the searchlight's pool of light, impact wave rings and cloud
// shadows. Shared uniforms (lamp, flash, fog) come from the view.
import * as THREE from 'three';
import { NOISE_GLSL, fogShader } from './gfx.js';

export const MAX_VENTS = 10, MAX_RINGS = 4, MAX_CLOUDS = 10;
export const HEIGHT_RANGE = [-22, 14]; // height texture encoding

// terrain heights around the water level as an 8-bit texture
export function heightTexture(a, world, size = 384, half = 330) {
    const data = new Uint8Array(size * size * 4);
    const [lo, hi] = HEIGHT_RANGE;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const x = (i + 0.5) / size * 2 * half - half, z = (j + 0.5) / size * 2 * half - half;
        const h = world.height(x, z);
        const v = Math.max(0, Math.min(255, Math.round((h - lo) / (hi - lo) * 255)));
        const k = (j * size + i) * 4;
        data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return { tex: a.trackTexture(t), half };
}

export const WATER_COMMON = /* glsl */ `
uniform sampler2D uHeight; uniform float uHalf;
float terrainH(vec2 xz) {
    vec2 uv = xz / (2.0 * uHalf) + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -20.0;
    return mix(${HEIGHT_RANGE[0].toFixed(1)}, ${HEIGHT_RANGE[1].toFixed(1)}, texture2D(uHeight, uv).r);
}
`;

// ext (optional, a level's additions): { uniforms, decl (GLSL declared in
// both shaders), wave (vertex: may scale A), body (fragment: may change body
// and N), post (fragment: may change col and alpha) }. Without it the
// shader is exactly day 1's.
export function createOcean(a, { heightTex, normalTex, shared, look, ext = {} }) {
    const vents = Array.from({ length: MAX_VENTS }, () => new THREE.Vector4(0, 0, 1, 0));
    const ventCol = Array.from({ length: MAX_VENTS }, () => new THREE.Color(0));
    const rings = Array.from({ length: MAX_RINGS }, () => new THREE.Vector4(0, 0, 0, 0));
    const clouds = Array.from({ length: MAX_CLOUDS }, () => new THREE.Vector3(0, 0, 0));
    const u = {
        uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() },
        uHeight: { value: heightTex.tex }, uHalf: { value: heightTex.half },
        uNormal: { value: normalTex },
        uDeep: { value: look.deep.clone() }, uShallow: { value: look.shallow.clone() },
        uSkyHor: { value: look.skyHor.clone() }, uSkyTop: { value: look.skyTop.clone() },
        uSunDir: { value: look.sunDir.clone() }, uSunCol: { value: look.sunCol.clone() }, uSunK: { value: look.sunK },
        uAmb: { value: look.amb }, uWaveAmp: { value: look.waveAmp }, uFoamCol: { value: look.foam.clone() },
        uVents: { value: vents }, uVentCol: { value: ventCol },
        uSonar: { value: new THREE.Vector4(0, 0, 0, 0) },
        uRings: { value: rings },
        uClouds: { value: clouds }, uShade: { value: 0 },
        uRain: { value: 0 }, uUnder: { value: look.under.clone() },
        uLamp: shared.uLamp, uLampDir: shared.uLampDir, uFlash: shared.uFlash, uFlashCol: shared.uFlashCol,
        ...(ext.uniforms || {}),
    };
    const mat = fogShader(a, {
        transparent: true, side: THREE.DoubleSide,
        uniforms: u,
        vertexShader: /* glsl */ `
            uniform float uTime, uWaveAmp;
            uniform vec4 uRings[${MAX_RINGS}];
            ${WATER_COMMON}
            varying vec3 vPos; varying vec3 vWaveN; varying float vCrest; varying float vH;
            ${ext.decl || ''}
            #include <fog_pars_vertex>
            // directional waves: (dir.x, dir.y, wavelength, speed)
            const vec4 W0 = vec4(0.8, 0.6, 38.0, 1.0);
            const vec4 W1 = vec4(-0.4, 0.92, 21.0, 0.9);
            const vec4 W2 = vec4(0.97, -0.25, 12.0, 1.2);
            const vec4 W3 = vec4(-0.7, -0.7, 7.0, 1.0);
            void wave(vec4 w, float amp, vec2 p, inout float h, inout vec2 d) {
                float k = 6.2832 / w.z;
                float ph = k * dot(normalize(w.xy), p) - uTime * w.w * sqrt(9.8 * k);
                h += amp * sin(ph);
                d += amp * k * cos(ph) * normalize(w.xy);
            }
            void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                float tH = terrainH(wp.xz);
                vH = tH;
                // calmer in the shallows, still near the shore
                float calm = 0.35 + 0.65 * smoothstep(-1.0, -9.0, tH);
                float A = uWaveAmp * calm;
                ${ext.wave || ''}
                float h = 0.0; vec2 d = vec2(0.0);
                wave(W0, A * 0.55, wp.xz, h, d);
                wave(W1, A * 0.35, wp.xz, h, d);
                wave(W2, A * 0.18, wp.xz, h, d);
                wave(W3, A * 0.09, wp.xz, h, d);
                // impact wave rings: a travelling swell
                for (int i = 0; i < ${MAX_RINGS}; i++) {
                    vec4 r = uRings[i];
                    if (r.w <= 0.0) continue;
                    vec2 q = wp.xz - r.xy; float dist = length(q);
                    float R = r.z * 30.0;
                    float x = dist - R;
                    float env = exp(-x * x / 30.0) * r.w * 2.2 * calm;
                    h += env * cos(x * 0.5);
                    d += (q / max(dist, 0.001)) * env * (-0.5 * sin(x * 0.5) - x / 15.0 * cos(x * 0.5));
                }
                wp.y += h;
                vCrest = h / max(uWaveAmp, 0.01);
                vWaveN = normalize(vec3(-d.x, 1.0, -d.y));
                vPos = wp.xyz;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform float uTime, uSunK, uAmb, uShade, uRain;
            uniform vec3 uCamPos, uDeep, uShallow, uSkyHor, uSkyTop, uSunDir, uSunCol, uFoamCol, uUnder;
            uniform sampler2D uNormal;
            uniform vec4 uVents[${MAX_VENTS}]; uniform vec3 uVentCol[${MAX_VENTS}];
            uniform vec4 uSonar; uniform vec3 uClouds[${MAX_CLOUDS}];
            uniform vec4 uLamp; uniform vec3 uLampDir; uniform vec4 uFlash; uniform vec3 uFlashCol;
            varying vec3 vPos; varying vec3 vWaveN; varying float vCrest; varying float vH;
            ${NOISE_GLSL}
            ${ext.decl || ''}
            #include <fog_pars_fragment>
            void main() {
                vec3 V = uCamPos - vPos; float camDist = length(V); V /= camDist;
                bool below = uCamPos.y < vPos.y;
                // detail normals: two scrolling layers, faded with distance
                vec2 uv1 = vPos.xz * 0.045 + vec2(uTime * 0.012, uTime * 0.007);
                vec2 uv2 = vPos.xz * 0.11 - vec2(uTime * 0.018, -uTime * 0.011);
                vec3 n1 = texture2D(uNormal, uv1).xzy * 2.0 - 1.0;
                vec3 n2 = texture2D(uNormal, uv2).xzy * 2.0 - 1.0;
                float detail = mix(0.9, 0.15, smoothstep(40.0, 260.0, camDist));
                vec3 N = normalize(vWaveN + vec3(n1.x + n2.x, 0.0, n1.z + n2.z) * detail * 0.45);
                // rain: fine pitting rings
                if (uRain > 0.0) {
                    float r = vn(vPos.xz * 2.3 + uTime * 3.0) * vn(vPos.xz * 3.1 - uTime * 2.0);
                    N = normalize(N + vec3(r - 0.25, 0.0, vn(vPos.zx * 2.7 + uTime * 2.5) - 0.5) * uRain * 0.6);
                }
                if (below) N = -N;
                // cloud shadow over this spot
                float shade = 0.0;
                for (int i = 0; i < ${MAX_CLOUDS}; i++) {
                    vec3 c = uClouds[i];
                    if (c.z <= 0.0) continue;
                    float k = length(vPos.xz - c.xy) / c.z + (fbm3(vPos.xz * 0.04 + float(i)) - 0.5) * 0.5;
                    shade = max(shade, 1.0 - smoothstep(0.7, 1.05, k));
                }
                shade *= uShade;
                float sunlit = 1.0 - shade * 0.85;
                float depth = max(0.0, -vH);
                // water body: shallow tint to deep dark
                vec3 body = mix(uShallow, uDeep, smoothstep(0.5, 12.0, depth)) * (uAmb + sunlit * max(uSunDir.y, 0.0) * length(uSunCol) * 0.25);
                // vents glowing up through the water
                vec3 glow = vec3(0.0);
                for (int i = 0; i < ${MAX_VENTS}; i++) {
                    vec4 v = uVents[i];
                    if (v.w <= 0.0) continue;
                    vec2 q = vPos.xz - v.xy;
                    float d2 = dot(q, q) / (v.z * v.z);
                    float wob = 0.8 + 0.2 * vn(vPos.xz * 0.6 + uTime * 0.3);
                    glow += uVentCol[i] * v.w * exp(-d2 * 1.4) * wob;
                }
                body += glow * 0.9;
                ${ext.body || ''}
                // reflection: sky gradient + sun glint + flashes
                vec3 R = reflect(-V, N);
                float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
                vec3 sky = mix(uSkyHor, uSkyTop, pow(max(R.y, 0.0), 0.45));
                float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 380.0) * 6.0 + pow(max(dot(R, normalize(uSunDir)), 0.0), 40.0) * 0.25;
                vec3 col = mix(body, sky, fres * (below ? 0.2 : 1.0)) + uSunCol * spec * uSunK * sunlit;
                // impact / lightning flash: broad sheen
                if (uFlash.w > 0.0) {
                    vec3 L = uFlash.xyz - vPos; float dl = length(L); L /= dl;
                    float fall = uFlash.w / (1.0 + dl * dl * 0.0004);
                    col += uFlashCol * fall * (0.12 * max(dot(N, L), 0.0) + pow(max(dot(R, L), 0.0), 60.0) * 2.0);
                }
                // searchlight pool
                if (uLamp.w > 0.0) {
                    vec3 toP = vPos - uLamp.xyz; float dl = length(toP);
                    float cone = smoothstep(0.93, 0.975, dot(toP / dl, uLampDir));
                    float li = uLamp.w * cone / (1.0 + dl * dl * 0.006);
                    col += vec3(1.0, 0.94, 0.82) * li * (0.35 + 0.8 * pow(max(dot(R, -toP / dl), 0.0), 20.0));
                    body += vec3(0.0);
                }
                // foam: along shores and on crests
                float shore = smoothstep(-2.6, -0.2, vH) * (1.0 - smoothstep(0.2, 1.0, vH));
                float fN = fbm3(vPos.xz * 0.35 + vec2(uTime * 0.15, 0.0));
                float foam = shore * smoothstep(0.45, 0.85, fN + 0.25 * sin(uTime * 1.4 + vH * 3.0)) * smoothstep(0.3, 0.6, fbm3(vPos.xz * 0.08));
                foam += smoothstep(0.55, 1.0, vCrest) * smoothstep(0.45, 0.7, fN) * 0.6;
                col = mix(col, uFoamCol * (uAmb * 0.9 + sunlit * 0.5) , clamp(foam, 0.0, 1.0) * 0.6);
                // sonar ring sweeping the surface
                if (uSonar.w > 0.0) {
                    float d = length(vPos.xz - uSonar.xy);
                    float x = d - uSonar.z;
                    col += vec3(0.25, 0.9, 1.0) * uSonar.w * (exp(-x * x * 0.6) * 1.4 + exp(-x * x * 0.02) * 0.12 * step(x, 0.0));
                }
                // translucent in the shallows, opaque in the deep
                float alpha = mix(0.42, 0.93, smoothstep(0.5, 11.0, depth));
                alpha = max(alpha, fres * 0.9 + clamp(foam, 0.0, 1.0));
                if (below) { col = mix(uUnder, col, 0.35); alpha = 0.92; }
                ${ext.post || ''}
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
                #include <fog_fragment>
            }`,
    });
    // a fine grid that follows the camera, a coarse ring beyond
    const geo = a.track(new THREE.PlaneGeometry(700, 700, 280, 280));
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    const farGeo = a.track(new THREE.RingGeometry(349, 2400, 64, 2));
    farGeo.rotateX(-Math.PI / 2);
    const far = new THREE.Mesh(farGeo, mat);
    far.frustumCulled = false;
    far.renderOrder = 2;
    const group = new THREE.Group();
    group.add(mesh, far);
    let ringI = 0;
    return {
        group, uniforms: u,
        setVent(i, x, z, r, k, color) { vents[i].set(x, z, r, k); if (color) ventCol[i].copy(color); },
        addRing(x, z, k) { rings[ringI].set(x, z, 0, k); ringI = (ringI + 1) % MAX_RINGS; },
        setCloud(i, x, z, r) { clouds[i].set(x, z, r); },
        update(dt, time, camPos) {
            u.uTime.value = time;
            u.uCamPos.value.copy(camPos);
            // snap the grid so the waves do not swim
            const s = 700 / 280;
            const gx = Math.round(camPos.x / s) * s, gz = Math.round(camPos.z / s) * s;
            mesh.position.set(gx, 0, gz);
            far.position.set(gx, 0, gz);
            for (const r of rings) if (r.w > 0) { r.z += dt; if (r.z > 4) r.w = 0; else r.w *= Math.exp(-dt * 0.5); }
        },
    };
}
