// Day 1 view: a glowing microbial colony on a dark ocean under a thick
// orange haze; light patches break through as shafts; sinking currents are
// dark swirls. In the crisis the haze clears, the light turns harsh and UV
// bursts flash violet; the colony sinks and rises under a clearer surface.
import * as THREE from 'three';
import { DAY1 } from './day1.js';
import { lin, dotTexture, glow, createSparks, skyDome, createFollowCam, NOISE2 } from './viewkit.js';

const MAX_CELLS = 130;

export function createDay1View(a, scene, camera) {
    const tex = dotTexture(a);
    scene.fog = null;
    scene.background = lin(0x120804);

    // ---------- sky ----------
    const skyU = { uHaze: { value: 1 }, uUV: { value: 0 }, uWarn: { value: 0 }, uTime: { value: 0 } };
    const sky = skyDome(a, /* glsl */ `
        uniform float uHaze, uUV, uWarn, uTime;
        void main() {
            float y = max(vDir.y, 0.0);
            vec3 hazeLow = vec3(0.62, 0.3, 0.1), hazeTop = vec3(0.2, 0.08, 0.035);
            vec3 hazy = mix(hazeLow, hazeTop, pow(y, 0.6));
            // breaks in the haze: brighter, slowly drifting
            vec2 p = vDir.xz / (0.25 + y) * 2.0 + vec2(uTime * 0.02, uTime * 0.013);
            float br = smoothstep(0.55, 0.8, fbm2(p));
            hazy += vec3(0.6, 0.38, 0.16) * br * 0.55;
            vec3 clear = mix(vec3(0.55, 0.62, 0.7), vec3(0.16, 0.32, 0.62), pow(y, 0.5));
            vec3 c = mix(clear, hazy, uHaze);
            c += vec3(0.5, 0.25, 0.9) * (uUV * 0.55 + uWarn * 0.15 * (0.5 + 0.5 * sin(uTime * 22.0)));
            if (vDir.y < 0.0) c *= 0.4;
            gl_FragColor = vec4(c, 1.0);
        }`, skyU);
    scene.add(sky);

    // ---------- water ----------
    const patchU = Array.from({ length: 4 }, () => new THREE.Vector4());
    const currU = Array.from({ length: 2 }, () => new THREE.Vector4());
    const waterU = {
        uPatches: { value: patchU }, uCurrents: { value: currU }, uTime: { value: 0 },
        uBright: { value: 0 }, uUV: { value: 0 }, uHaze: { value: 1 }, uCam: { value: new THREE.Vector3() },
        uRadius: { value: DAY1.radius }, uOpacity: { value: 1 },
    };
    const waterMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: waterU,
        vertexShader: /* glsl */ `
            varying vec3 vPos;
            void main() {
                vec4 w = modelMatrix * vec4(position, 1.0);
                vPos = w.xyz;
                gl_Position = projectionMatrix * viewMatrix * w;
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vPos;
            uniform vec4 uPatches[4];
            uniform vec4 uCurrents[2];
            uniform float uTime, uBright, uUV, uHaze, uRadius, uOpacity;
            uniform vec3 uCam;
            ${NOISE2}
            void main() {
                vec2 p = vPos.xz;
                float w = fbm2(p * 0.35 + vec2(uTime * 0.15, uTime * 0.07)) - 0.5;
                float w2 = n2(p * 1.6 - uTime * 0.4);
                vec3 c = vec3(0.012, 0.03, 0.045) + w * 0.025;
                // light patches
                float L = 0.0;
                for (int i = 0; i < 4; i++) {
                    float d = length(p - uPatches[i].xy);
                    L = max(L, uPatches[i].w * smoothstep(uPatches[i].z, uPatches[i].z * 0.35, d));
                }
                c += vec3(1.0, 0.72, 0.36) * L * (0.38 + 0.25 * w2);
                // sinking currents: dark spirals
                for (int i = 0; i < 2; i++) {
                    vec2 q = p - uCurrents[i].xy;
                    float d = length(q);
                    float r = uCurrents[i].z;
                    float a = atan(q.y, q.x);
                    float sp = 0.5 + 0.5 * sin(a * 3.0 + d * 2.2 - uTime * 3.0);
                    float k = uCurrents[i].w * smoothstep(r, r * 0.2, d);
                    c = mix(c, vec3(0.0, 0.004, 0.012), k * 0.85);
                    c += vec3(0.05, 0.12, 0.16) * k * sp * 0.35;
                }
                // the crisis: harsh open light, UV flashes
                c += vec3(0.35, 0.5, 0.62) * uBright * (0.5 + 0.3 * w2);
                c += vec3(0.35, 0.15, 0.6) * uUV * 0.5;
                // the edge of the playable sea fades into the haze
                float e = smoothstep(uRadius - 3.0, uRadius + 4.0, length(p));
                float dist = length(vPos - uCam);
                vec3 haze = mix(vec3(0.45, 0.55, 0.65), vec3(0.5, 0.24, 0.08), uHaze);
                c = mix(c, c * 0.35, e);
                c = mix(c, haze, smoothstep(40.0, 150.0, dist));
                gl_FragColor = vec4(c, uOpacity);
            }`,
    }));
    const water = new THREE.Mesh(a.track(new THREE.PlaneGeometry(400, 400, 1, 1)), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.renderOrder = 1;
    scene.add(water);

    // light shafts through the haze
    const shaftMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float uK; void main(){ float k = pow(1.0 - vUv.y, 1.4) * 0.3; gl_FragColor = vec4(vec3(1.0, 0.75, 0.42) * k * uK, 1.0); }',
    }));
    const shaftGeo = a.track(new THREE.CylinderGeometry(0.55, 1, 1, 32, 1, true));
    shaftGeo.translate(0, 0.5, 0);
    const shafts = Array.from({ length: 4 }, () => {
        const m = new THREE.Mesh(shaftGeo, shaftMat.clone());
        a.trackMaterial(m.material);
        scene.add(m);
        return m;
    });

    // ---------- the colony ----------
    const cellGeo = a.track(new THREE.IcosahedronGeometry(0.2, 1));
    const cellMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x6ff2c0), emissive: lin(0x1c9e74), emissiveIntensity: 1.2, roughness: 0.5 }));
    const cells = new THREE.InstancedMesh(cellGeo, cellMat, MAX_CELLS);
    cells.count = 6;
    scene.add(cells);
    const offsets = [];
    for (let i = 0; i < MAX_CELLS; i++) {
        const r = 0.24 * Math.sqrt(i + 0.5), t = i * 2.39996;
        offsets.push([Math.cos(t) * r, Math.sin(i * 1.7) * 0.08 * Math.sqrt(i * 0.2), Math.sin(t) * r, 0.75 + ((i * 37) % 10) / 20, i * 0.61]);
    }
    const halo = glow(a, tex, 0x3cf0b0, 3);
    scene.add(halo);
    const colonyLight = new THREE.PointLight(lin(0x55ffc8), 1.2, 7, 2);
    scene.add(colonyLight);

    scene.add(new THREE.AmbientLight(lin(0x403020), 0.6));
    const sun = new THREE.DirectionalLight(lin(0xffc488), 0.6);
    sun.position.set(-10, 30, -20);
    scene.add(sun);

    const sparks = createSparks(a, tex);
    scene.add(sparks.points);

    const cam = createFollowCam(camera);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    let colonyY = 0;

    const focus = new THREE.Vector3();
    return {
        forward: { x: 0, z: -1 },
        focus,
        event(e, sim) {
            const c = sim.colony;
            if (e.type === 'divide') sparks.burst(c.x, colonyY + 0.3, c.z, 14, 0x9dffd8, 2.5, 0.6, 1);
            else if (e.type === 'burn') { sparks.burst(c.x, colonyY + 0.3, c.z, 8, 0xffa060, 3, 0.5, 2); cam.shake(0.18); }
            else if (e.type === 'uv') cam.shake(0.35);
            else if (e.type === 'sink') sparks.burst(c.x, colonyY, c.z, 5, 0x2d6a8a, 1.5, 0.8, -1);
        },
        update(sim, dt, time) {
            const c = sim.colony;
            const crisis = sim.phase !== 'flourish';
            skyU.uTime.value = time;
            skyU.uHaze.value = sim.haze;
            skyU.uUV.value = sim.uv;
            skyU.uWarn.value = sim.uvWarn;
            waterU.uTime.value = time;
            waterU.uHaze.value = sim.haze;
            waterU.uUV.value = sim.uv;
            waterU.uBright.value += ((crisis ? (1 - sim.haze) * 0.9 : 0) - waterU.uBright.value) * Math.min(1, dt * 2);
            waterU.uOpacity.value += ((crisis ? 0.62 : 0.97) - waterU.uOpacity.value) * Math.min(1, dt * 2);
            waterU.uCam.value.copy(camera.position);
            sim.patches.forEach((p, i) => {
                const f = Math.max(0, Math.min(1, p.age / 2, (p.life - p.age) / 2.5));
                const k = crisis ? 0 : p.strength * f;
                patchU[i].set(p.x, p.z, p.r, k);
                const s = shafts[i];
                s.visible = k > 0.01;
                s.position.set(p.x, 0, p.z);
                s.scale.set(p.r * 0.85, 45, p.r * 0.85);
                s.material.uniforms.uK.value = k;
            });
            sim.currents.forEach((cu, i) => {
                const f = Math.max(0, Math.min(1, cu.age / 2.5, (cu.life - cu.age) / 2));
                currU[i].set(cu.x, cu.z, cu.r, crisis ? 0 : f);
            });
            // the colony: one sphere per cell, breathing, tinted by light
            colonyY = -c.depth * 4.5 + 0.05;
            const n = Math.min(MAX_CELLS, Math.max(1, Math.round(c.cells)));
            cells.count = n;
            for (let i = 0; i < n; i++) {
                const o = offsets[i];
                const b = 1 + 0.08 * Math.sin(time * 2.2 + o[4]);
                v.set(c.x + o[0] * 1.0, colonyY + o[1] + 0.04 * Math.sin(time * 1.4 + o[4]), c.z + o[2]);
                sc.setScalar(o[3] * b * (i === n - 1 ? Math.min(1, (c.cells - n + 1)) : 1));
                m4.compose(v, q, sc);
                cells.setMatrixAt(i, m4);
            }
            cells.instanceMatrix.needsUpdate = true;
            const lightK = crisis ? 1 : 0.4 + c.light * 0.9;
            cellMat.emissiveIntensity = 0.5 + lightK * 0.9 - c.depth * 0.5;
            cellMat.color.copy(lin(0x6ff2c0)).multiplyScalar(1 - c.inCurrent * 0.5);
            const size = 0.9 + 0.3 * Math.sqrt(n);
            halo.position.set(c.x, colonyY + 0.1, c.z);
            halo.scale.set(size * 2.2, size * 2.2, 1);
            halo.material.opacity = 0.35 + 0.35 * lightK;
            colonyLight.position.set(c.x, colonyY + 1.2, c.z);
            focus.set(c.x, colonyY, c.z);
            sparks.update(dt, -2);
            // low oblique camera, a little lower and closer in the crisis
            want.set(c.x, (crisis ? 4.8 : 5.4) + 0.03 * n, c.z + 10 + 0.03 * n);
            look.set(c.x, colonyY * 0.5, c.z - 5);
            cam.update(dt, want, look, 3);
        },
    };
}
