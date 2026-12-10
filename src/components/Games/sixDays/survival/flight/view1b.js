// Day 1-B view, "The Clearing" (the preprint's hypothesis, stylized): the
// haze breaks and sunlight reaches the waters. Torrential rain washes the
// haze out, god rays fall through the breaks, cloud shadows drift over a
// rough sea; at the end a break opens in the cloud deck and the craft climbs
// through it into sunlight.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { createFlightView } from './flightView.js';
import { MAX_CLOUDS } from './ocean.js';
import { DAY1B } from '../day1b.js';

export function clearingLook(sim) {
    const s = sim.sun;
    const sunDir = new THREE.Vector3(s.dx, s.dy, s.dz).normalize();
    return {
        sunDir, sunCol: lin(0xfff0d2), sunK: 1.0, sunDisk: 1,
        skyTop: lin(0x4f6f92), skyHor: lin(0xaeb0aa), skyLow: lin(0x7d8486),
        cloud: lin(0x4d535c), cloudLit: lin(0xf2e9da), cover: 0.82,
        fogColor: lin(0x7d8486), fogDensity: 0.0052, underFog: lin(0x0b4048),
        deep: lin(0x0a2733), shallow: lin(0x2a8580), foam: lin(0xe9eef0), amb: 0.32, waveAmp: 1.2, under: lin(0x0e4a50),
        waterFog: lin(0x0d3d44), lifeAmb: 0.55, lifeSun: 0.85, ventGlow: 0.0,
        hemiSky: lin(0xb9c8d8), hemiGround: lin(0x3c3a30), hemiK: 0.85, keyCol: lin(0xfff0dc), keyK: 2.3,
        shadow: 0.5, ash: false, lava: 0.15, exposure: 0.95, beacon: 0.55, beaconTint: 0xfff0c0, highFog: 0.6, vfGain: 0.15, surfaceSteam: false,
        env: { top: 0x5a7aa0, horizon: 0xc0bcb0, bottom: 0x3a4044, spots: [{ dir: [s.dx, s.dy, s.dz], color: 0xfff0d0, size: 0.05, power: 25 }] },
    };
}

