// Day 2 view: "The expanse". One world from the ochre haze to the first
// blue sky and into the ice.
//   The flats: day 1's hazy Archean sky over a warmer, stormier sea. Wide
//   tidal flats on three islands, with stromatolites, mats, oxygen pearls
//   and the rusty iron front (stromatolites.js). Thunderstorm cells drift
//   with the wind: a tower of cloud that grows, an anvil, a dark base, rain
//   shafts, downbursts, lightning from the cloud base. Later, blooms of
//   oxygen makers colour the open water.
//   The oxidation (sim.blue 0 -> 1), lived in place: the organic haze thins
//   and the sky turns blue; above the storm tops the sky is a deeper blue,
//   and a last ochre band of the old haze lies on one horizon.
//   The freeze: a colder, paler light. Sea ice closes in toward the hotspot
//   (grease ice, a band of pancake ice at the edge, then sheet ice with
//   pressure ridges and leads), the snow line comes down the islands, a
//   glacier pushes down a valley to the sea, snow squalls cross the map and
//   steam rises thick from the warm vents. The hotspot keeps its water open.
import * as THREE from 'three';
import { lin, NOISE_GLSL, fogShader } from './gfx.js';
import { createFlightView } from './flightView.js';
import { MAX_CLOUDS, MAX_VENTS } from './ocean.js';
import { hazeLook, mixLook } from './view1.js';
import { LIGHTING, sharedU, matMesh } from './life.js';
import { createFlatsLife } from './stromatolites.js';
import { flatWeight } from './world.js';
import { STORM, shadowAt, cellStrength } from './storms.js';
import { ICE_N } from '../day2.js';
import { DAY2B } from '../day2b.js';

const raw = (hex) => new THREE.Color(hex);
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const EDGE_MAX = 420; // metres, the ice edge texture's range

// ---------- the three looks ----------
function flatsLook(sim) {
    const l = hazeLook(sim);
    return { ...l, cover: 0.55, ash: 0.6, lava: 0.35, beacon: 0.5 };
}
// the first blue sky: oxygen in the air, the organic haze gone
function blueLook(sim, base) {
    const sunDir = base.sunDir.clone();
    return {
        sunDir, sunCol: lin(0xfff6e8), sunK: 1.0, sunDisk: 1, diskCol: raw(0xffffff), halo: 0.25, band: 0.15,
        skyTop: raw(0x3f78c8), skyHor: raw(0xa9c8e6), skyLow: raw(0x8aa8c0),
        cloud: raw(0x8e98a6), cloudLit: raw(0xf4f6fa), cover: 0.4,
        fogColor: raw(0xa8bfd4), fogDensity: 0.0034, underFog: lin(0x0f3a44),
        deep: raw(0x1d4a6a), shallow: raw(0x3f8f98), foam: lin(0xeef4f6), amb: 0.32, waveAmp: 1.2, under: lin(0x174a52),
        waterFog: lin(0x15404a), lifeAmb: 0.55, lifeSun: 0.85, ventGlow: 0,
        hemiSky: lin(0xb8d4f0), hemiGround: lin(0x3a3a30), hemiK: 0.9, keyCol: lin(0xfff4e4), keyK: 2.1,
        shadow: 0.4, ash: 0.6, lava: 0.35, exposure: 0.95, beacon: 0.5, highFog: 0.4, vfGain: 0.15,
        env: { top: lin(0x5a8ad0), horizon: lin(0xb8d0e8), bottom: lin(0x34302a), spots: [
            { dir: [sunDir.x, sunDir.y, sunDir.z], color: lin(0xfffaf0), size: 0.07, power: 10 },
            { dir: [-0.6, 0.5, 0.4], color: lin(0x8890c0), size: 0.35, power: 0 }] },
    };
}
// the freeze: a pale, cold light
function freezeLook(sim, base) {
    const sunDir = base.sunDir.clone();
    return {
        ...blueLook(sim, base),
        sunCol: lin(0xf4f4f0), sunK: 0.7, halo: 0.4, band: 0.3,
        skyTop: raw(0x6f8fb8), skyHor: raw(0xc8d4de), skyLow: raw(0xa8b4be),
        cloud: raw(0x9aa4b0), cloudLit: raw(0xe8eef4), cover: 0.62,
        fogColor: raw(0xc6d0d8), fogDensity: 0.0052, underFog: lin(0x0b2a32),
        deep: raw(0x14324a), shallow: raw(0x2f6a7a), foam: lin(0xf2f6f8), under: lin(0x123a44),
        waterFog: lin(0x123440), lifeAmb: 0.6, lifeSun: 0.6,
        hemiSky: lin(0xd0dcea), hemiGround: lin(0x8a9098), hemiK: 1.0, keyCol: lin(0xf0f4ff), keyK: 1.4,
        env: { top: lin(0x8aa0c0), horizon: lin(0xd0dae2), bottom: lin(0x90989e), spots: [
            { dir: [sunDir.x, sunDir.y, sunDir.z], color: lin(0xf8faff), size: 0.09, power: 6 },
            { dir: [-0.6, 0.5, 0.4], color: lin(0x8890c0), size: 0.35, power: 0 }] },
    };
}

// terrain colours on the tidal flats (built once): pale carbonate mud near
// the waterline, mat-covered green-brown sediment below it
const C = { mud: lin(0x8a7d5e), mat: lin(0x4f5a2e), mat2: lin(0x3c4a2a) };
function flatsTint(world) {
    const flatIsl = world.islands.filter((i) => i.flatA != null);
    return (tmp, x, h, z) => {
        if (h > 1.2 || h < -4) return;
        let w = 0;
        for (const isl of flatIsl) w = Math.max(w, flatWeight(isl, x, z));
        if (w <= 0) return;
        const n = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.sin(z * 0.21) * 2) * Math.cos(z * 0.29 - x * 0.05);
        const k = w * (h > -0.4 ? 0.75 : 0.85);
        tmp.lerp(h > -0.4 ? C.mud : (n > 0.5 ? C.mat : C.mat2), k);
    };
}

