// Six Days, day 1: effects (three.js). Falling debris with its warning
// (a glow growing through the haze and a marker on the ground), impacts
// (flash, fireball, steam column, shock ring, ejecta), lightning bolts,
// the sonar shell, beacons over revealed vents, the time portal, splashes
// and the puff when life is disturbed. Particle pools are shared.
import * as THREE from 'three';
import { lin, boltGeometry, NOISE_GLSL } from './gfx.js';

export function createFx(a, scene, { smoke, glow, dot, shared, ocean, sky, world, quality }) {
    const group = new THREE.Group();
    scene.add(group);
    const addSprite = (color, size, k = 1) => {
        const m = a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
        const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
    };
    const Q = quality.particles; // particle budget factor

    // ---------- debris ----------
    const markerMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uK: { value: 0 }, uT: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv; uniform float uK, uT;
            void main() {
                float d = length(vUv - 0.5) * 2.0;
                float ring = exp(-(((d - 0.94) * 22.0) * ((d - 0.94) * 22.0)));
                float inner = exp(-(((d - (1.0 - uK) * 0.94) * 18.0) * ((d - (1.0 - uK) * 0.94) * 18.0)));
                float fill = (1.0 - smoothstep(0.0, 1.0, d)) * 0.25 * uK;
                float tick = step(0.5, fract(atan(vUv.y - 0.5, vUv.x - 0.5) * 3.8197 + uT * 0.5)) * exp(-(((d - 0.94) * 10.0) * ((d - 0.94) * 10.0))) * 0.5;
                float a = (ring + inner * 0.9 + fill + tick) * (0.6 + 0.4 * sin(uT * (8.0 + uK * 20.0)));
                gl_FragColor = vec4(vec3(1.0, 0.35, 0.08) * a * 1.6, 1.0);
            }`,
    }));
    const markerGeo = a.track(new THREE.PlaneGeometry(2, 2));
    markerGeo.rotateX(-Math.PI / 2);
    const debris = new Map(); // id -> visual
    function addDebris(d) {
        const m = new THREE.Mesh(markerGeo, markerMat.clone());
        a.trackMaterial(m.material);
        m.scale.setScalar(d.r);
        m.position.set(d.x, d.y + 0.3, d.z);
        m.renderOrder = 3;
        const core = addSprite(0xffd2a0, 3, 2.5);
        const halo = addSprite(0xff7a2a, 14, 1.0);
        halo.material.opacity = 0.0;
        group.add(m, core, halo);
        debris.set(d.id, { m, core, halo, d, trailT: 0 });
    }
    function debrisPos(d, out) {
        // falls from high in the haze along a slanted path
        const k = Math.min(1, d.t / d.warn);
        const h = 260 * (1 - k * k);
        out.set(d.x + Math.cos(d.dir) * h * d.tilt, d.y + h, d.z + Math.sin(d.dir) * h * d.tilt);
        return k;
    }
    const tmpV = new THREE.Vector3();

    // ---------- impacts ----------
    const fireMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uT: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }',
        fragmentShader: /* glsl */ `
            varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uT;
            ${NOISE_GLSL}
            void main() {
                float f = max(dot(normalize(vN), normalize(vV)), 0.0);
                float n = fbm(vP.xy * 2.0 + vP.z + uT * 2.0);
                float heat = clamp(1.0 - uT * 1.4, 0.0, 1.0);
                vec3 c = mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.85, 0.55), heat * f);
                float a = pow(f, 1.5) * (0.5 + n) * heat;
                gl_FragColor = vec4(c * a * 2.0, 1.0);
            }`,
    }));
    const fireGeo = a.track(new THREE.SphereGeometry(1, 32, 16));
    const shockMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv; uniform float uK;
            void main() {
                float d = length(vUv - 0.5) * 2.0;
                float a = exp(-(((d - 0.96) * 30.0) * ((d - 0.96) * 30.0))) + exp(-(((d - 0.9) * 9.0) * ((d - 0.9) * 9.0))) * 0.35;
                gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * a * uK, 1.0);
            }`,
    }));
    const shockGeo = a.track(new THREE.PlaneGeometry(2, 2));
    shockGeo.rotateX(-Math.PI / 2);
    const impacts = [];
    const flash = new THREE.PointLight(lin(0xffb070), 0, 260, 1.6);
    scene.add(flash);
    let flashK = 0;
    function impact(e) {
        const fire = new THREE.Mesh(fireGeo, fireMat.clone());
        a.trackMaterial(fire.material);
        fire.position.set(e.x, e.y + 2, e.z);
        const ring = new THREE.Mesh(shockGeo, shockMat.clone());
        a.trackMaterial(ring.material);
        ring.position.set(e.x, e.y + 0.6, e.z);
        const big = addSprite(0xfff0d0, 60, 3);
        big.position.set(e.x, e.y + 6, e.z);
        group.add(fire, ring, big);
        impacts.push({ fire, ring, big, t: 0, e });
        flash.position.set(e.x, e.y + 12, e.z);
        flashK = 1;
        shared.uFlash.value.set(e.x, e.y + 20, e.z, 3);
        shared.uFlashCol.value.copy(lin(0xffa860));
        if (e.y <= 0.5) ocean.addRing(e.x, e.z, 1);
        sky.glow(e.x - shared.cam.x, e.z - shared.cam.z, 1.2);
        // steam column and ejecta
        const n = Math.round(60 * Q);
        for (let i = 0; i < n; i++) {
            const an = Math.random() * 6.283, r = Math.random() * e.r * 0.4;
            smoke.emit({ x: e.x + Math.cos(an) * r, y: e.y + 1, z: e.z + Math.sin(an) * r, vx: Math.cos(an) * 6, vz: Math.sin(an) * 6, vy: 14 + Math.random() * 22, life: 4 + Math.random() * 4, size: 7 + Math.random() * 7, grow: 2.2, color: e.y <= 0.5 ? 0xb8b4ae : 0x5a5450, alpha: 0.55, drag: 0.6, lift: -1.5 });
        }
        for (let i = 0; i < Math.round(70 * Q); i++) {
            const an = Math.random() * 6.283, sp = 10 + Math.random() * 26;
            glow.emit({ x: e.x, y: e.y + 1, z: e.z, vx: Math.cos(an) * sp * 0.6, vz: Math.sin(an) * sp * 0.6, vy: 8 + Math.random() * 24, life: 1 + Math.random() * 1.4, size: 0.8 + Math.random() * 1.2, color: Math.random() < 0.5 ? 0xffa040 : 0xffe0a0, alpha: 1, drag: 0.4, lift: -18 });
        }
    }

    // ---------- lightning ----------
    const boltMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 1 } },
        vertexShader: 'attribute float edge; varying float vE; void main(){ vE = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying float vE; uniform float uK; void main(){ float c = 1.0 - abs(vE * 2.0 - 1.0); gl_FragColor = vec4(vec3(0.8, 0.85, 1.0) * pow(c, 0.6) * 3.0 * uK, 1.0); }',
    }));
    const bolts = [];
    const warnings = [];
    function lightning(e) {
        const geo = boltGeometry(a, e.x, e.z, e.from ?? 95, e.y, Math.random);
        const m = new THREE.Mesh(geo, boltMat.clone());
        a.trackMaterial(m.material);
        m.frustumCulled = false;
        group.add(m);
        const spot = addSprite(0xc8d4ff, 20, 2);
        spot.position.set(e.x, e.y + 1, e.z);
        group.add(spot);
        bolts.push({ m, spot, t: 0 });
        shared.uFlash.value.set(e.x, Math.min(60, e.from ?? 60), e.z, 4);
        shared.uFlashCol.value.copy(lin(0xc0ccff));
        const d = new THREE.Vector3(e.x - shared.cam.x, 70 - shared.cam.y, e.z - shared.cam.z).normalize();
        sky.uniforms.uFlash.value.set(d.x, d.y, d.z, 1.4);
    }
    function lightningWarn(e) {
        const s = addSprite(0xa8b8ff, 40, 0.6);
        s.position.set(e.x, e.from ?? 80, e.z);
        group.add(s);
        warnings.push({ s, t: 0 });
    }

    // ---------- sonar ----------
    const sonarMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec3 vN; varying vec3 vV; uniform float uK; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(0.3, 0.9, 1.0) * pow(f, 3.0) * uK, 1.0); }',
    }));
    const sonar = new THREE.Mesh(a.track(new THREE.SphereGeometry(1, 48, 24)), sonarMat);
    sonar.visible = false;
    group.add(sonar);

    // ---------- beacons over revealed sites ----------
    const beaconMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 1 }, uT: { value: 0 }, uC: { value: new THREE.Color() } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv; uniform float uK, uT; uniform vec3 uC;
            void main() {
                float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
                float up = pow(1.0 - vUv.y, 1.5);
                float bands = 0.6 + 0.4 * sin(vUv.y * 40.0 - uT * 6.0);
                gl_FragColor = vec4(uC * pow(across, 3.0) * up * bands * uK * 1.4, 1.0);
            }`,
    }));
    const beaconGeo = a.track(new THREE.CylinderGeometry(1.2, 1.2, 40, 16, 1, true));
    beaconGeo.translate(0, 20, 0);
    const beacons = new Map();
    function beaconFor(site) {
        let b = beacons.get(site.id);
        if (!b) {
            const m = new THREE.Mesh(beaconGeo, beaconMat.clone());
            a.trackMaterial(m.material);
            m.material.uniforms.uC.value.copy(lin(site.color));
            m.position.set(site.x, site.y, site.z);
            m.frustumCulled = false;
            const g = addSprite(site.color, site.r * 4, 1.2);
            g.position.set(site.x, Math.max(site.y + 1, 0.5), site.z);
            group.add(m, g);
            b = { m, g };
            beacons.set(site.id, b);
        }
        return b;
    }

    // ---------- portal ----------
    let portal = null;
    function makePortal(p) {
        const g = new THREE.Group();
        g.position.set(p.x, p.y, p.z);
        const ringM = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x7ff6ff).multiplyScalar(2), toneMapped: false }));
        const ring = new THREE.Mesh(a.track(new THREE.TorusGeometry(6.2, 0.28, 16, 96)), ringM);
        const ring2 = new THREE.Mesh(a.track(new THREE.TorusGeometry(6.9, 0.08, 8, 96)), ringM);
        const discM = a.trackMaterial(new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            uniforms: { uT: { value: 0 } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
            fragmentShader: /* glsl */ `
                varying vec2 vUv; uniform float uT;
                ${NOISE_GLSL}
                void main() {
                    vec2 p = vUv - 0.5; float d = length(p) * 2.0;
                    float an = atan(p.y, p.x);
                    float sw = fbm(vec2(an * 2.0 + d * 6.0 - uT * 2.5, d * 3.0 - uT));
                    float core = exp(-d * d * 3.0);
                    vec3 c = mix(vec3(0.2, 0.5, 1.0), vec3(0.6, 1.0, 1.0), sw) * (sw * 1.4 + core * 1.6);
                    c += vec3(1.0, 0.85, 1.0) * pow(core, 4.0) * 2.0;
                    gl_FragColor = vec4(c * (1.0 - smoothstep(0.85, 1.0, d)), 1.0);
                }`,
        }));
        const disc = new THREE.Mesh(a.track(new THREE.CircleGeometry(6.2, 64)), discM);
        const beam = new THREE.Mesh(beaconGeo, beaconMat.clone());
        a.trackMaterial(beam.material);
        beam.material.uniforms.uC.value.copy(lin(0x7ff6ff));
        beam.scale.set(1.6, 4, 1.6);
        beam.position.y = -p.y;
        const light = new THREE.PointLight(lin(0x7fe6ff), 3, 120, 1.5);
        const halo = addSprite(0x7ff6ff, 40, 1);
        g.add(ring, ring2, disc, beam, light, halo);
        group.add(g);
        portal = { g, ring, ring2, disc, discM, beam, t: 0, src: p };
    }

    // ---------- disturbance and splashes ----------
    function puff(e) {
        for (let i = 0; i < Math.round(30 * Q); i++) {
            const an = Math.random() * 6.283;
            smoke.emit({ x: e.x + Math.cos(an) * 2, y: e.y + 0.5, z: e.z + Math.sin(an) * 2, vx: Math.cos(an) * 3, vz: Math.sin(an) * 3, vy: 1.5 + Math.random() * 2, life: 2 + Math.random(), size: 2.5, grow: 1.5, color: 0x6b5a4a, alpha: 0.6, drag: 1.2 });
        }
        for (let i = 0; i < 20; i++) glow.emit({ x: e.x, y: e.y + 0.5, z: e.z, vx: (Math.random() - 0.5) * 6, vz: (Math.random() - 0.5) * 6, vy: Math.random() * 4, life: 0.8, size: 0.6, color: 0xff5050, alpha: 1, drag: 1 });
    }
    function splash(e) {
        for (let i = 0; i < Math.round(40 * Q); i++) {
            const an = Math.random() * 6.283, sp = 2 + Math.random() * 5;
            smoke.emit({ x: e.x, y: 0.3, z: e.z, vx: Math.cos(an) * sp, vz: Math.sin(an) * sp, vy: 4 + Math.random() * 6, life: 0.8 + Math.random() * 0.6, size: 1.2, grow: 1.2, color: 0xd8e4ea, alpha: 0.7, drag: 0.8, lift: -12 });
        }
    }

    // ---------- steady emitters: vent smoke, pool steam, plumes ----------
    let emitAcc = 0;
    function emitters(dt, sources, camPos) {
        emitAcc += dt;
        if (emitAcc < 0.06) return;
        const step = emitAcc; emitAcc = 0;
        for (const s of sources) {
            const d = Math.hypot(s.x - camPos.x, s.z - camPos.z);
            if (d > 220) continue;
            const rate = (s.rate ?? 6) * step * Q * (d > 120 ? 0.4 : 1);
            for (let k = 0; k < rate; k++) {
                if (s.kind === 'steam') {
                    const an = Math.random() * 6.283, r = Math.random() * (s.r || 2);
                    smoke.emit({ x: s.x + Math.cos(an) * r, y: s.y, z: s.z + Math.sin(an) * r, vx: (Math.random() - 0.5) * 0.6 + (s.wx || 0), vz: (Math.random() - 0.5) * 0.6 + (s.wz || 0), vy: 1.4 + Math.random() * 1.6, life: 3 + Math.random() * 2.5, size: 2 + Math.random() * 2, grow: 2.4, color: s.color || 0xc9c5bf, alpha: s.alpha || 0.32, drag: 0.3, lift: 0.3 });
                } else if (s.kind === 'smoke') {
                    smoke.emit({ x: s.x + (Math.random() - 0.5) * 0.5, y: s.y, z: s.z + (Math.random() - 0.5) * 0.5, vx: (Math.random() - 0.5) * 0.4, vz: (Math.random() - 0.5) * 0.4, vy: 2.5 + Math.random() * 1.5, life: 3 + Math.random() * 2, size: 1.0 + Math.random() * 0.6, grow: 3, color: s.color || 0x1c1a19, alpha: s.alpha || 0.6, drag: 0.2, lift: 0.4 });
                } else if (s.kind === 'ash') {
                    smoke.emit({ x: s.x + (Math.random() - 0.5) * 6, y: s.y, z: s.z + (Math.random() - 0.5) * 6, vx: 1.5 + Math.random(), vz: 0.8 + Math.random() * 0.5, vy: 5 + Math.random() * 3, life: 9 + Math.random() * 4, size: 10 + Math.random() * 6, grow: 2.5, color: 0x2a2624, alpha: 0.5, drag: 0.15, lift: 0.1 });
                    if (Math.random() < 0.3) glow.emit({ x: s.x + (Math.random() - 0.5) * 4, y: s.y, z: s.z + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, vy: 6 + Math.random() * 6, life: 1.4, size: 0.7, color: 0xff7a20, alpha: 1, drag: 0.4, lift: -6 });
                }
            }
        }
    }

    return {
        group,
        event(e, sim) {
            switch (e.type) {
                case 'debrisWarn': { const d = sim.debris.find((q) => q.id === e.id); if (d) addDebris(d); break; }
                case 'impact': impact(e); break;
                case 'lightning': lightning(e); break;
                case 'lightningWarn': lightningWarn(e); break;
                case 'disturb': puff(e); break;
                case 'splash': splash(e); break;
                case 'phase':
                    // a day may open more than one portal (a time jump, then the last)
                    if (sim.portal && portal && portal.src !== sim.portal) { group.remove(portal.g); portal = null; }
                    if (sim.portal && !portal) makePortal(sim.portal);
                    break;
                default: break;
            }
        },
        update(dt, t, sim, camPos, sources) {
            // debris falling with its trail; markers on the ground
            for (const [id, v] of debris) {
                const d = sim.debris.find((q) => q.id === id);
                if (!d) { group.remove(v.m, v.core, v.halo); debris.delete(id); continue; }
                const k = debrisPos(d, tmpV);
                v.core.position.copy(tmpV);
                v.halo.position.copy(tmpV);
                const grow = 0.3 + k * k * 1.2;
                v.core.scale.setScalar(3 + 5 * k);
                v.halo.scale.setScalar(18 + 40 * k * k);
                v.halo.material.opacity = 0.25 + 0.5 * k;
                v.m.material.uniforms.uK.value = k;
                v.m.material.uniforms.uT.value = t;
                v.trailT += dt;
                if (v.trailT > 0.05) {
                    v.trailT = 0;
                    smoke.emit({ x: tmpV.x, y: tmpV.y, z: tmpV.z, vy: 2, life: 2.2 * Q + 0.6, size: 3 + 4 * grow, grow: 1.5, color: 0x3a302a, alpha: 0.5, drag: 0.4 });
                    glow.emit({ x: tmpV.x, y: tmpV.y, z: tmpV.z, life: 0.5, size: 2.5 + 2 * k, color: 0xff8a3a, alpha: 0.8 });
                }
            }
            for (let i = impacts.length - 1; i >= 0; i--) {
                const im = impacts[i];
                im.t += dt;
                const s = 2 + im.t * 26;
                im.fire.scale.setScalar(Math.min(im.e.r * 1.1, s));
                im.fire.material.uniforms.uT.value = im.t;
                const R = im.t * 36;
                im.ring.scale.setScalar(Math.max(1, R));
                im.ring.material.uniforms.uK.value = Math.max(0, 1 - R / 85) * (im.e.ringK ?? 1);
                im.big.material.opacity = Math.max(0, 1 - im.t * 2.5) * (im.e.flashK ?? 1);
                im.big.scale.setScalar(60 + im.t * 80);
                if (im.t > 2.6) { group.remove(im.fire, im.ring, im.big); impacts.splice(i, 1); }
            }
            flashK = Math.max(0, flashK - dt * 2.2);
            flash.intensity = flashK * 14;
            for (let i = bolts.length - 1; i >= 0; i--) {
                const b = bolts[i];
                b.t += dt;
                const k = b.t < 0.25 ? (Math.sin(b.t * 90) > -0.3 ? 1 : 0.2) : Math.max(0, 1 - (b.t - 0.25) * 5);
                b.m.material.uniforms.uK.value = k;
                b.spot.material.opacity = k;
                if (b.t > 0.5) { group.remove(b.m, b.spot); b.m.geometry.dispose(); bolts.splice(i, 1); }
            }
            for (let i = warnings.length - 1; i >= 0; i--) {
                const w = warnings[i];
                w.t += dt;
                w.s.material.opacity = (0.4 + 0.6 * Math.random()) * Math.min(1, w.t * 2);
                if (w.t > 0.95) { group.remove(w.s); warnings.splice(i, 1); }
            }
            // sonar shell
            const c = sim.craft;
            if (c.sonarT >= 0) {
                const R = c.sonarT * 70;
                sonar.visible = true;
                sonar.position.set(c.sonarX, c.y, c.sonarZ);
                sonar.scale.setScalar(Math.max(1, R));
                sonarMat.uniforms.uK.value = Math.max(0, 1 - R / 100) * 1.2;
                ocean.uniforms.uSonar.value.set(c.sonarX, c.sonarZ, R, Math.max(0, 1 - R / 105));
            } else { sonar.visible = false; ocean.uniforms.uSonar.value.w = 0; }
            // beacons over revealed sites
            beaconMat.uniforms.uT.value = t;
            for (const s of sim.sites) {
                if (!s.reveal && !beacons.has(s.id)) continue;
                const b = beaconFor(s);
                const recorded = sim.entry && sim.entry(s.id);
                const k = Math.min(1, (s.reveal || 0) / 1.5) * (recorded ? 0.35 : 1);
                b.m.material.uniforms.uK.value = k;
                b.m.material.uniforms.uT.value = t;
                b.g.material.opacity = k * (0.6 + 0.4 * Math.sin(t * 5));
                b.m.visible = b.g.visible = k > 0.01;
            }
            // portal (gone once flown through, on days with a time jump)
            if (portal && !sim.portal && sim.jumpT != null && sim.phase !== 'outcome') { group.remove(portal.g); portal = null; }
            if (portal) {
                portal.t += dt;
                const open = Math.min(1, portal.t / 1.5);
                portal.g.scale.setScalar(open);
                portal.g.lookAt(camPos.x, portal.g.position.y, camPos.z);
                portal.ring.rotation.z += dt * 0.6;
                portal.ring2.rotation.z -= dt * 0.9;
                portal.discM.uniforms.uT.value = t;
                portal.beam.material.uniforms.uT.value = t;
                portal.beam.material.uniforms.uK.value = 0.8;
            }
            const f = shared.uFlash.value;
            if (f.w > 0) f.w = Math.max(0, f.w - dt * 7);
            const sf = sky.uniforms.uFlash.value;
            if (sf.w > 0) sf.w = Math.max(0, sf.w - dt * 4);
            emitters(dt, sources, camPos);
        },
    };
}
