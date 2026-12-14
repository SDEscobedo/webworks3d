// Day 1 view: one world from the dark waters to the first sunlight.
//   Dark: a dark, hazy early Earth under bombardment. Black heaving ocean,
//   smoking volcanic islands, lightning in the haze and faint glowing vent
//   fields on the shallow sea floor.
//   The Great Clearing (sim.dawn 0 -> 1), lived in place: the look blends
//   from dark to light every frame (sky, fog, lights, ocean, terrain, life,
//   the environment map); the overcast thins and breaks into a broken deck
//   and cumulus, rain washes the haze out, steam lifts off the sea, the sun
//   glow rises and spreads, and last its disc shows.
//   Light (the preprint's hypothesis, stylized): the Archean sky. With much
//   CO2 and methane, no oxygen and no ozone, photochemistry makes a thin
//   organic (tholin-like) haze that absorbs blue and scatters warm light
//   (Trainer et al. 2006; Arney et al. 2016): a pale ochre sky, an amber
//   horizon, warm tan aerial perspective, a whitish sun in a wide soft halo,
//   and water that mirrors the ochre sky. Never blue, never green.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { createFlightView } from './flightView.js';
import { MAX_CLOUDS } from './ocean.js';
import { DAY1B } from '../day1b.js';
import { isDark } from '../day1.js';

// colours for shaders that draw without tone mapping (sky, ocean, deck):
// the value is what the screen shows
const raw = (hex) => new THREE.Color(hex);
const sunVec = (sun, elev) => new THREE.Vector3(Math.sin(sun.yaw) * Math.cos(elev), Math.sin(elev), -Math.cos(sun.yaw) * Math.cos(elev)).normalize();

export function darkLook(sim) {
    // a dull glow low in the haze, where the Sun will rise out of it
    const sunDir = sunVec(sim.sun, 0.12);
    return {
        sunDir, sunCol: lin(0x8a3e1c), sunK: 0.5, sunDisk: 0, diskCol: lin(0xfff0d0), halo: 0, band: 0,
        skyTop: lin(0x141119), skyHor: lin(0x5e3a24), skyLow: lin(0x3a271c),
        cloud: lin(0x141117), cloudLit: lin(0x47301f), cover: 0.78,
        fogColor: lin(0x3a271c), fogDensity: 0.0062, underFog: lin(0x041512),
        deep: lin(0x05090c), shallow: lin(0x10282a), foam: lin(0x8c9196), amb: 0.5, waveAmp: 0.9, under: lin(0x062520),
        waterFog: lin(0x031110), lifeAmb: 0.18, lifeSun: 0.15, ventGlow: 0.55,
        hemiSky: lin(0x5a5478), hemiGround: lin(0x2a1a10), hemiK: 0.7, keyCol: lin(0xffc09a), keyK: 0.5,
        shadow: 0.35, ash: 1, lava: 1, exposure: 1.35, beacon: 1, highFog: 2.5, vfGain: 0.9,
        env: { top: lin(0x101018), horizon: lin(0x4a2c1c), bottom: lin(0x060505), spots: [
            { dir: [sunDir.x, sunDir.y, sunDir.z], color: lin(0xff7a3a), size: 0.25, power: 3 },
            { dir: [-0.6, 0.5, 0.4], color: lin(0x8890c0), size: 0.35, power: 1.2 }] },
    };
}

// the Archean sky after the clearing: thin organic haze, pale ochre
export function hazeLook(sim) {
    const sunDir = sunVec(sim.sun, sim.sun.elev);
    return {
        sunDir, sunCol: lin(0xffe6c0), sunK: 0.8, sunDisk: 1, diskCol: raw(0xfff4d8), halo: 1, band: 1,
        skyTop: raw(0xd2b27a), skyHor: raw(0xc68a4c), skyLow: raw(0xbc9c72),
        cloud: raw(0x9c8466), cloudLit: raw(0xf0d8b0), cover: 0.62,
        fogColor: raw(0xbfa27a), fogDensity: 0.0048, underFog: lin(0x1f3a30),
        deep: raw(0x7e7a5e), shallow: raw(0xa49c6c), foam: lin(0xe6d8bc), amb: 0.32, waveAmp: 1.2, under: lin(0x1f4236),
        waterFog: lin(0x1d3a32), lifeAmb: 0.55, lifeSun: 0.75, ventGlow: 0,
        hemiSky: lin(0xdcc090), hemiGround: lin(0x4a3a28), hemiK: 0.85, keyCol: lin(0xffe0b0), keyK: 1.9,
        shadow: 0.38, ash: 0, lava: 0.15, exposure: 0.95, beacon: 0.55, highFog: 0.6, vfGain: 0.15,
        env: { top: lin(0xd2b27a), horizon: lin(0xc68a4c), bottom: lin(0x3c3226), spots: [
            { dir: [sunDir.x, sunDir.y, sunDir.z], color: lin(0xfff0d0), size: 0.08, power: 10 },
            { dir: [-0.6, 0.5, 0.4], color: lin(0x8890c0), size: 0.35, power: 0 }] },
    };
}