// ---------- ocean additions: blooms, the iron front, the sea ice ----------
function oceanExt(sim) {
    const data = new Uint8Array(ICE_N * 4);
    const edgeTex = new THREE.DataTexture(data, ICE_N, 1, THREE.RGBAFormat);
    edgeTex.wrapS = THREE.RepeatWrapping; edgeTex.wrapT = THREE.ClampToEdgeWrapping;
    edgeTex.magFilter = THREE.LinearFilter; edgeTex.minFilter = THREE.LinearFilter; edgeTex.generateMipmaps = false;
    edgeTex.needsUpdate = true;
    const hot = sim.hotspot;
    const uniforms = {
        uIceOn: { value: 0 }, uHot: { value: new THREE.Vector3(hot.x, hot.z, hot.r * 0.95) }, uEdgeTex: { value: edgeTex },
        uBloom: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0)) },
        uBloomC1: { value: [0, 1, 2].map(() => new THREE.Color()) }, uBloomC2: { value: [0, 1, 2].map(() => new THREE.Color()) },
        uBloomSpin: { value: 1 }, uWindDir: { value: new THREE.Vector2(Math.cos(sim.windA), Math.sin(sim.windA)) },
        uIron: { value: new THREE.Vector4(0, 0, 1, 0) },
    };
    const decl = /* glsl */ `
        uniform float uIceOn, uBloomSpin; uniform vec3 uHot; uniform sampler2D uEdgeTex;
        uniform vec4 uBloom[3]; uniform vec3 uBloomC1[3]; uniform vec3 uBloomC2[3];
        uniform vec2 uWindDir; uniform vec4 uIron;
        // how far (x, z) is inside the ice (negative: open water)
        float iceDist(vec2 p) {
            vec2 q = p - uHot.xy;
            float u = atan(q.y, q.x) / 6.2831853 + ${(0.5 / ICE_N).toFixed(6)};
            float e = texture2D(uEdgeTex, vec2(fract(u), 0.5)).r * ${EDGE_MAX.toFixed(1)};
            return (length(q) - uHot.z) - e;
        }
        vec2 iceH2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        // round floes: distance to the nearest floe centre (in cell units)
        float iceCell(vec2 x) {
            vec2 n = floor(x), f = fract(x); float md = 8.0;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                vec2 g = vec2(float(i), float(j));
                vec2 r = g + 0.2 + iceH2(n + g) * 0.6 - f;
                md = min(md, length(r));
            }
            return md;
        }
    `;
    const wave = /* glsl */ `
        if (uIceOn > 0.0) {
            float idd = iceDist(wp.xz);
            // grease ice calms the sea before the edge; the ice is still
            A *= 1.0 - 0.95 * smoothstep(-14.0, 1.0, idd);
            wp.y += 0.3 * smoothstep(0.0, 4.0, idd);
        }
    `;
    const body = /* glsl */ `
        // the iron front: rust settling out in the water column
        if (uIron.w > 0.0) {
            float d = length(vPos.xz - uIron.xy) / uIron.z + (fbm3(vPos.xz * 0.07 + uTime * 0.01) - 0.5) * 0.7;
            float k = (1.0 - smoothstep(0.35, 1.3, d)) * uIron.w * smoothstep(1.0, 6.0, depth);
            body = mix(body, vec3(0.42, 0.18, 0.06) * (uAmb + 0.45 * sunlit), k * 0.55);
        }
        // blooms of oxygen makers in the open water
        for (int i = 0; i < 3; i++) {
            vec4 b = uBloom[i];
            if (b.w <= 0.0) continue;
            vec2 q = vPos.xz - b.xy;
            float r = length(q);
            float env = 1.0 - smoothstep(0.55, 1.0, r / b.z + (fbm3(q * 0.03 + float(i) * 5.0) - 0.5) * 0.45);
            if (env <= 0.0) continue;
            float pat, mixc;
            if (i == 0) {
                // streaks drawn out along the wind (windrows)
                vec2 rq = vec2(dot(q, uWindDir), dot(q, vec2(-uWindDir.y, uWindDir.x)));
                pat = smoothstep(0.42, 0.72, fbm(vec2(rq.x * 0.018, rq.y * 0.16) + vec2(uTime * 0.004, 0.0)));
                mixc = vn(rq * 0.05);
            } else if (i == 1) {
                // an eddy: spiral arms wound by the current
                float ang = atan(q.y, q.x);
                float arm = 0.5 + 0.5 * sin(ang * 2.0 - log(r + 2.0) * 5.5 * uBloomSpin + uTime * 0.05);
                pat = smoothstep(0.35, 0.8, arm * 0.7 + fbm(q * 0.06) * 0.5);
                mixc = fbm3(q * 0.04);
            } else {
                // over the iron front: green patches with rusty streaks
                pat = smoothstep(0.4, 0.7, fbm(q * 0.045 + uTime * 0.002));
                mixc = smoothstep(0.35, 0.65, fbm3(q * 0.02 + 3.0));
            }
            vec3 bc = mix(uBloomC2[i], uBloomC1[i], mixc);
            body = mix(body, bc * (0.3 + 0.55 * sunlit), env * pat * 0.8 * b.w);
        }
    `;
    const post = /* glsl */ `
        if (uIceOn > 0.0 && !below) {
            float idd = iceDist(vPos.xz) + (fbm3(vPos.xz * 0.11) - 0.5) * 4.0;
            float light = uAmb * 1.4 + sunlit * max(normalize(uSunDir).y, 0.0) * length(uSunCol) * 0.42;
            // grease ice: a matte grey skin on the water before the edge
            float grease = smoothstep(-16.0, 0.0, idd) * step(idd, 0.0);
            col = mix(col, vec3(0.46, 0.52, 0.56) * light, grease * 0.5);
            alpha = max(alpha, grease * 0.9);
            if (idd > 0.0) {
                vec2 p = vPos.xz;
                vec3 ice;
                if (idd < 10.0) {
                    // pancake ice: round floes with raised, bright rims; slush between
                    float f = iceCell(p * 0.55);
                    float rr = 0.38 + 0.08 * (1.0 - idd / 10.0);
                    float floe = 1.0 - smoothstep(rr - 0.03, rr + 0.02, f);
                    float rim = smoothstep(rr - 0.12, rr - 0.04, f) * floe;
                    vec3 slush = vec3(0.34, 0.42, 0.48);
                    vec3 pan = mix(vec3(0.70, 0.78, 0.84), vec3(0.93, 0.95, 0.97), rim) * (0.92 + 0.12 * vn(p * 3.0));
                    float fill = smoothstep(0.0, 10.0, idd);
                    ice = mix(slush, pan, max(floe, fill * 0.35));
                } else {
                    // sheet ice: snow-dusted, with pressure ridges and dark leads
                    float n = fbm(p * 0.05);
                    ice = mix(vec3(0.60, 0.70, 0.79), vec3(0.90, 0.93, 0.96), smoothstep(0.3, 0.7, n));
                    vec2 wq = vec2(dot(p, uWindDir), dot(p, vec2(-uWindDir.y, uWindDir.x)));
                    float drift = smoothstep(0.5, 0.75, fbm3(vec2(wq.x * 0.02, wq.y * 0.12)));
                    ice = mix(ice, vec3(0.95, 0.96, 0.98), drift * 0.6);
                    float ridge = pow(1.0 - abs(fbm3(p * 0.022 + 7.0) * 2.0 - 1.0), 14.0);
                    float side = vn(p * 0.9) * 0.5 + 0.5;
                    ice = mix(ice, mix(vec3(0.55, 0.65, 0.76), vec3(1.0), side), ridge * 0.8);
                    float lead = 1.0 - smoothstep(0.004, 0.018, abs(fbm3(p * 0.008 + 3.0) - 0.5));
                    ice = mix(ice, vec3(0.16, 0.24, 0.3), lead * smoothstep(20.0, 40.0, idd) * 0.85);
                    // the edge band is thinner, greyer, newer ice
                    ice = mix(vec3(0.5, 0.58, 0.64), ice, smoothstep(10.0, 22.0, idd));
                }
                vec3 skyR = mix(uSkyHor, uSkyTop, 0.35);
                vec3 icec = ice * light + skyR * 0.06;
                float glint = pow(max(dot(reflect(-V, vec3(0.0, 1.0, 0.0)), normalize(uSunDir)), 0.0), 30.0) * 0.25 * sunlit;
                col = icec + uSunCol * glint * uSunK;
                alpha = 1.0;
            }
        }
    `;
    return {
        ext: { uniforms, decl, wave, body, post },
        uniforms,
        setEdges(samples) {
            for (let i = 0; i < ICE_N; i++) {
                const v = Math.max(0, Math.min(255, Math.round(samples[i] / EDGE_MAX * 255)));
                data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
            }
            edgeTex.needsUpdate = true;
        },
    };
}

