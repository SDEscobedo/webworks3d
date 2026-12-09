// Day 5 view: a Mesozoic sea with fish swarms (instanced), a marine reptile,
// the great sea monsters, a cliff coast to the west; then a pterosaur over
// the same sea with updrafts; then the asteroid: a flash on the eastern
// horizon, a burning front sweeping west, falling debris, and a shelter
// under the cliffs marked only by a darker overhang and circling birds.
// The camera looks west, toward the coast; during the warning it turns to
// look back at the flash for a moment.
import * as THREE from 'three';
import { DAY5 } from './day5.js';
import { lin, dotTexture, glow, createSparks, skyDome, createFollowCam, NOISE2 } from './viewkit.js';

const FISH = DAY5.schools * DAY5.fishPerSchool;
const H_AIR = 7; // world height of the pterosaur at h = 1

export function createDay5View(a, scene, camera, sim) {
    const tex = dotTexture(a);
    const C = DAY5;

    // ---------- sky: day, then fire ----------
    const skyU = { uFire: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 } };
    scene.add(skyDome(a, /* glsl */ `
        uniform float uFire, uFlash, uTime;
        void main() {
            float y = max(vDir.y, 0.0);
            vec3 day = mix(vec3(0.72, 0.82, 0.88), vec3(0.22, 0.45, 0.78), pow(y, 0.55));
            float cl = smoothstep(0.55, 0.8, fbm2(vDir.xz / (0.2 + y) * 1.5 + uTime * 0.01));
            day = mix(day, vec3(0.95), cl * 0.5 * (1.0 - y));
            // the impact glow sits on the eastern horizon (+x)
            float east = max(vDir.x, 0.0);
            vec3 fire = mix(vec3(0.5, 0.12, 0.04), vec3(0.12, 0.03, 0.03), pow(y, 0.4));
            fire += vec3(1.0, 0.45, 0.1) * pow(east, 3.0) * (1.0 - y) * 1.2;
            fire += vec3(0.25, 0.08, 0.02) * fbm2(vDir.xz * 3.0 + uTime * 0.05);
            vec3 c = mix(day, fire, uFire);
            c += vec3(1.0, 0.95, 0.85) * uFlash * (0.3 + 0.7 * pow(east, 2.0));
            if (vDir.y < 0.0) c *= 0.6;
            gl_FragColor = vec4(c, 1.0);
        }`, skyU));

    // ---------- the sea ----------
    const seaU = { uTime: { value: 0 }, uFire: { value: 0 }, uFrontX: { value: 999 }, uCam: { value: new THREE.Vector3() }, uFlash: { value: 0 } };
    const sea = new THREE.Mesh(a.track(new THREE.PlaneGeometry(600, 600, 1, 1)), a.trackMaterial(new THREE.ShaderMaterial({
        uniforms: seaU,
        vertexShader: 'varying vec3 vPos; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `
            varying vec3 vPos;
            uniform float uTime, uFire, uFrontX, uFlash;
            uniform vec3 uCam;
            ${NOISE2}
            void main() {
                vec2 p = vPos.xz;
                float w = fbm2(p * 0.12 + vec2(uTime * 0.05, uTime * 0.03));
                float s = pow(n2(p * 0.9 + uTime * 0.6), 6.0);
                vec3 c = mix(vec3(0.02, 0.18, 0.26), vec3(0.06, 0.34, 0.42), w) + s * 0.25;
                // shallows near the coast
                c = mix(c, vec3(0.12, 0.42, 0.42), smoothstep(${(C.xCoast + 14).toFixed(1)}, ${(C.xCoast + 1).toFixed(1)}, p.x) * 0.6);
                // the fire: the sky's glow on the water, the front burning behind
                c = mix(c, c * vec3(1.2, 0.55, 0.35) + vec3(0.12, 0.03, 0.0), uFire);
                float behind = smoothstep(uFrontX - 2.0, uFrontX + 6.0, p.x);
                c = mix(c, vec3(0.25, 0.05, 0.02) + vec3(0.6, 0.2, 0.02) * fbm2(p * 0.3 + uTime * 0.5), behind);
                c += vec3(1.0, 0.5, 0.15) * smoothstep(14.0, 0.0, abs(p.x - uFrontX)) * 0.35 * uFire;
                c += uFlash * 0.4;
                float d = length(vPos - uCam);
                vec3 haze = mix(vec3(0.6, 0.72, 0.8), vec3(0.4, 0.12, 0.05), uFire);
                c = mix(c, haze, smoothstep(60.0, 220.0, d));
                gl_FragColor = vec4(c, 1.0);
            }`,
    })));
    sea.rotation.x = -Math.PI / 2;
    scene.add(sea);

    // ---------- the coast: cliffs, the shelter, decoy notches ----------
    const rockMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x8a7560), roughness: 0.95, flatShading: true }));
    const greenMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x3f6a2c), roughness: 1, flatShading: true }));
    const rockCol = rockMat.color.clone(), greenCol = greenMat.color.clone();
    const darkMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x0b0806) }));
    const cliffGeo = a.track(new THREE.BoxGeometry(14, 16, 12));
    const coast = new THREE.Group();
    const sh = sim.shelter;
    for (let z = -C.zHalf - 30; z <= C.zHalf + 30; z += 10) {
        const m = new THREE.Mesh(cliffGeo, rockMat);
        const j = Math.sin(z * 0.37) * 1.4 + Math.cos(z * 0.11) * 1.2;
        m.position.set(C.xCoast - 7 + j * 0.6, 6 + Math.sin(z * 0.23) * 2, z);
        m.rotation.y = Math.sin(z) * 0.15;
        m.scale.y = 1 + 0.25 * Math.sin(z * 0.71);
        coast.add(m);
        const top = new THREE.Mesh(cliffGeo, greenMat);
        top.scale.set(1.02, 0.08, 1.02);
        top.position.set(m.position.x, m.position.y + 8 * m.scale.y, z);
        coast.add(top);
    }
    // conifers on the clifftop
    const treeGeo = a.track(new THREE.ConeGeometry(1.1, 4, 6));
    const treeMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x2d4a22), roughness: 1, flatShading: true }));
    for (let z = -C.zHalf - 20; z <= C.zHalf + 20; z += 3.7) {
        const t = new THREE.Mesh(treeGeo, treeMat);
        t.position.set(C.xCoast - 6 - Math.abs(Math.sin(z * 3.1)) * 5, 15.5 + Math.sin(z * 0.23) * 2, z);
        t.scale.setScalar(0.7 + Math.abs(Math.sin(z * 1.3)) * 0.6);
        coast.add(t);
    }
    // notches in the cliff face: one is the real shelter, under an overhang
    const notchGeo = a.track(new THREE.PlaneGeometry(1, 1));
    const ledgeGeo = a.track(new THREE.BoxGeometry(6, 1.6, 9));
    const notches = [sh.z];
    for (let k = 0; k < 4; k++) {
        const z = -45 + k * 30 + ((sh.z * 7.3 + k * 13) % 9);
        if (Math.abs(z - sh.z) > 12) notches.push(z);
    }
    notches.forEach((z, i) => {
        const real = i === 0;
        const n = new THREE.Mesh(notchGeo, darkMat);
        n.rotation.y = Math.PI / 2;
        n.position.set(C.xCoast + 0.05, real ? 2.6 : 2.4 + (i % 2) * 0.8, z);
        n.scale.set(real ? 6 : 4 + (i % 3), real ? 4.2 : 3 + (i % 2), 1);
        coast.add(n);
        if (real) {
            const ledge = new THREE.Mesh(ledgeGeo, rockMat);
            ledge.position.set(C.xCoast + 1.4, 5.9, z);
            coast.add(ledge);
        }
    });
    scene.add(coast);
    // birds circling over the shelter: the subtle cue
    const birdGeo = a.track(new THREE.BufferGeometry());
    birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.15, 0, 0, -0.2, 0.5, 0, 0.15, 0, 0.05, -0.05], 3));
    birdGeo.setIndex([0, 3, 1, 1, 3, 2]);
    birdGeo.computeVertexNormals();
    const birdMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x2a2420), side: THREE.DoubleSide }));
    const birds = Array.from({ length: 4 }, () => { const b = new THREE.Mesh(birdGeo, birdMat); b.scale.setScalar(1.4); scene.add(b); return b; });

    // ---------- lights ----------
    const hemi = new THREE.HemisphereLight(lin(0xcfe8ff), lin(0x1a3a44), 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(lin(0xfff1d6), 1.1);
    sun.position.set(30, 50, 20);
    scene.add(sun);
    const fireLight = new THREE.DirectionalLight(lin(0xff6a20), 0);
    fireLight.position.set(80, 30, 0);
    scene.add(fireLight);

    // ---------- fish swarms ----------
    const fishGeo = a.track(new THREE.ConeGeometry(0.26, 1.0, 4));
    fishGeo.rotateZ(-Math.PI / 2); // nose along +x
    const fishMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0xcfe6f2), metalness: 0.4, roughness: 0.35, emissive: lin(0x1d4a5a), emissiveIntensity: 0.6 }));
    const fish = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
    fish.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(fish);
    const schoolGlow = sim.schools.map(() => {
        const g = new THREE.Mesh(a.track(new THREE.CircleGeometry(1, 24)), a.trackMaterial(new THREE.MeshBasicMaterial({ map: tex, color: lin(0x9fe8ff), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));
        g.rotation.x = -Math.PI / 2;
        scene.add(g);
        return g;
    });
    const fishOff = Array.from({ length: C.fishPerSchool }, (_, i) => [Math.random() * Math.PI * 2, 0.4 + Math.random(), (Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.8]);

    // ---------- creatures ----------
    const reptMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x3f7fa8), roughness: 0.6, flatShading: true }));
    const bellyMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0xc9d2c0), roughness: 0.7, flatShading: true }));
    const sphereGeo = a.track(new THREE.SphereGeometry(1, 12, 8));
    const finGeo = a.track(new THREE.ConeGeometry(0.5, 1.4, 3));
    function makeSwimmer(mat, scale) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(sphereGeo, mat); body.scale.set(1.5, 0.42, 0.5); g.add(body);
        const head = new THREE.Mesh(sphereGeo, mat); head.scale.set(0.75, 0.24, 0.26); head.position.set(1.65, 0.05, 0); g.add(head);
        const belly = new THREE.Mesh(sphereGeo, bellyMat); belly.scale.set(1.3, 0.25, 0.38); belly.position.y = -0.14; g.add(belly);
        const tail = new THREE.Mesh(finGeo, mat); tail.rotation.z = Math.PI / 2; tail.scale.set(0.6, 1.1, 0.25); tail.position.set(-1.9, 0, 0); g.add(tail);
        const fl = [];
        for (const [x, z] of [[0.6, 0.5], [0.6, -0.5], [-0.7, 0.42], [-0.7, -0.42]]) {
            const f = new THREE.Mesh(finGeo, mat); f.scale.set(0.35, 0.7, 0.12); f.position.set(x, -0.1, z); f.rotation.x = Math.sign(z) * 1.3; g.add(f); fl.push(f);
        }
        g.scale.setScalar(scale);
        g.userData = { tail, fl };
        return g;
    }
    const reptile = makeSwimmer(reptMat, 1.35);
    scene.add(reptile);
    const monMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x1d2a26), roughness: 0.5, flatShading: true, emissive: lin(0x150404) }));
    const monsters = sim.predators.map(() => {
        const m = makeSwimmer(monMat, 3);
        const eye = glow(a, tex, 0xff4030, 0.5);
        eye.position.set(1.9, 0.12, 0.18);
        m.add(eye);
        scene.add(m);
        return m;
    });
    // monster shadows: dark ellipses that read from above
    const shadowMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    const pShadowMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: 0x000000, map: tex, transparent: true, opacity: 0.45, depthWrite: false }));
    const shadowGeo = a.track(new THREE.CircleGeometry(1, 20));
    shadowGeo.rotateX(-Math.PI / 2);
    const monShadows = monsters.map(() => { const s = new THREE.Mesh(shadowGeo, shadowMat); s.scale.set(6, 1, 2.4); scene.add(s); return s; });

    // the pterosaur
    const ptero = new THREE.Group();
    const pMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x8a5a3a), roughness: 0.7, flatShading: true, side: THREE.DoubleSide }));
    const wingMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0xc79a6c), roughness: 0.8, flatShading: true, side: THREE.DoubleSide }));
    const pBody = new THREE.Mesh(sphereGeo, pMat); pBody.scale.set(0.7, 0.22, 0.22); ptero.add(pBody);
    const pHead = new THREE.Mesh(finGeo, pMat); pHead.rotation.z = -Math.PI / 2; pHead.scale.set(0.35, 1.3, 0.2); pHead.position.set(1.1, 0.12, 0); ptero.add(pHead);
    const crest = new THREE.Mesh(finGeo, pMat); crest.rotation.z = Math.PI * 0.7; crest.scale.set(0.15, 0.8, 0.08); crest.position.set(0.85, 0.35, 0); ptero.add(crest);
    const wingGeo = a.track(new THREE.BufferGeometry());
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0.35, 0, 0, -0.45, 0, 0, -0.1, 0, 2.6, 0.2, 0, 1.4], 3));
    wingGeo.setIndex([0, 1, 3, 1, 2, 3]);
    wingGeo.computeVertexNormals();
    const wingL = new THREE.Mesh(wingGeo, wingMat), wingR = new THREE.Mesh(wingGeo, wingMat);
    wingR.scale.z = -1;
    ptero.add(wingL, wingR);
    ptero.scale.setScalar(1.3);
    ptero.visible = false;
    scene.add(ptero);
    const playerShadow = new THREE.Mesh(shadowGeo, pShadowMat);
    scene.add(playerShadow);

    // updrafts: rising specks
    const UP_N = 60;
    const upPos = new Float32Array(sim.updrafts.length * UP_N * 3);
    const upGeo = a.track(new THREE.BufferGeometry());
    upGeo.setAttribute('position', new THREE.BufferAttribute(upPos, 3).setUsage(THREE.DynamicDrawUsage));
    const upPts = new THREE.Points(upGeo, a.trackMaterial(new THREE.PointsMaterial({ size: 0.5, map: tex, color: lin(0xf4f8ff), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
    upPts.frustumCulled = false;
    upPts.visible = false;
    scene.add(upPts);
    const upSeed = Array.from({ length: UP_N }, () => [Math.random() * Math.PI * 2, Math.random(), Math.random()]);

    // ---------- the crisis ----------
    const frontU = { uTime: { value: 0 }, uK: { value: 0 } };
    const front = new THREE.Mesh(a.track(new THREE.PlaneGeometry(1, 1, 1, 1)), a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: frontU,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv;
            uniform float uTime, uK;
            ${NOISE2}
            void main() {
                float n = fbm2(vec2(vUv.x * 30.0, vUv.y * 6.0 - uTime * 1.5));
                float k = pow(1.0 - vUv.y, 1.3) * (0.5 + 0.8 * n);
                vec3 c = mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.85, 0.4), n * (1.0 - vUv.y));
                gl_FragColor = vec4(c * k * uK, 1.0);
            }`,
    })));
    front.rotation.y = Math.PI / 2;
    front.scale.set(400, 34, 1);
    front.visible = false;
    scene.add(front);
    const flash = glow(a, tex, 0xfff2d0, 120);
    flash.visible = false;
    scene.add(flash);
    // debris: a fireball falling onto a red ring
    const ringGeo = a.track(new THREE.RingGeometry(0.85, 1, 32));
    ringGeo.rotateX(-Math.PI / 2);
    const debrisPool = Array.from({ length: 24 }, () => {
        const ring = new THREE.Mesh(ringGeo, a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0xff5030), transparent: true, opacity: 0.8, depthWrite: false })));
        const ball = glow(a, tex, 0xffa040, 3);
        ring.visible = ball.visible = false;
        scene.add(ring, ball);
        return { ring, ball };
    });

    const sparks = createSparks(a, tex, 800);
    scene.add(sparks.points);

    const cam = createFollowCam(camera);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const fwd = { x: -1, z: 0 };
    let yaw = Math.PI; // the camera's facing: PI = west (-x)
    let flashK = 0;

    function playerY(me) { return sim.stage === 'sea' ? 0.05 : 0.5 + me.h * H_AIR; }

    const focus = new THREE.Vector3();
    return {
        forward: fwd,
        focus,
        event(e) {
            const me = sim.player, y = playerY(me);
            switch (e.type) {
                case 'bite': sparks.burst(e.x, 0.3, e.z, 18, 0xdff6ff, 4, 0.5, 2); break;
                case 'eat': case 'catch': sparks.burst(e.x, 0.3, e.z, 5, 0xdff6ff, 2.5, 0.4, 1.5); break;
                case 'dash': sparks.burst(me.x, 0.1, me.z, 10, 0xbfe8ff, 3, 0.4, 1); break;
                case 'hit': sparks.burst(me.x, 0.4, me.z, 20, 0xff6050, 5, 0.6, 2); cam.shake(0.6); break;
                case 'splash': sparks.burst(me.x, 0.1, me.z, 8, 0xbfe8ff, 3, 0.5, 2); break;
                case 'toAir': sparks.burst(me.x, 0.2, me.z, 40, 0xe8f6ff, 6, 1, 3); break;
                case 'impact': flashK = 1; cam.shake(0.5); break;
                case 'front': cam.shake(0.4); break;
                case 'debris': sparks.burst(e.x, 0.3, e.z, e.hit ? 30 : 16, 0xff8a30, 6, 0.8, 4); cam.shake(e.hit ? 0.7 : 0.15); break;
                case 'burn': sparks.burst(me.x, y, me.z, 6, 0xff7020, 3, 0.4, 2); cam.shake(0.2); break;
                case 'shelter': sparks.burst(me.x, y, me.z, 12, 0xfff0c0, 2, 0.6, 1); break;
                default: break;
            }
        },
        update(_, dt, time) {
            const me = sim.player;
            const inAir = sim.stage !== 'sea';
            const fire = sim.phase === 'crisis' ? 1 : sim.phase === 'crisisWarning' ? Math.min(1, sim.phaseT / 6) : 0;
            flashK = Math.max(0, flashK - dt * 0.6);
            skyU.uTime.value = time; skyU.uFire.value = fire; skyU.uFlash.value = flashK;
            seaU.uTime.value = time; seaU.uFire.value = fire; seaU.uFlash.value = flashK * 0.5;
            seaU.uFrontX.value = sim.front.active ? sim.front.x : 999;
            seaU.uCam.value.copy(camera.position);
            hemi.intensity = 0.9 - fire * 0.45;
            sun.intensity = 1.1 - fire * 0.8 + flashK;
            fireLight.intensity = fire * 0.9;
            rockMat.color.copy(rockCol).multiplyScalar(1 - 0.55 * fire);
            greenMat.color.copy(greenCol).multiplyScalar(1 - 0.7 * fire);
            scene.background = null;

            // fish
            let n = 0;
            sim.schools.forEach((s, si) => {
                const cnt = Math.round(s.count);
                const gl = schoolGlow[si];
                gl.position.set(s.x, 0.03, s.z);
                gl.scale.setScalar(s.r * 2.2);
                gl.material.opacity = (0.15 + 0.3 * cnt / C.fishPerSchool) * (1 - 0.6 * fire);
                const hd = Math.atan2(s.vz, s.vx);
                for (let i = 0; i < cnt && i < C.fishPerSchool; i++) {
                    const o = fishOff[i];
                    const a2 = o[0] + time * o[3];
                    const r = s.r * o[1] * 0.8;
                    v.set(s.x + Math.cos(a2) * r, -0.25 + o[2] * 0.5, s.z + Math.sin(a2) * r * 0.7);
                    q.setFromAxisAngle(up, -(a2 + Math.PI / 2) * 0.35 - hd * 0.65);
                    sc.setScalar(1);
                    m4.compose(v, q, sc);
                    fish.setMatrixAt(n++, m4);
                }
            });
            fish.count = n;
            fish.instanceMatrix.needsUpdate = true;

            // the reptile, then the pterosaur
            reptile.visible = sim.stage === 'sea' || (sim.stage === 'toAir' && sim.stageT < 0.6);
            ptero.visible = inAir && !reptile.visible;
            const swimK = Math.hypot(me.vx, me.vz);
            if (reptile.visible) {
                reptile.position.set(me.x, -0.1 + Math.sin(time * 3) * 0.05, me.z);
                reptile.rotation.set(0, -me.heading, 0);
                reptile.userData.tail.rotation.x = Math.sin(time * (4 + swimK)) * 0.5;
                reptile.userData.fl.forEach((f, i) => { f.rotation.y = Math.sin(time * 5 + i) * 0.4; });
                reptile.visible = !(me.invuln > 0 && Math.floor(time * 12) % 2);
            }
            if (ptero.visible) {
                const y = playerY(me);
                ptero.position.set(me.x, y, me.z);
                const bank = -Math.max(-0.6, Math.min(0.6, (me.vz * Math.cos(me.heading) - me.vx * Math.sin(me.heading)) * 0.05));
                ptero.rotation.set(bank, -me.heading, 0, 'YXZ');
                const flap = me.inUpdraft || me.sheltered ? 0.15 : Math.sin(time * 7) * 0.55;
                wingL.rotation.x = flap; wingR.rotation.x = -flap;
            }
            playerShadow.position.set(me.x, 0.02, me.z);
            const sy = inAir ? 1.5 - me.h * 0.6 : 0;
            playerShadow.visible = inAir;
            playerShadow.scale.set(sy * 1.3, 1, sy * 0.9);

            sim.predators.forEach((p, i) => {
                const m = monsters[i];
                m.visible = sim.stage === 'sea';
                monShadows[i].visible = m.visible;
                m.position.set(p.x, -0.6, p.z);
                m.rotation.set(0, -p.heading, 0);
                m.userData.tail.rotation.x = Math.sin(time * 3 + i) * 0.4;
                monShadows[i].position.set(p.x, 0.02, p.z);
                monShadows[i].rotation.y = -p.heading;
            });

            // updrafts in the air stage
            upPts.visible = inAir && sim.phase === 'flourish';
            if (upPts.visible) {
                let k = 0;
                for (const u of sim.updrafts) {
                    for (const s of upSeed) {
                        const t = (s[1] + time * 0.15) % 1;
                        const a2 = s[0] + time * 1.2;
                        upPos[k++] = u.x + Math.cos(a2) * u.r * s[2];
                        upPos[k++] = t * 12;
                        upPos[k++] = u.z + Math.sin(a2) * u.r * s[2];
                    }
                }
                upGeo.attributes.position.needsUpdate = true;
            }

            // birds over the shelter
            birds.forEach((b, i) => {
                const a2 = time * 0.7 + i * 1.57;
                b.position.set(sim.shelter.x + 3 + Math.cos(a2) * 4, 19 + Math.sin(time * 1.3 + i) * 0.8, sim.shelter.z + Math.sin(a2) * 4);
                b.rotation.set(0, -a2, Math.sin(time * 8 + i) * 0.3);
            });

            // the crisis
            front.visible = sim.front.active;
            if (front.visible) {
                frontU.uTime.value = time;
                frontU.uK.value = 1;
                front.position.set(sim.front.x, 15, 0);
            }
            flash.visible = flashK > 0.01;
            flash.position.set(320, 20, -40);
            flash.material.opacity = flashK;
            debrisPool.forEach((d, i) => {
                const b = sim.debris[i];
                d.ring.visible = d.ball.visible = !!b && b.t < C.debrisTelegraph;
                if (!d.ring.visible) return;
                const p = b.t / C.debrisTelegraph;
                d.ring.position.set(b.x, 0.05, b.z);
                d.ring.scale.setScalar(C.debrisRadius * (0.5 + 0.5 * p));
                d.ring.material.opacity = 0.35 + 0.55 * p;
                d.ball.position.set(b.x + (1 - p) * 10, 40 * (1 - p) + 0.5, b.z);
            });

            sparks.update(dt, -5);

            // camera: behind and above, facing west; a look back at the flash
            let wantYaw = Math.PI;
            if (sim.phase === 'crisisWarning' && sim.phaseT > 0.2 && sim.phaseT < 4) wantYaw = Math.PI * 2 - 0.25;
            yaw += (wantYaw - yaw) * Math.min(1, dt * 2.2);
            fwd.x = Math.cos(yaw); fwd.z = Math.sin(yaw);
            const y = playerY(me);
            focus.set(me.x, y, me.z);
            const crisisCam = sim.phase === 'crisis' || (sim.phase === 'outcome' && sim.front.active);
            const dist = crisisCam ? 16 : inAir ? 15 : 13;
            const hgt = crisisCam ? 26 : inAir ? 8 + me.h * 3 : 9;
            const ahead = crisisCam ? 4 : 7;
            want.set(me.x - fwd.x * dist, hgt, me.z - fwd.z * dist);
            look.set(me.x + fwd.x * ahead, y * 0.6, me.z + fwd.z * ahead);
            cam.update(dt, want, look, 3.5);
        },
    };
}