// out = a blended k of the way to b (colours in linear space, so no hue
// on the way that neither end has)
export function mixLook(out, a, b, k) {
    for (const key in a) {
        const x = a[key], y = b[key];
        if (x && x.isColor) (out[key] || (out[key] = new THREE.Color())).copy(x).lerp(y, k);
        else if (x && x.isVector3) (out[key] || (out[key] = new THREE.Vector3())).copy(x).lerp(y, k).normalize();
        else if (typeof x === 'number') out[key] = x + (y - x) * k;
        else if (key !== 'env') out[key] = k < 0.5 ? x : y;
    }
    const e = out.env || (out.env = { top: new THREE.Color(), horizon: new THREE.Color(), bottom: new THREE.Color(), spots: a.env.spots.map(() => ({ dir: [0, 1, 0], color: new THREE.Color(), size: 0.1, power: 0 })) });
    for (const c of ['top', 'horizon', 'bottom']) e[c].copy(a.env[c]).lerp(b.env[c], k);
    a.env.spots.forEach((s, i) => {
        const t = b.env.spots[i], o = e.spots[i];
        const d = new THREE.Vector3(...s.dir).lerp(new THREE.Vector3(...t.dir), k).normalize();
        o.dir = [d.x, d.y, d.z];
        o.color.copy(s.color).lerp(t.color, k);
        o.size = s.size + (t.size - s.size) * k;
        o.power = s.power + (t.power - s.power) * k;
    });
    return out;
}

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function createDay1View(a, scene, camera, sim, renderer, quality) {
    const dark = darkLook(sim), light = hazeLook(sim);
    const look = mixLook({ envVersion: 0 }, dark, light, smooth(sim.dawn));
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: () => !isDark(sim),
        create({ ocean, sky, puff, dot, smoke }) {
            const group = new THREE.Group();
            scene.add(group);
            const sunDir = light.sunDir.clone();

            // ---------- cumulus over each cloud shadow (they form in the clearing) ----------
            const cloudMat = a.trackMaterial(new THREE.SpriteMaterial({ map: puff, color: lin(0xe9dcc4), transparent: true, depthWrite: false, fog: true, opacity: 0 }));
            const darkMat = a.trackMaterial(new THREE.SpriteMaterial({ map: puff, color: lin(0x7c6d5c), transparent: true, depthWrite: false, fog: true, opacity: 0 }));
            const clouds = sim.clouds.map((k, i) => {
                const g = new THREE.Group();
                let s = (i + 1) * 9301;
                const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
                for (let j = 0; j < 9; j++) {
                    const an = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.75;
                    const top = rnd() < 0.6;
                    const sp = new THREE.Sprite(top ? cloudMat : darkMat);
                    sp.userData = { x: Math.cos(an) * r, z: Math.sin(an) * r, y: top ? 0.12 + rnd() * 0.18 : -0.05, size: 0.75 + rnd() * 0.55 };
                    g.add(sp);
                }
                group.add(g);
                return g;
            });

            // ---------- the cloud deck overhead: it thins, breaks, and opens ----------
            // uThick > 0 closes the holes; uA fades it in as the overcast
            // lifts to its height; the colours go from murky to warm
            const deckU = {
                uTime: { value: 0 }, uGap: { value: new THREE.Vector4(0, 0, 0, 0) }, uClear: { value: 0 }, uThick: { value: 0.4 }, uA: { value: 0 },
                uBelow0: { value: new THREE.Color() }, uBelow1: { value: new THREE.Color() }, uAbove0: { value: new THREE.Color() }, uAbove1: { value: new THREE.Color() },
            };
            const deckCols = {
                dark: [raw(0x1c1816), raw(0x3a2e26), raw(0x3a322c), raw(0x5a4a3c)],
                light: [raw(0x7c6a54), raw(0xc2ab88), raw(0xe2d2b4), raw(0xfff0d4)],
            };
            const deckMat = a.trackMaterial(new THREE.ShaderMaterial({
                transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
                uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...deckU },
                vertexShader: /* glsl */ `
                    varying vec3 vW;
                    #include <fog_pars_vertex>
                    void main() {
                        vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
                        vec4 mvPosition = viewMatrix * wp;
                        gl_Position = projectionMatrix * mvPosition;
                        #include <fog_vertex>
                    }`,
                fragmentShader: /* glsl */ `
                    uniform float uTime, uClear, uThick, uA; uniform vec4 uGap;
                    uniform vec3 uBelow0, uBelow1, uAbove0, uAbove1;
                    varying vec3 vW;
                    ${NOISE_GLSL}
                    #include <fog_pars_fragment>
                    void main() {
                        vec2 p = vW.xz * 0.012 + vec2(uTime * 0.01, uTime * 0.004);
                        float n = fbm(p) * 0.7 + fbm(p * 3.1) * 0.3;
                        float dens = smoothstep(0.25 + uClear * 0.25, 0.6, n + uThick);
                        // the break: a ragged hole that opens over time
                        if (uGap.w > 0.0) {
                            float d = length(vW.xz - uGap.xy) / (uGap.z * uGap.w);
                            dens *= smoothstep(0.75, 1.25, d + (fbm(vW.xz * 0.05) - 0.5) * 0.5);
                        }
                        bool below = cameraPosition.y < vW.y;
                        vec3 col = below ? mix(uBelow0, uBelow1, n) : mix(uAbove0, uAbove1, smoothstep(0.4, 0.8, n));
                        gl_FragColor = vec4(col, dens * 0.96 * uA);
                        #include <fog_fragment>
                    }`,
            }));
            const deck = new THREE.Mesh(a.track(new THREE.PlaneGeometry(1600, 1600, 1, 1)), deckMat);
            deck.rotation.x = -Math.PI / 2;
            deck.position.y = DAY1B.cloudBase + 2;
            deck.renderOrder = 4;
            group.add(deck);

            // ---------- god rays through the breaks ----------
            const rayMat = a.trackMaterial(new THREE.ShaderMaterial({
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
                uniforms: { uK: { value: 0 }, uT: { value: 0 } },
                vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
                fragmentShader: /* glsl */ `
                    varying vec2 vUv; uniform float uK, uT;
                    ${NOISE_GLSL}
                    void main() {
                        float across = sin(vUv.x * 3.1416);
                        float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
                        float streak = 0.6 + 0.4 * vn(vec2(vUv.x * 9.0, vUv.y * 2.0 - uT * 0.1));
                        gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * pow(across, 2.0) * along * streak * uK * 0.16, 1.0);
                    }`,
            }));
            const rayGeo = a.track(new THREE.PlaneGeometry(1, 1));
            rayGeo.translate(0, 0.5, 0);
            const rays = [];
            for (let i = 0; i < 9; i++) {
                const g = new THREE.Group();
                for (let j = 0; j < 2; j++) { const m = new THREE.Mesh(rayGeo, rayMat); m.rotation.y = j * Math.PI / 2; m.frustumCulled = false; g.add(m); }
                g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir);
                const w = 7 + (i % 3) * 6;
                g.scale.set(w, 170, w);
                group.add(g);
                rays.push({ g, w, life: i * 1.3, x: 0, z: 0 });
            }

            // ---------- rain ----------
            const N = Math.round(2400 * quality.particles);
            const rp = new Float32Array(N * 6);
            const box = 46;
            for (let i = 0; i < N; i++) {
                const x = (Math.random() - 0.5) * 2 * box, y = Math.random() * box * 1.2 - 10, z = (Math.random() - 0.5) * 2 * box;
                rp.set([x, y, z, x, y - 1.4, z], i * 6);
            }
            const rainGeo = a.track(new THREE.BufferGeometry());
            rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage));
            const rainMat = a.trackMaterial(new THREE.LineBasicMaterial({ color: lin(0xd2c8b6), transparent: true, opacity: 0, depthWrite: false, fog: true }));
            const rain = new THREE.LineSegments(rainGeo, rainMat);
            rain.frustumCulled = false;
            group.add(rain);

            // ---------- the sun: whitish, in a wide warm halo ----------
            const sunSprite = new THREE.Sprite(a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(0xfff4dc).multiplyScalar(3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })));
            sunSprite.scale.set(64, 64, 1);
            const flare = new THREE.Sprite(a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(0xffc27a), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
            flare.scale.set(950, 950, 1);
            group.add(sunSprite, flare);

            const wind = new THREE.Vector3(sim.wind.x, 0, sim.wind.z).multiplyScalar(1.6);
            let steamAcc = 0;
            return {
                // the look for this frame, before the view pushes it out
                prepare() {
                    const k = smooth(sim.dawn);
                    mixLook(look, dark, light, k);
                    // the light rises first; the sun's halo, then its disc, last
                    look.halo = smooth((sim.dawn - 0.25) / 0.6);
                    look.envVersion = Math.round(k * 10);
                },
                update(dt, t, cam) {
                    const cp = cam.position;
                    const dawn = sim.dawn, k = smooth(dawn), clear = sim.clear;
                    const above = cp.y > DAY1B.cloudBase;
                    // the dome's clouds thin; the ocean picks up cloud shadows and rain
                    const lightCover = 0.62 - 0.3 * clear - (sim.phase === 'sun' || sim.phase === 'portal' ? 0.12 : 0);
                    sky.uniforms.uCover.value = dark.cover + (lightCover - dark.cover) * k;
                    const disc = smooth((dawn - 0.6) / 0.35);
                    sky.uniforms.uSunDisk.value = disc * (above ? 1.6 : 0.4 + 0.6 * clear);
                    ocean.uniforms.uSunK.value = dark.sunK + (0.5 + 0.9 * sim.sunlight - dark.sunK) * k;
                    ocean.uniforms.uShade.value = k;
                    ocean.uniforms.uRain.value = sim.rain;
                    for (let i = 0; i < MAX_CLOUDS; i++) {
                        const q = sim.clouds[i];
                        ocean.setCloud(i, q ? q.x : 0, q ? q.z : 0, q ? q.r : 0);
                    }
                    const cloudA = smooth((dawn - 0.2) / 0.6);
                    cloudMat.opacity = 0.95 * cloudA; darkMat.opacity = 0.9 * cloudA;
                    sim.clouds.forEach((q, i) => {
                        const g = clouds[i];
                        g.visible = cloudA > 0.01;
                        g.position.set(q.x, 62, q.z);
                        const r = q.r0 * (1 - 0.3 * clear);
                        for (const sp of g.children) {
                            const u = sp.userData;
                            sp.position.set(u.x * r, u.y * r, u.z * r);
                            const s = u.size * r * 1.1 * (0.6 + 0.4 * cloudA);
                            sp.scale.set(s, s * 0.62, 1);
                        }
                    });
                    // the deck: the overcast lifts to it, then it breaks up
                    deckU.uTime.value = t;
                    deckU.uClear.value = clear;
                    deckU.uThick.value = 0.4 * (1 - smooth((dawn - 0.15) / 0.75));
                    deckU.uA.value = smooth((dawn - 0.02) / 0.4);
                    deck.visible = deckU.uA.value > 0.003;
                    for (let i = 0; i < 4; i++) {
                        const u = [deckU.uBelow0, deckU.uBelow1, deckU.uAbove0, deckU.uAbove1][i].value;
                        u.copy(deckCols.dark[i]).lerp(deckCols.light[i], k);
                    }
                    if (sim.gap) deckU.uGap.value.set(sim.gap.x, sim.gap.z, sim.gap.r, Math.min(1.4, 0.3 + sim.gap.t / 3));
                    deck.position.x = cp.x; deck.position.z = cp.z;
                    // god rays: re-seat faded shafts in open sky near the camera
                    rayMat.uniforms.uT.value = t;
                    rayMat.uniforms.uK.value = (0.35 + 0.65 * sim.sunlight) * smooth((dawn - 0.45) / 0.4);
                    for (const r of rays) {
                        r.life -= dt;
                        if (r.life <= 0) {
                            r.life = 6 + Math.random() * 6;
                            for (let n = 0; n < 8; n++) {
                                const an = Math.random() * 6.283, d = 25 + Math.random() * 130;
                                r.x = cp.x + Math.cos(an) * d; r.z = cp.z + Math.sin(an) * d;
                                if (!sim.shadeAt(r.x, r.z)) break;
                            }
                        }
                        const fade = Math.min(1, r.life / 2, (12 - r.life) / 2);
                        r.g.position.set(r.x, 0, r.z);
                        r.g.visible = rayMat.uniforms.uK.value > 0.01 && fade > 0.02 && !above;
                        r.g.scale.x = r.g.scale.z = r.w * Math.max(0.05, fade);
                    }
                    // rain around the camera, slanted by the wind
                    rainMat.opacity = 0.32 * sim.rain * (above ? 0 : 1);
                    rain.visible = rainMat.opacity > 0.005;
                    if (rain.visible) {
                        const pa = rainGeo.attributes.position.array;
                        const fall = 32 * dt;
                        for (let i = 0; i < N; i++) {
                            const o = i * 6;
                            let x = pa[o] + wind.x * dt, y = pa[o + 1] - fall, z = pa[o + 2] + wind.z * dt;
                            if (y < Math.max(-1, cp.y - 30) || Math.abs(x - cp.x) > box || Math.abs(z - cp.z) > box) {
                                x = cp.x + (Math.random() - 0.5) * 2 * box; z = cp.z + (Math.random() - 0.5) * 2 * box; y = cp.y + 15 + Math.random() * 25;
                            }
                            pa[o] = x; pa[o + 1] = y; pa[o + 2] = z;
                            pa[o + 3] = x - wind.x * 0.05; pa[o + 4] = y - 1.6; pa[o + 5] = z - wind.z * 0.05;
                        }
                        rainGeo.attributes.position.needsUpdate = true;
                    }
                    // in the clearing, steam lifts off the warm sea and thins
                    if (sim.phase === 'clearing' && cp.y < 70) {
                        steamAcc += dt * 26 * Math.sin(Math.PI * dawn) * quality.particles;
                        while (steamAcc >= 1) {
                            steamAcc -= 1;
                            const an = Math.random() * 6.283, d = 12 + Math.random() * 110;
                            const x = cp.x + Math.cos(an) * d, z = cp.z + Math.sin(an) * d;
                            if (sim.world.height(x, z) > 0) continue;
                            smoke.emit({ x, y: 0.5, z, vx: wind.x * 0.5, vz: wind.z * 0.5, vy: 2 + Math.random() * 2.5, life: 5 + Math.random() * 3, size: 5 + Math.random() * 5, grow: 2.2, color: 0xd6cdbf, alpha: 0.2 + 0.15 * (1 - dawn), drag: 0.25, lift: 0.4 });
                        }
                    }
                    // the sun: a diffuse glow first; the disc shows late in the clearing
                    sunSprite.position.copy(cp).addScaledVector(sunDir, 1200);
                    flare.position.copy(sunSprite.position);
                    sunSprite.material.opacity = disc * (above ? 1 : 0.3 + 0.45 * clear);
                    flare.material.opacity = look.halo * (above ? 0.42 : 0.16);
                },
                markers(add) {
                    if (sim.phase === 'sun' && sim.gap && sim.craft.y < DAY1B.cloudBase) add(sim.gap.x, DAY1B.cloudBase, sim.gap.z, 'portal', '#fde68a', 'Break in the clouds');
                    if (sim.phase === 'sun' && sim.craft.y > DAY1B.cloudBase) add(sim.craft.x + sunDir.x * 800, sim.craft.y + sunDir.y * 800, sim.craft.z + sunDir.z * 800, 'sun', '#fff3c0', 'The Sun');
                    if (sim.portal) add(sim.portal.x, sim.portal.y, sim.portal.z, 'portal', '#7ff6ff', 'Time portal');
                },
            };
        },
    });
}