// ---------- terrain additions: the snow line, the frost ----------
function terrainExt(sim) {
    const hot = sim.hotspot;
    const uniforms = { uSnowY: { value: 80 }, uSnowK: { value: 0 }, uFrost: { value: 0 }, uHotT: { value: new THREE.Vector3(hot.x, hot.z, hot.r) } };
    return {
        uniforms,
        ext: {
            uniforms,
            decl: `uniform float uSnowY, uSnowK, uFrost; uniform vec3 uHotT;\n${NOISE_GLSL}`,
            color: /* glsl */ `
                if (uSnowK > 0.0) {
                    float nz = fbm3(vWPos.xz * 0.08);
                    float line = uSnowY + (nz - 0.5) * 7.0;
                    float snow = smoothstep(line - 0.8, line + 0.8, vWPos.y) * smoothstep(0.4, 0.75, vWN.y + (nz - 0.5) * 0.4);
                    // a dusting on the low land in the cold
                    snow = max(snow, uFrost * smoothstep(0.5, 1.4, vWPos.y) * smoothstep(0.75, 0.92, vWN.y) * (0.35 + 0.4 * nz));
                    // the hotspot stays bare round its warm crater
                    float dh = length(vWPos.xz - uHotT.xy) / uHotT.z;
                    snow *= 1.0 - 0.85 * (1.0 - smoothstep(0.25, 0.55, dh));
                    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.95), snow * uSnowK);
                }`,
        },
    };
}

