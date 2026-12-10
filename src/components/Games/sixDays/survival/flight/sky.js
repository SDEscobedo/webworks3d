// Six Days, day 1: the sky dome (three.js). Layered haze clouds drifting
// overhead, a horizon glow, distant impact glows, lightning flashes, and in
// the clearing a sun disk with bright breaks in the cloud. After the
// clearing the Archean sky is a thin organic haze: a wide warm halo around
// a soft sun disc, and a horizon that melts into the haze (uBand).
// All look values are uniforms, so the view can blend them live.
import * as THREE from 'three';
import { NOISE_GLSL, lin } from './gfx.js';

export function createSky(a, look) {
    const glows = Array.from({ length: 4 }, () => new THREE.Vector4(1, 0, 0, 0));
    const u = {
        uTime: { value: 0 },
        uTop: { value: look.skyTop.clone() }, uHor: { value: look.skyHor.clone() }, uLow: { value: look.skyLow.clone() },
        uCloud: { value: look.cloud.clone() }, uCloudLit: { value: look.cloudLit.clone() },
        uCover: { value: look.cover }, uSunDir: { value: look.sunDir.clone() }, uSunCol: { value: look.sunCol.clone() }, uSunDisk: { value: look.sunDisk },
        uFlash: { value: new THREE.Vector4(0, 1, 0, 0) }, uGlows: { value: glows }, uGlowCol: { value: lin(0xff6a20) },
        uHalo: { value: look.halo ?? 0 }, uDiskCol: { value: (look.diskCol || look.sunCol).clone() },
        uFogCol: { value: look.fogColor.clone() }, uBand: { value: look.band ?? 0 },
    };
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: u,
        vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                gl_Position = p.xyww;
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vDir;
            uniform float uTime, uCover, uSunDisk, uHalo, uBand;
            uniform vec3 uTop, uHor, uLow, uCloud, uCloudLit, uSunDir, uSunCol, uGlowCol, uDiskCol, uFogCol;
            uniform vec4 uFlash; uniform vec4 uGlows[4];
            ${NOISE_GLSL}
            void main() {
                vec3 d = normalize(vDir);
                float y = d.y;
                vec3 sd = normalize(uSunDir);
                float mu = max(dot(d, sd), 0.0);
                vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.5)) : mix(uHor, uLow, pow(-y, 0.35));
                // forward-scattered glow around the sun
                c += uSunCol * (pow(mu, 8.0) * 0.25 + pow(mu, 64.0) * 0.5) * (0.4 + 0.6 * (1.0 - uCover)) * (1.0 - 0.5 * uHalo);
                // haze: a wide, soft warm halo (forward scattering by the organic haze)
                c += uSunCol * uHalo * (pow(mu, 3.0) * 0.08 + pow(mu, 18.0) * 0.22 + pow(mu, 160.0) * 0.55 + pow(mu, 1400.0) * 0.6);
                // clouds: a layer projected on a plane overhead
                if (y > -0.02) {
                    vec2 p = d.xz / (y + 0.12) * 1.6;
                    vec2 drift = vec2(uTime * 0.012, uTime * 0.007);
                    float n = fbm(p * 0.9 + drift);
                    float m = fbm(p * 2.6 - drift * 1.7);
                    float dens = smoothstep(1.0 - uCover - 0.1, 1.0 - uCover + 0.35, n * 0.75 + m * 0.35);
                    // lit edges toward the sun, darker bellies
                    float lit = clamp(0.4 + (n - m) * 1.2 + pow(mu, 4.0) * 0.6, 0.0, 1.0);
                    vec3 cc = mix(uCloud, uCloudLit, lit);
                    float fadeH = smoothstep(-0.02, 0.18, y);
                    c = mix(c, cc, dens * fadeH * 0.92);
                    // silver lining where the sun is just behind a cloud edge
                    c += uSunCol * pow(mu, 24.0) * dens * (1.0 - dens) * 2.5 * (1.0 - uCover * 0.5);
                }
                // the horizon melts into the haze (the fog colour)
                c = mix(c, uFogCol, uBand * (1.0 - smoothstep(-0.04, 0.09, y)));
                // the sun disk where the cloud breaks, soft-edged in the haze
                c += uDiskCol * smoothstep(0.9988, 0.9996, mu) * uSunDisk * 3.0;
                // distant impact glows on the horizon
                for (int i = 0; i < 4; i++) {
                    vec4 g = uGlows[i];
                    if (g.w <= 0.0) continue;
                    float a = max(dot(normalize(d.xz + 1e-4), g.xy), 0.0);
                    c += uGlowCol * g.w * pow(a, 30.0) * exp(-abs(y) * 9.0);
                }
                // lightning lights the cloud deck around its direction
                if (uFlash.w > 0.0) {
                    float a = max(dot(d, normalize(uFlash.xyz)), 0.0);
                    c += vec3(0.75, 0.8, 1.0) * uFlash.w * (pow(a, 6.0) * 1.2 + 0.12) * smoothstep(-0.1, 0.3, y);
                }
                gl_FragColor = vec4(c, 1.0);
            }`,
    }));
    const mesh = new THREE.Mesh(a.track(new THREE.SphereGeometry(1500, 48, 24)), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    let gi = 0;
    return {
        mesh, uniforms: u,
        glow(x, z, k) { const m = Math.hypot(x, z) || 1; glows[gi].set(x / m, z / m, 0, k); gi = (gi + 1) % 4; },
        update(dt, t, camPos) {
            u.uTime.value = t;
            mesh.position.copy(camPos);
            for (const g of glows) if (g.w > 0) g.w = Math.max(0, g.w - dt * 0.35);
        },
    };
}