export function createDay1BView(a, scene, camera, sim, renderer, quality) {
    const look = clearingLook(sim);
    return createFlightView(a, scene, camera, sim, renderer, look, quality, {
        alwaysMark: true,
        create({ ocean, sky, puff, dot }) {
            const group = new THREE.Group();
            scene.add(group);
            const sunDir = look.sunDir.clone();
            ocean.uniforms.uShade.value = 1;
            ocean.uniforms.uRain.value = 1;

            // ---------- cumulus over each cloud shadow ----------
            const cloudMat = a.trackMaterial(new THREE.SpriteMaterial({ map: puff, color: lin(0xd8dadc), transparent: true, depthWrite: false, fog: true, opacity: 0.95 }));
            const darkMat = a.trackMaterial(new THREE.SpriteMaterial({ map: puff, color: lin(0x6a7078), transparent: true, depthWrite: false, fog: true, opacity: 0.9 }));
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

            // ---------- the cloud deck overhead, with the break ----------
            const deckU = { uTime: { value: 0 }, uGap: { value: new THREE.Vector4(0, 0, 0, 0) }, uClear: { value: 0 } };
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
                    uniform float uTime, uClear; uniform vec4 uGap;
                    varying vec3 vW;
                    ${NOISE_GLSL}
                    #include <fog_pars_fragment>
                    void main() {
                        vec2 p = vW.xz * 0.012 + vec2(uTime * 0.01, uTime * 0.004);
                        float n = fbm(p) * 0.7 + fbm(p * 3.1) * 0.3;
                        float dens = smoothstep(0.25 + uClear * 0.25, 0.6, n);
                        // the break: a ragged hole that opens over time
                        if (uGap.w > 0.0) {
                            float d = length(vW.xz - uGap.xy) / (uGap.z * uGap.w);
                            dens *= smoothstep(0.75, 1.25, d + (fbm(vW.xz * 0.05) - 0.5) * 0.5);
                        }
                        bool below = cameraPosition.y < vW.y;
                        vec3 col = below ? mix(vec3(0.33, 0.36, 0.4), vec3(0.7, 0.71, 0.72), n) : mix(vec3(0.85, 0.85, 0.86), vec3(1.25, 1.2, 1.12), smoothstep(0.4, 0.8, n));
                        gl_FragColor = vec4(col, dens * 0.96);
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
                uniforms: { uK: { value: 0.5 }, uT: { value: 0 } },
                vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
                fragmentShader: /* glsl */ `
                    varying vec2 vUv; uniform float uK, uT;
                    ${NOISE_GLSL}
                    void main() {
                        float across = sin(vUv.x * 3.1416);
                        float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
                        float streak = 0.6 + 0.4 * vn(vec2(vUv.x * 9.0, vUv.y * 2.0 - uT * 0.1));
                        gl_FragColor = vec4(vec3(1.0, 0.94, 0.78) * pow(across, 2.0) * along * streak * uK * 0.16, 1.0);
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
            const rainMat = a.trackMaterial(new THREE.LineBasicMaterial({ color: lin(0xc8d2da), transparent: true, opacity: 0.32, depthWrite: false, fog: true }));
            const rain = new THREE.LineSegments(rainGeo, rainMat);
            rain.frustumCulled = false;
            group.add(rain);

            // ---------- the sun above the deck ----------
            const sunSprite = new THREE.Sprite(a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(0xfff2d0).multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })));
            sunSprite.scale.set(140, 140, 1);
            const flare = new THREE.Sprite(a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(0xffd59a), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
            flare.scale.set(700, 700, 1);
            group.add(sunSprite, flare);

            const wind = new THREE.Vector3(sim.wind.x, 0, sim.wind.z).multiplyScalar(1.6);
            return {
                update(dt, t, cam) {
                    const cp = cam.position;
                    const clear = sim.clear;
                    // sky and light follow the clearing
                    sky.uniforms.uCover.value = 0.84 - 0.42 * clear - (sim.phase === 'sun' ? 0.12 : 0);
                    ocean.uniforms.uSunK.value = 0.5 + 0.9 * sim.sunlight;
                    for (let i = 0; i < MAX_CLOUDS; i++) {
                        const k = sim.clouds[i];
                        ocean.setCloud(i, k ? k.x : 0, k ? k.z : 0, k ? k.r : 0);
                    }
                    sim.clouds.forEach((k, i) => {
                        const g = clouds[i];
                        g.position.set(k.x, 62, k.z);
                        for (const sp of g.children) {
                            const u = sp.userData;
                            sp.position.set(u.x * k.r, u.y * k.r, u.z * k.r);
                            const s = u.size * k.r * 1.1;
                            sp.scale.set(s, s * 0.62, 1);
                        }
                    });
                    deckU.uTime.value = t;
                    deckU.uClear.value = clear;
                    if (sim.gap) deckU.uGap.value.set(sim.gap.x, sim.gap.z, sim.gap.r, Math.min(1.4, 0.3 + sim.gap.t / 3));
                    deck.position.x = cp.x; deck.position.z = cp.z;
                    // god rays: re-seat faded shafts in open sky near the camera
                    rayMat.uniforms.uT.value = t;
                    rayMat.uniforms.uK.value = 0.35 + 0.65 * sim.sunlight;
                    for (const r of rays) {
                        r.life -= dt;
                        if (r.life <= 0) {
                            r.life = 6 + Math.random() * 6;
                            for (let k = 0; k < 8; k++) {
                                const an = Math.random() * 6.283, d = 25 + Math.random() * 130;
                                r.x = cp.x + Math.cos(an) * d; r.z = cp.z + Math.sin(an) * d;
                                if (!sim.shadeAt(r.x, r.z)) break;
                            }
                        }
                        const fade = Math.min(1, r.life / 2, (12 - r.life) / 2);
                        r.g.position.set(r.x, 0, r.z);
                        r.g.visible = fade > 0.02 && cp.y < DAY1B.cloudBase;
                        r.g.scale.x = r.g.scale.z = r.w * Math.max(0.05, fade);
                    }
                    // rain around the camera, slanted by the wind; thinner as it clears
                    const rk = 1 - 0.6 * clear;
                    rainMat.opacity = 0.32 * rk * (cp.y > DAY1B.cloudBase ? 0 : 1);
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
                    // the sun: visible and blinding above the deck
                    sunSprite.position.copy(cp).addScaledVector(sunDir, 1200);
                    flare.position.copy(sunSprite.position);
                    const above = cp.y > DAY1B.cloudBase;
                    sunSprite.material.opacity = above ? 1 : 0.25 + 0.5 * clear;
                    flare.material.opacity = above ? 0.45 : 0.08;
                    sky.uniforms.uSunDisk.value = above ? 1.6 : 0.4 + clear;
                },
                markers(add) {
                    if (sim.gap && sim.craft.y < DAY1B.cloudBase) add(sim.gap.x, DAY1B.cloudBase, sim.gap.z, 'portal', '#fde68a', 'Break in the clouds');
                    if (sim.phase === 'sun' && sim.craft.y > DAY1B.cloudBase) add(sim.craft.x + sunDir.x * 800, sim.craft.y + sunDir.y * 800, sim.craft.z + sunDir.z * 800, 'portal', '#fff3c0', 'The Sun');
                },
            };
        },
    });
}