// ---------- the storm cells (pooled) ----------
function createStormViews(a, group, puff, shared, sim) {
    const slots = [];
    const sun = new THREE.Vector2(sim.sun.dx, sim.sun.dz).normalize();
    const shaftGeo = a.track(new THREE.CylinderGeometry(1, 1.25, 1, 28, 1, true).translate(0, 0.5, 0));
    const shaftMat0 = fogShader(a, {
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uK: { value: 0 }, uT: shared.uTime, uCol: { value: new THREE.Color() }, uFast: { value: 1 } },
        vertexShader: /* glsl */ `
            varying vec2 vUv; varying vec3 vW; varying vec3 vN;
            #include <fog_pars_vertex>
            void main() {
                vUv = uv;
                vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
                vN = normalize(mat3(modelMatrix) * normal);
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform float uK, uT, uFast; uniform vec3 uCol;
            varying vec2 vUv; varying vec3 vW; varying vec3 vN;
            ${NOISE_GLSL}
            #include <fog_pars_fragment>
            void main() {
                float streak = smoothstep(0.35, 0.95, vn(vec2(vUv.x * 70.0, vW.y * 0.06 + uT * 1.6 * uFast)));
                float curtain = fbm3(vec2(vUv.x * 9.0, vW.y * 0.015 - uT * 0.04));
                float ends = smoothstep(1.0, 0.82, vUv.y) * smoothstep(0.0, 0.06, vUv.y);
                float rim = pow(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 0.6);
                float a = uK * (0.12 + 0.4 * curtain + 0.14 * streak) * ends * rim;
                gl_FragColor = vec4(uCol * (0.85 + 0.25 * streak), a);
                #include <fog_fragment>
            }`,
    });
    for (let i = 0; i < STORM.max; i++) {
        const g = new THREE.Group();
        const mats = {
            sun: new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: true, opacity: 0 }),
            shade: new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: true, opacity: 0 }),
            mid: new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: true, opacity: 0 }),
            dark: new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: true, opacity: 0 }),
        };
        Object.values(mats).forEach((m) => a.trackMaterial(m));
        const sprites = [];
        for (let k = 0; k < 44; k++) { const sp = new THREE.Sprite(mats.mid); g.add(sp); sprites.push(sp); }
        const shaftMat = shaftMat0.clone();
        shaftMat.uniforms = { ...shaftMat0.uniforms, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uFast: { value: 1 } };
        a.trackMaterial(shaftMat);
        const shaft = new THREE.Mesh(shaftGeo, shaftMat);
        shaft.renderOrder = 5; shaft.frustumCulled = false;
        const burstMat = shaftMat0.clone();
        burstMat.uniforms = { ...shaftMat0.uniforms, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uFast: { value: 2.6 } };
        a.trackMaterial(burstMat);
        const burst = new THREE.Mesh(shaftGeo, burstMat);
        burst.renderOrder = 5; burst.frustumCulled = false;
        group.add(g, shaft, burst);
        slots.push({ g, mats, sprites, shaft, burst, id: -1, layout: [] });
    }
    // where each puff sits, from the cell's seed: a dark base, a tower that
    // narrows upward, an anvil spread downwind
    function layout(slot, q) {
        let s = (q.seed >>> 0) || 1;
        const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
        const wx = Math.cos(sim.windA), wz = Math.sin(sim.windA);
        slot.layout = slot.sprites.map((sp, k) => {
            let L;
            if (k < 12) {
                const an = rnd() * 6.283, rr = Math.sqrt(rnd()) * 0.85;
                L = { part: 'base', x: Math.cos(an) * rr, z: Math.sin(an) * rr, f: rnd() * 0.04, size: 0.55 + rnd() * 0.3, flat: 0.55 };
            } else if (k < 34) {
                const f = (k - 12) / 21, an = rnd() * 6.283, rr = (0.55 - 0.25 * f) * Math.sqrt(rnd());
                L = { part: 'tower', x: Math.cos(an) * rr, z: Math.sin(an) * rr, f: 0.06 + f * 0.9, size: (0.55 - 0.18 * f) * (0.8 + 0.4 * rnd()), flat: 0.85 };
            } else {
                const an = rnd() * 6.283, rr = 0.35 + rnd() * 0.75, push = rnd() * 0.9;
                L = { part: 'anvil', x: Math.cos(an) * rr + wx * push, z: Math.sin(an) * rr + wz * push, f: 0.96 + rnd() * 0.06, size: 0.6 + rnd() * 0.3, flat: 0.32 };
            }
            const sunny = L.x * sun.x + L.z * sun.y > 0;
            sp.material = L.part === 'base' ? slot.mats.dark : (L.part === 'tower' && L.f < 0.35 ? slot.mats.mid : (sunny ? slot.mats.sun : slot.mats.shade));
            return L;
        });
        slot.id = q.id;
    }
    const colH = { sun: lin(0xeedcbc), shade: lin(0xbca888), mid: lin(0x9a8a74), dark: lin(0x4a4038), rain: lin(0x6e6458) };
    const colB = { sun: lin(0xfafafa), shade: lin(0xc4cad2), mid: lin(0x9aa0aa), dark: lin(0x464c56), rain: lin(0x6c7684) };
    const tc = new THREE.Color();
    return {
        update(kBlue, camY) {
            const cells = sim.storms.cells;
            slots.forEach((slot, i) => {
                const q = cells[i];
                const on = !!q;
                slot.g.visible = on; slot.shaft.visible = on; slot.burst.visible = false;
                if (!on) return;
                if (slot.id !== q.id) layout(slot, q);
                const strength = cellStrength(q);
                const grow = Math.min(1, q.t / STORM.build);
                const decay = q.t > q.matureEnd ? 1 - Math.min(1, (q.t - q.matureEnd) / STORM.decay) : 1;
                const fade = Math.min(1, q.t / 4) * (0.35 + 0.65 * decay);
                const H = (q.top - STORM.base) * (0.25 + 0.75 * smooth(grow));
                const anvil = q.t > STORM.build * 0.8 ? smooth((q.t - STORM.build * 0.8) / 8) : 0;
                for (const k of ['sun', 'shade', 'mid', 'dark']) {
                    tc.copy(colH[k]).lerp(colB[k], kBlue);
                    slot.mats[k].color.copy(tc);
                }
                slot.mats.sun.opacity = slot.mats.shade.opacity = 0.95 * fade;
                slot.mats.mid.opacity = 0.92 * fade;
                // the base darkens as the cell matures
                slot.mats.dark.opacity = 0.9 * fade * (0.5 + 0.5 * strength);
                slot.mats.dark.color.multiplyScalar(1 - 0.25 * strength);
                slot.g.position.set(q.x, STORM.base, q.z);
                slot.sprites.forEach((sp, k) => {
                    const L = slot.layout[k];
                    let x = L.x * q.r, z = L.z * q.r, y = L.f * H, size = L.size * q.r;
                    if (L.part === 'anvil') {
                        // the anvil spreads out under the tropopause once the cell matures
                        const spread = 0.3 + 0.7 * anvil;
                        x *= spread; z *= spread; size *= 0.5 + 0.5 * anvil;
                        sp.visible = anvil > 0.02;
                    } else sp.visible = true;
                    sp.position.set(x, y, z);
                    sp.scale.set(size * 1.2, size * L.flat * 1.2, 1);
                });
                // the rain shaft under the base, while it rains
                const rain = q.t > STORM.build * 0.7 ? strength : 0;
                slot.shaft.position.set(q.x, 0, q.z);
                slot.shaft.scale.set(q.r * 0.62, STORM.base + 2, q.r * 0.62);
                slot.shaft.material.uniforms.uK.value = rain * (camY > STORM.base + 10 ? 0.7 : 1);
                slot.shaft.material.uniforms.uCol.value.copy(colH.rain).lerp(colB.rain, kBlue);
                slot.shaft.visible = rain > 0.01;
                // a downburst: a dense column of falling air and rain
                if (q.burst) {
                    const b = q.burst;
                    slot.burst.visible = true;
                    slot.burst.position.set(b.x, 0, b.z);
                    slot.burst.scale.set(STORM.burstR, STORM.base, STORM.burstR);
                    slot.burst.material.uniforms.uK.value = b.on ? 1.6 * Math.min(1, (STORM.burstWarn + STORM.burstTime - b.t) / 1.2) : 0.6 * Math.min(1, b.t / STORM.burstWarn);
                    slot.burst.material.uniforms.uCol.value.copy(colH.rain).lerp(colB.rain, kBlue).multiplyScalar(0.75);
                }
            });
        },
    };
}

// ---------- the glacier: a tongue of ice down a valley to the sea ----------
function createGlacier(a, sim, shared) {
    const site = sim.freezeSites.find((s) => s.id === 'glacier');
    if (!site) return null;
    const isl = site.island || sim.glacierIsland;
    const world = sim.world;
    const base = (x, z) => world.height(x, z);
    const dir = site.dir ?? Math.atan2(site.z - isl.z, site.x - isl.x);
    const dx = Math.cos(dir), dz = Math.sin(dir), px = -dz, pz = dx;
    // from high in the valley to a little past the shore
    const x0 = isl.x + dx * isl.r * 0.22, z0 = isl.z + dz * isl.r * 0.22;
    const x1 = site.x + dx * 6, z1 = site.z + dz * 6;
    const L = Math.hypot(x1 - x0, z1 - z0);
    const NU = 64, NV = 12;
    const geo = new THREE.PlaneGeometry(1, 1, NV, NU);
    const p = geo.attributes.position;
    const tA = new Float32Array(p.count), vA = new Float32Array(p.count);
    // ground under each vertex at full length, sampled once (before any ice)
    const ground = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
        const v = p.getX(i) + 0.5, t = 0.5 - p.getY(i);
        tA[i] = t; vA[i] = v;
    }
    geo.setAttribute('t', new THREE.BufferAttribute(tA, 1));
    geo.setAttribute('v', new THREE.BufferAttribute(vA, 1));
    a.track(geo);
    let grownAt = -1;
    function build(grow) {
        // the tongue reaches a fraction of its length; its width narrows to the snout
        const len = L * (0.35 + 0.65 * grow);
        for (let i = 0; i < p.count; i++) {
            const t = tA[i], v = vA[i];
            const s = t * len;
            const w = 18 - 6 * t;
            const across = (v - 0.5) * w;
            const x = x0 + dx * s + px * across, z = z0 + dz * s + pz * across;
            const g = Math.max(base(x, z), -2);
            ground[i] = g;
            const edge = Math.pow(1 - Math.pow(Math.abs(v - 0.5) * 2, 3), 0.5);
            let th = (2.2 + 3.2 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * edge;
            // the snout: a cliff of ice where it meets the sea
            if (t > 0.94) th *= 0.4 + 0.6 * (1 - (t - 0.94) / 0.06);
            const y = t >= 0.999 ? Math.min(g, -1.5) : g + th;
            p.setXYZ(i, x, y, z);
        }
        p.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
    }
    const u = { ...sharedU(shared), uFrost: { value: 1 } };
    const mat = fogShader(a, {
        uniforms: u,
        vertexShader: /* glsl */ `
            attribute float t; attribute float v;
            varying vec3 vW; varying vec3 vN; varying float vT; varying float vV;
            #include <fog_pars_vertex>
            void main() {
                #ifdef USE_INSTANCING
                vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
                vT = 0.1; vV = 0.5;
                #else
                vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal);
                vT = t; vV = v;
                #endif
                vW = wp.xyz;
                vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vW; varying vec3 vN; varying float vT; varying float vV;
            ${NOISE_GLSL}
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                vec3 n = normalize(vN);
                vec3 col = mix(vec3(0.72, 0.8, 0.88), vec3(0.93, 0.95, 0.98), smoothstep(0.35, 0.75, fbm(vW.xz * 0.12)));
                // crevasses across the flow, where the ice bends over steps in its bed
                float cr = 1.0 - smoothstep(0.02, 0.09, abs(fract(vT * 22.0 + (fbm3(vW.xz * 0.2) - 0.5) * 1.2) - 0.5));
                cr *= smoothstep(0.2, 0.5, vT) * smoothstep(0.1, 0.3, 1.0 - abs(vV - 0.5) * 2.0);
                col = mix(col, vec3(0.18, 0.36, 0.55), cr * 0.75);
                // moraines: grey rock dragged along both edges
                float mor = smoothstep(0.32, 0.45, abs(vV - 0.5)) * (0.6 + 0.4 * vn(vW.xz * 0.8));
                col = mix(col, vec3(0.32, 0.31, 0.3), mor * 0.7);
                // the cliff and steep faces show blue, dense ice
                col = mix(vec3(0.38, 0.6, 0.78), col, smoothstep(0.35, 0.75, n.y));
                vec3 c = lightUp(col, vW, n, 0.0);
                gl_FragColor = vec4(c, 1.0);
                #include <fog_fragment>
            }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    // bergy bits calved off the snout
    const bitGeo = a.track(new THREE.IcosahedronGeometry(1, 0));
    const bits = new THREE.InstancedMesh(bitGeo, mat, 14);
    {
        const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
        for (let i = 0; i < 14; i++) {
            const an = dir + (Math.random() - 0.5) * 1.6, d = 8 + Math.random() * 22;
            V.set(site.x + Math.cos(an) * d, 0.1, site.z + Math.sin(an) * d);
            Q.setFromEuler(new THREE.Euler(Math.random(), Math.random() * 6, Math.random()));
            const s = 0.5 + Math.random() * 1.6;
            S.set(s * 1.3, s * 0.6, s);
            M.compose(V, Q, S);
            bits.setMatrixAt(i, M);
        }
        bits.instanceMatrix.needsUpdate = true;
    }
    bits.visible = false;
    return {
        meshes: [mesh, bits],
        update() {
            const started = sim.freezeT > 0;
            mesh.visible = started;
            bits.visible = sim.freezeT > DAY2B.glacierAfter;
            if (!started) return;
            const grow = Math.min(1, sim.freezeT / DAY2B.glacierAfter);
            if (Math.abs(grow - grownAt) > 0.01 || grownAt < 0) { grownAt = grow; build(grow); }
        },
    };
}

export function createDay2View(a, scene, camera, sim, renderer, quality) {
    const haze = flatsLook(sim), blue = blueLook(sim, haze), cold = freezeLook(sim, haze);
    const mid = mixLook({}, haze, blue, 0);
    const look = mixLook({ envVersion: 0 }, haze, blue, smooth(sim.blue));
    look.extra = flatsTint(sim.world);
    const oc = oceanExt(sim);
    const te = terrainExt(sim);
    const deepTop = raw(0x2456a8);
    const stormSky = { fog: raw(0x6e7680), fogHaze: raw(0x6e6252) };
    const kOf = () => {
        const kBlue = smooth(sim.blue);
        const kCold = sim.freezeT > 0 ? smooth(sim.freezeT / 50) : 0;
        return { kBlue, kCold };
    };
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        noVents: true,
        ocean: oc.ext,
        terrain: te.ext,
        create({ ocean, sky, smoke, glow, dot, puff, shared, sources }) {
            const group = new THREE.Group();
            scene.add(group);
            const world = sim.world;

            // ---------- the oxygen makers ----------
            const flats = sim.flatsSites.map((s) => {
                const l = createFlatsLife(a, s, shared);
                group.add(l.group);
                return { s, l };
            });
            const iron = sim.flatsSites.find((s) => s.kind === 'iron');
            if (iron) oc.uniforms.uIron.value.set(iron.x, iron.z, iron.r * 2.2, 0);
            const pearls = flats.find((f) => f.l.emit.pearls);
            sim.blooms.forEach((b, i) => {
                if (i > 2) return;
                oc.uniforms.uBloomC1.value[i].copy(raw(b.color));
                oc.uniforms.uBloomC2.value[i].copy(raw(b.color2 || b.color));
                if (b.spin) oc.uniforms.uBloomSpin.value = b.spin;
            });
            const bloomK = sim.blooms.map(() => 0);
            // the refuge: warm mats on the hotspot's shore
            const refuge = sim.freezeSites.find((s) => s.id === 'refuge');
            if (refuge) {
                const m = matMesh(a, { ...refuge, r: 9, color: 0x4ad0a0, color2: 0xffb46a }, shared, { glow: 0.25, outer: 0x2a5a3a });
                m.mesh.position.set(refuge.x, refuge.y, refuge.z);
                group.add(m.mesh);
            }

            // ---------- warm vents and the volcano ----------
            const warm = sim.plumes.filter((p) => p.warm);
            const steam = warm.map((p) => {
                const src = { kind: 'steam', x: p.x, y: 0.4, z: p.z, r: 2.5, rate: 3, alpha: 0.28, color: 0xdfe4e6 };
                sources.push(src);
                return src;
            });
            warm.slice(0, MAX_VENTS - 1).forEach((p, i) => ocean.setVent(i, p.x, p.z, 7, 0.12, lin(0xffc890)));
            if (refuge) ocean.setVent(MAX_VENTS - 1, refuge.x, refuge.z, 26, 0, lin(0x6ad0a0));

            // ---------- storms ----------
            const storms = createStormViews(a, group, puff, shared, sim);

            // ---------- the glacier ----------
            const glacier = createGlacier(a, sim, shared);
            if (glacier) group.add(...glacier.meshes);

            // ---------- rain and snow around the camera ----------
            const N = Math.round(2200 * quality.particles);
            const rp = new Float32Array(N * 6);
            const box = 44;
            for (let i = 0; i < N; i++) {
                const x = (Math.random() - 0.5) * 2 * box, y = Math.random() * box, z = (Math.random() - 0.5) * 2 * box;
                rp.set([x, y, z, x, y - 1.4, z], i * 6);
            }
            const rainGeo = a.track(new THREE.BufferGeometry());
            rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage));
            const rainMat = a.trackMaterial(new THREE.LineBasicMaterial({ color: lin(0xc8ccd2), transparent: true, opacity: 0, depthWrite: false, fog: true }));
            const rain = new THREE.LineSegments(rainGeo, rainMat);
            rain.frustumCulled = false;
            group.add(rain);
            const SN = Math.round(1400 * quality.particles);
            const sp = new Float32Array(SN * 3), sd = new Float32Array(SN);
            for (let i = 0; i < SN; i++) { sp.set([(Math.random() - 0.5) * 80, Math.random() * 50, (Math.random() - 0.5) * 80], i * 3); sd[i] = Math.random() * 6.283; }
            const snowGeo = a.track(new THREE.BufferGeometry());
            snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
            const snowMat = a.trackMaterial(new THREE.PointsMaterial({ map: dot, color: lin(0xf4f8ff), size: 0.45, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: true }));
            const snow = new THREE.Points(snowGeo, snowMat);
            snow.frustumCulled = false;
            group.add(snow);
            // snow squalls seen from afar: soft veils along each band
            const veilMat = fogShader(a, {
                transparent: true, depthWrite: false, side: THREE.DoubleSide,
                uniforms: { uT: shared.uTime, uK: { value: 0 } },
                vertexShader: /* glsl */ `
                    varying vec2 vUv; varying vec3 vW;
                    #include <fog_pars_vertex>
                    void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
                        #include <fog_vertex>
                    }`,
                fragmentShader: /* glsl */ `
                    uniform float uT, uK; varying vec2 vUv; varying vec3 vW;
                    ${NOISE_GLSL}
                    #include <fog_pars_fragment>
                    void main() {
                        float n = fbm(vec2(vUv.x * 14.0, vW.y * 0.03 + uT * 0.12));
                        float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
                        gl_FragColor = vec4(vec3(0.9, 0.93, 0.97), uK * ends * (0.08 + 0.3 * smoothstep(0.35, 0.75, n)));
                        #include <fog_fragment>
                    }`,
            });
            const veilGeo = a.track(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0));
            const veils = [];
            for (let i = 0; i < DAY2B.snowBands; i++) {
                const g = new THREE.Group();
                for (let j = 0; j < 3; j++) { const m = new THREE.Mesh(veilGeo, veilMat); m.renderOrder = 5; m.frustumCulled = false; g.add(m); }
                g.visible = false;
                group.add(g);
                veils.push(g);
            }

            // ---------- the sun disc above the storms ----------
            const sunDir = haze.sunDir.clone();
            const sunSprite = new THREE.Sprite(a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(0xfff8ec).multiplyScalar(3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })));
            sunSprite.scale.set(60, 60, 1);
            group.add(sunSprite);

            const wind = new THREE.Vector3(Math.cos(sim.windA), 0, Math.sin(sim.windA)).multiplyScalar(4);
            let rainK = 0, snowK = 0, gustT = 0;
            const bandsOf = () => sim.snowBands;
            return {
                event(e) {
                    if (e.type === 'gust') gustT = DAY2B.gust.time;
                    if (e.type === 'burst') {
                        for (let i = 0; i < Math.round(50 * quality.particles); i++) {
                            const an = Math.random() * 6.283, sp_ = 6 + Math.random() * 8;
                            smoke.emit({ x: e.x + Math.cos(an) * 3, y: 0.4, z: e.z + Math.sin(an) * 3, vx: Math.cos(an) * sp_, vz: Math.sin(an) * sp_, vy: 1 + Math.random() * 2, life: 1.6 + Math.random(), size: 3, grow: 2.2, color: 0xd0d6dc, alpha: 0.45, drag: 0.6 });
                        }
                    }
                },
                prepare() {
                    const { kBlue, kCold } = kOf();
                    mixLook(mid, haze, blue, kBlue);
                    mixLook(look, mid, cold, kCold);
                    const c = sim.craft;
                    // above the storm tops the blue sky is deeper
                    const hi = smooth((c.y - 90) / 60) * kBlue * (1 - kCold);
                    look.skyTop.lerp(deepTop, hi * 0.6);
                    // under a storm: darker, greyer, thicker air
                    const sh = shadowAt(sim.storms, c.x, c.z) * (c.y < STORM.base ? 1 : 0.35);
                    look.keyK *= 1 - 0.6 * sh;
                    look.hemiK *= 1 - 0.35 * sh;
                    look.sunK *= 1 - 0.7 * sh;
                    look.fogColor.lerp(kBlue > 0.5 ? stormSky.fog : stormSky.fogHaze, sh * 0.5);
                    look.fogDensity *= 1 + 1.2 * sh;
                    // in a snow squall
                    const inSnow = sim.freezeT > 0 && sim.inSnow(c.x, c.z) ? 1 : 0;
                    snowK += (inSnow - snowK) * 0.05;
                    look.fogColor.lerp(raw(0xe2e8ee), snowK * 0.5);
                    look.fogDensity *= 1 + 2.5 * snowK;
                    look.envVersion = Math.round(kBlue * 8) + 20 * Math.round(kCold * 8);
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    const { kBlue, kCold } = kOf();
                    const c = sim.craft;
                    // ---------- storms, their rain shadows on the sea ----------
                    storms.update(kBlue, cp.y);
                    ocean.uniforms.uShade.value = 1;
                    for (let i = 0; i < MAX_CLOUDS; i++) {
                        const q = sim.storms.cells[i];
                        ocean.setCloud(i, q ? q.x : 0, q ? q.z : 0, q ? q.r * 0.9 * cellStrength(q) : 0);
                    }
                    const rainHere = shadowAt(sim.storms, cp.x, cp.z) * (cp.y < STORM.base ? 1 : 0);
                    rainK += (rainHere - rainK) * Math.min(1, dt * 2);
                    ocean.uniforms.uRain.value = Math.min(1, rainK * 1.2);
                    rainMat.opacity = 0.34 * rainK;
                    rain.visible = rainMat.opacity > 0.005;
                    if (rain.visible) {
                        const pa = rainGeo.attributes.position.array;
                        const fall = 34 * dt;
                        for (let i = 0; i < N; i++) {
                            const o = i * 6;
                            let x = pa[o] + wind.x * dt, y = pa[o + 1] - fall, z = pa[o + 2] + wind.z * dt;
                            if (y < Math.max(-1, cp.y - 30) || Math.abs(x - cp.x) > box || Math.abs(z - cp.z) > box) {
                                x = cp.x + (Math.random() - 0.5) * 2 * box; z = cp.z + (Math.random() - 0.5) * 2 * box; y = cp.y + 12 + Math.random() * 24;
                            }
                            pa[o] = x; pa[o + 1] = y; pa[o + 2] = z;
                            pa[o + 3] = x - wind.x * 0.05; pa[o + 4] = y - 1.6; pa[o + 5] = z - wind.z * 0.05;
                        }
                        rainGeo.attributes.position.needsUpdate = true;
                    }
                    // ---------- the oxygen makers ----------
                    for (const f of flats) f.l.setState({ harm: f.s.harm || 0, ice: f.s.iced ? 1 : kCold * 0.25 });
                    if (pearls) {
                        const ps = pearls.l.emit.pearls;
                        const lit = shadowAt(sim.storms, ps.x, ps.z) > 0.35 || pearls.s.iced ? 0.12 : 1;
                        ps.u.uLit.value += (lit - ps.u.uLit.value) * Math.min(1, dt * 1.5);
                        // oxygen bubbles rising off the mat in the sun
                        if (lit > 0.5 && Math.hypot(ps.x - cp.x, ps.z - cp.z) < 70 && Math.random() < dt * 25 * quality.particles) {
                            const an = Math.random() * 6.283, r = Math.sqrt(Math.random()) * ps.r;
                            const x = ps.x + Math.cos(an) * r, z = ps.z + Math.sin(an) * r;
                            const y = world.height(x, z);
                            if (y < -0.2) glow.emit({ x, y: y + 0.2, z, vx: 0, vz: 0, vy: 0.5 + Math.random() * 0.4, life: Math.min(3, -y / 0.6), size: 0.14, color: 0xe8fff4, alpha: 0.7, drag: 0 });
                        }
                    }
                    if (iron) oc.uniforms.uIron.value.w = iron.iced ? Math.max(0, oc.uniforms.uIron.value.w - dt * 0.3) : 1;
                    sim.blooms.forEach((b, i) => {
                        if (i > 2) return;
                        const want = b.hidden || b.iced ? 0 : 1;
                        bloomK[i] += (want - bloomK[i]) * Math.min(1, dt * 0.4);
                        oc.uniforms.uBloom.value[i].set(b.x, b.z, b.r * 2.2, bloomK[i]);
                    });
                    // ---------- the sky: the last ochre haze on one horizon ----------
                    const hazeK = 0.55 * kBlue * (1 - kCold);
                    const hz = sim.sky.find((k) => k.id === 'sky-haze');
                    if (hz) {
                        sky.uniforms.uGlowCol.value.set(0xc89050).multiplyScalar(0.75);
                        sky.uniforms.uGlows.value[0].set(Math.sin(hz.az), -Math.cos(hz.az), 0, hazeK);
                    }
                    sunSprite.position.copy(cp).addScaledVector(sunDir, 1200);
                    sunSprite.material.opacity = (0.2 + 0.8 * kBlue) * (cp.y > STORM.base + 50 ? 1 : 0.5) * (1 - 0.5 * kCold);
                    // ---------- the freeze ----------
                    const freezing = sim.freezeT > 0;
                    oc.uniforms.uIceOn.value = freezing ? 1 : 0;
                    if (freezing) oc.setEdges(sim.iceSamples());
                    te.uniforms.uSnowK.value = freezing ? Math.min(1, sim.freezeT / 6) : 0;
                    te.uniforms.uSnowY.value = 62 - 61.4 * sim.snow;
                    te.uniforms.uFrost.value = kCold;
                    if (glacier) glacier.update();
                    // warm water: thick steam in the cold air; the refuge glows
                    for (const s of steam) { s.rate = 3 + 7 * kCold; s.alpha = 0.28 + 0.22 * kCold; s.r = 2.5 + 2 * kCold; }
                    warm.slice(0, MAX_VENTS - 1).forEach((p, i) => ocean.setVent(i, p.x, p.z, 7, 0.12 + 0.2 * kCold, null));
                    if (refuge) ocean.setVent(MAX_VENTS - 1, refuge.x, refuge.z, 26, 0.35 * kCold, null);
                    // snow squalls: veils along each band near the camera
                    bandsOf().forEach((b, i) => {
                        const g = veils[i];
                        if (!g) return;
                        g.visible = freezing;
                        if (!freezing) return;
                        // the band's centre line, at the point nearest the camera
                        const along = cp.x * -b.nz + cp.z * b.nx;
                        const cx = b.nx * b.off - b.nz * along, cz = b.nz * b.off + b.nx * along;
                        g.position.set(cx, -1, cz);
                        g.rotation.y = Math.atan2(-b.nx, -b.nz);
                        g.children.forEach((m, j) => { m.position.set(0, 0, (j - 1) * b.w / 3); m.scale.set(420, 70, 1); });
                    });
                    veilMat.uniforms.uK.value = freezing ? Math.min(1, sim.freezeT / 10) * (1 - snowK * 0.7) : 0;
                    // falling snow round the camera: in a squall, and lightly everywhere in the freeze
                    const flurry = freezing ? Math.min(1, sim.freezeT / 20) * 0.25 : 0;
                    const gusting = sim.gust && sim.gust.on ? 1 : 0;
                    snowMat.opacity = Math.min(0.95, flurry + snowK * 0.8 + gusting * 0.3);
                    snow.visible = snowMat.opacity > 0.01 && cp.y < 120;
                    if (snow.visible) {
                        const pa = snowGeo.attributes.position.array;
                        const gx = gusting ? sim.gust.x * 22 : 0, gz = gusting ? sim.gust.z * 22 : 0;
                        for (let i = 0; i < SN; i++) {
                            const o = i * 3;
                            sd[i] += dt * 1.3;
                            let x = pa[o] + (wind.x * 0.6 + Math.sin(sd[i]) * 0.6 + gx) * dt, y = pa[o + 1] - 2.2 * dt, z = pa[o + 2] + (wind.z * 0.6 + Math.cos(sd[i]) * 0.6 + gz) * dt;
                            if (y < Math.max(0, cp.y - 25) || Math.abs(x - cp.x) > 40 || Math.abs(z - cp.z) > 40) {
                                x = cp.x + (Math.random() - 0.5) * 80; z = cp.z + (Math.random() - 0.5) * 80; y = cp.y + 5 + Math.random() * 25;
                            }
                            pa[o] = x; pa[o + 1] = y; pa[o + 2] = z;
                        }
                        snowGeo.attributes.position.needsUpdate = true;
                    }
                    // a katabatic gust: drifting snow streaming off the ice past the craft
                    if (gustT > 0 && sim.gust) {
                        gustT -= dt;
                        const gu = sim.gust;
                        const n = Math.round(6 * quality.particles);
                        for (let i = 0; i < n; i++) {
                            const an = Math.random() * 6.283, r = 4 + Math.random() * 16;
                            smoke.emit({ x: c.x + Math.cos(an) * r - gu.x * 10, y: Math.max(0.5, c.y - 3 + Math.random() * 6), z: c.z + Math.sin(an) * r - gu.z * 10, vx: gu.x * 24, vz: gu.z * 24, vy: -0.5, life: 1.2, size: 1.2, grow: 2.5, color: 0xf2f6fa, alpha: 0.35, drag: 0.1 });
                        }
                    } else gustT = 0;
                },
                markers(add) {
                    const c = sim.craft;
                    // the sky subjects, once the climb is high enough
                    if (sim.phase === 'climb' && c.y > DAY2B.skyAlt && sim.blue > 0.85) {
                        for (const k of sim.sky) {
                            const d = new THREE.Vector3(Math.sin(k.az) * Math.cos(k.elev), Math.sin(k.elev), -Math.cos(k.az) * Math.cos(k.elev));
                            const rec = sim.entry(k.id);
                            add(c.x + d.x * 800, c.y + d.y * 800, c.z + d.z * 800, rec ? 'done' : 'site', k.color, k.title);
                        }
                    }
                    // the nearest mature thunderstorm, until it has a photo
                    if ((sim.phase === 'flats' || sim.phase === 'oxidation') && !sim.entry('thunderstorm')) {
                        let best = null, bd = Infinity;
                        for (const q of sim.storms.cells) {
                            if (q.stage !== 'mature') continue;
                            const d = Math.hypot(q.x - c.x, q.z - c.z);
                            if (d < bd) { bd = d; best = q; }
                        }
                        if (best) add(best.x, best.top * 0.6, best.z, 'site', '#b8c4d8', 'Thunderstorm');
                    }
                    // the ice front, and the warm vents once the craft is icing up
                    const f = sim.iceFront && sim.iceFront();
                    if (f && !sim.entry('ice-front')) add(f.x, 1, f.z, 'site', f.color, f.title);
                    if (sim.ice != null && sim.ice > 0.35 && sim.freezeT > 0) {
                        let best = null, bd = Infinity;
                        for (const p of warm) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = p; } }
                        if (best) add(best.x, 8, best.z, 'site', '#ffd6a0', 'Warm steam');
                    }
                    if (sim.portal) add(sim.portal.x, sim.portal.y, sim.portal.z, 'portal', '#7ff6ff', 'Time portal');
                },
            };
        },
    });
}
