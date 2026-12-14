// Six Days, day 1: the scene of a craft mission (three.js). Builds the sky,
// ocean, islands, life, craft and effects for a level from a "look" (see
// view1.js), drives the chase camera and the viewfinder, and reports screen
// markers for the HUD. The look is live: the level may change its values
// every frame (extra.prepare) and they are pushed to the lights, fog, sky,
// ocean, terrain and life; look.envVersion redraws the environment map.
import * as THREE from 'three';
import { lin, dotTexture, puffTexture, tileFbm, normalMapFrom, createParticles, createEnvRenderer } from './gfx.js';
import { createOcean, heightTexture, MAX_VENTS } from './ocean.js';
import { createTerrain } from './terrainView.js';
import { createSky } from './sky.js';
import { createCraftModel } from './craftModel.js';
import { createLife } from './life.js';
import { createFx } from './fx.js';
import { fwdX, fwdZ } from './craft.js';

export function createFlightView(a, scene, camera, sim, renderer, look, quality, extra = {}) {
    const world = sim.world;
    const allSites = sim.allSites || sim.sites;
    const shared = {
        uLamp: { value: new THREE.Vector4(0, 0, 0, 0) }, uLampDir: { value: new THREE.Vector3(0, -1, 0) },
        uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashCol: { value: new THREE.Color(1, 1, 1) },
        uWaterCol: { value: look.waterFog.clone() }, uAmbK: { value: look.lifeAmb }, uSunDirL: { value: look.sunDir.clone() }, uSunL: { value: look.lifeSun },
        uTime: { value: 0 }, world, cam: new THREE.Vector3(),
    };
    // ---------- environment, light, fog ----------
    const envR = createEnvRenderer(a, renderer);
    let env = envR.render(look.env), envVersion = look.envVersion || 0;
    renderer.toneMappingExposure = look.exposure || 1;
    scene.environment = env;
    scene.background = look.fogColor.clone();
    scene.fog = new THREE.FogExp2(look.fogColor.clone(), look.fogDensity);
    const hemi = new THREE.HemisphereLight(look.hemiSky, look.hemiGround, look.hemiK);
    const key = new THREE.DirectionalLight(look.keyCol, look.keyK);
    key.position.copy(look.sunDir).multiplyScalar(100);
    scene.add(hemi, key, key.target);

    // ---------- textures ----------
    const dot = dotTexture(a);
    const puff = puffTexture(a, 128, 11);
    const waveH = tileFbm(256, 8, 5, 3);
    const waterNormal = normalMapFrom(a, waveH, 256, 6);
    const rockH = tileFbm(256, 16, 5, 9);
    const rockNormal = normalMapFrom(a, rockH, 256, 9, true);
    const heightTex = heightTexture(a, world);

    // ---------- world ----------
    const sky = createSky(a, look);
    scene.add(sky.mesh);
    const terrain = createTerrain(a, world, { sites: allSites.map((s) => ({ ...s, halo: s.where === 'shelf' ? lin(s.kind === 'chimney' ? 0x8a6a4a : 0x6a5a3a) : null })), rockNormal, shared, look, ext: extra.terrain });
    scene.add(terrain.group);
    const ocean = createOcean(a, { heightTex, normalTex: waterNormal, shared, look, ext: extra.ocean });
    scene.add(ocean.group);
    // an open continent has no sea in sight: the water plane would only lie
    // hidden under the land
    if (world.continental) ocean.group.visible = false;
    // life
    const lives = new Map();
    const sources = [];
    const vents = extra.noVents ? [] : allSites.filter((s) => s.set !== 'colony').slice(0, MAX_VENTS);
    // days 3 to 6 draw their own life (extra.ownLife)
    if (!extra.ownLife) allSites.forEach((s) => {
        const l = createLife(a, s, shared);
        scene.add(l.group);
        lives.set(s.id, l);
        if (l.emit.steam) sources.push({ kind: 'steam', ...l.emit.steam, rate: 5 });
        if (l.emit.smoke) {
            if (l.emit.smoke.y < 0) sources.push({ kind: 'smoke', ...l.emit.smoke, rate: l.emit.smoke.faint ? 2 : 5, color: 0x221c18 });
            sources.push({ kind: 'steam', x: s.x, y: 0.4, z: s.z, r: 2.5, rate: look.surfaceSteam ? 4 : 1.5, alpha: 0.22 });
        }
    });
    const setVents = (k) => vents.forEach((s, i) => ocean.setVent(i, s.x, s.z, s.r * 1.4, s.where === 'pool' ? 0 : k, lin(s.color)));
    setVents(look.ventGlow);
    for (const p of sim.plumes) if (p.bare) {
        sources.push({ kind: 'smoke', x: p.x, y: p.y + 0.5, z: p.z, rate: 4, color: 0x1a1614 });
        sources.push({ kind: 'steam', x: p.x, y: 0.4, z: p.z, r: 2.5, rate: 2.5, alpha: 0.28 });
    }
    // the biggest volcano smokes
    const big = world.islands.reduce((m, i) => (i.h > m.h ? i : m), world.islands[0]);
    const ash = { kind: 'ash', x: big.x, y: world.height(big.x, big.z) + 3, z: big.z, rate: 3 * (+look.ash || 0) };
    sources.push(ash);
    const lava = new THREE.PointLight(lin(0xff5a1a), 0, 70, 1.8);
    lava.position.set(big.x, world.height(big.x, big.z) + 6, big.z);
    scene.add(lava);

    // ---------- beacons: vent fields seen from afar ----------
    // A soft column of glowing steam over each site, through the haze; it
    // fades out up close (the life itself is the subject there) and once
    // the site has a good photo.
    const beaconGeo = a.track(new THREE.CylinderGeometry(4, 9, 120, 24, 1, true).translate(0, 60, 0));
    const beacons = allSites.map((s) => {
        const m = a.trackMaterial(new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
            uniforms: { uCol: { value: lin(s.color).multiplyScalar(0.22).add(lin(s.beaconTint ?? look.beaconTint ?? 0xffb070).multiplyScalar(0.14)) }, uK: { value: 0 }, uTime: shared.uTime },
            vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
            fragmentShader: 'uniform vec3 uCol; uniform float uK, uTime; varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(abs(dot(vN, vV)), 1.5); float up = vU.y; float a = pow(rim, 2.0) * pow(1.0 - up, 2.2) * smoothstep(0.0, 0.05, up); float flick = 0.8 + 0.2 * sin(uTime * 2.0 + up * 14.0 - uTime * 3.0); gl_FragColor = vec4(uCol * a * uK * flick, 1.0); }',
        }));
        const mesh = new THREE.Mesh(beaconGeo, m);
        mesh.position.set(s.x, Math.max(s.y, -0.5), s.z);
        mesh.renderOrder = 4;
        scene.add(mesh);
        return { s, mesh, m };
    });

    // ---------- particles ----------
    const smoke = createParticles(a, puff, { max: Math.round(1600 * quality.particles) + 200, kind: 'alpha' });
    const glow = createParticles(a, dot, { max: 700, kind: 'add' });
    scene.add(smoke.points, glow.points);

    // ---------- craft ----------
    const craft = createCraftModel(a, { envMap: env });
    scene.add(craft.group);
    const shadowMat = a.trackMaterial(new THREE.MeshBasicMaterial({ map: dot, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    const shadow = new THREE.Mesh(a.track(new THREE.PlaneGeometry(6, 6)), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = 3;
    scene.add(shadow);

    const fx = createFx(a, scene, { smoke, glow, dot, shared, ocean, sky, world, quality });
    const lvl = extra.create ? extra.create({ a, scene, sim, shared, ocean, sky, smoke, glow, dot, puff, look, quality, sources, lives }) : null;
    const envMats = [];
    craft.group.traverse((o) => { if (o.material && o.material.envMap === env) envMats.push(o.material); });

    // ---------- the live look: push its values to everything ----------
    function syncLook() {
        hemi.color.copy(look.hemiSky); hemi.groundColor.copy(look.hemiGround); hemi.intensity = look.hemiK;
        key.color.copy(look.keyCol); key.intensity = look.keyK;
        key.position.copy(look.sunDir).multiplyScalar(100);
        const su = sky.uniforms;
        su.uTop.value.copy(look.skyTop); su.uHor.value.copy(look.skyHor); su.uLow.value.copy(look.skyLow);
        su.uCloud.value.copy(look.cloud); su.uCloudLit.value.copy(look.cloudLit); su.uCover.value = look.cover;
        su.uSunDir.value.copy(look.sunDir); su.uSunCol.value.copy(look.sunCol); su.uSunDisk.value = look.sunDisk;
        su.uHalo.value = look.halo ?? 0; su.uDiskCol.value.copy(look.diskCol || look.sunCol);
        su.uFogCol.value.copy(look.fogColor); su.uBand.value = look.band ?? 0;
        const ou = ocean.uniforms;
        ou.uDeep.value.copy(look.deep); ou.uShallow.value.copy(look.shallow);
        ou.uSkyHor.value.copy(look.skyHor); ou.uSkyTop.value.copy(look.skyTop);
        ou.uSunDir.value.copy(look.sunDir); ou.uSunCol.value.copy(look.sunCol); ou.uSunK.value = look.sunK;
        ou.uAmb.value = look.amb; ou.uWaveAmp.value = look.waveAmp; ou.uFoamCol.value.copy(look.foam); ou.uUnder.value.copy(look.under);
        terrain.uniforms.uWaterCol.value.copy(look.waterFog); terrain.uniforms.uLava.value = look.lava ?? 1;
        shared.uWaterCol.value.copy(look.waterFog); shared.uAmbK.value = look.lifeAmb;
        shared.uSunDirL.value.copy(look.sunDir); shared.uSunL.value = look.lifeSun;
        setVents(look.ventGlow);
        ash.rate = 3 * (+look.ash || 0);
        if ((look.envVersion || 0) !== envVersion) {
            envVersion = look.envVersion || 0;
            env = envR.render(look.env);
            scene.environment = env;
            for (const m of envMats) m.envMap = env;
            shardMat.envMap = env;
        }
    }

    // ---------- the wreck: shards of a destroyed craft ----------
    const shardGeo = a.track(new THREE.TetrahedronGeometry(0.55, 0));
    const shardMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0xb9c2cc), metalness: 0.7, roughness: 0.35, emissive: lin(0xff6a20), emissiveIntensity: 0.6, envMap: env }));
    const SHARDS = 28;
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, SHARDS);
    shards.frustumCulled = false; shards.visible = false;
    scene.add(shards);
    const sh = Array.from({ length: SHARDS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1 }));
    let shardT = -1;
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sv = new THREE.Vector3();
    function explodeCraft(e) {
        shardT = 0; shards.visible = true;
        for (const p of sh) {
            p.p.set(e.x + (Math.random() - 0.5) * 2, e.y + Math.random(), e.z + (Math.random() - 0.5) * 2);
            const an = Math.random() * 6.283, up = 6 + Math.random() * 14, out = 6 + Math.random() * 16;
            p.v.set(Math.cos(an) * out, up, Math.sin(an) * out);
            p.w.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
            p.s = 0.5 + Math.random() * 1.6;
        }
        // fireball, smoke pall and burning debris trails
        fx.event({ type: 'impact', x: e.x, y: Math.max(0, e.y - 1), z: e.z, r: 16, near: 1, ringK: 0.22, flashK: 0.45 }, sim);
        for (let i = 0; i < Math.round(90 * Q); i++) {
            const an = Math.random() * 6.283, r = Math.random() * 3;
            smoke.emit({ x: e.x + Math.cos(an) * r, y: e.y, z: e.z + Math.sin(an) * r, vx: Math.cos(an) * 4, vz: Math.sin(an) * 4, vy: 3 + Math.random() * 8, life: 4 + Math.random() * 4, size: 4 + Math.random() * 5, grow: 2.4, color: e.water ? 0xdfe6ea : 0x1d1a19, alpha: e.water ? 0.6 : 0.75, drag: 0.5, lift: 0.4 });
        }
        for (let i = 0; i < 120; i++) {
            const an = Math.random() * 6.283, sp = 8 + Math.random() * 22;
            glow.emit({ x: e.x, y: e.y, z: e.z, vx: Math.cos(an) * sp, vz: Math.sin(an) * sp, vy: Math.random() * 22, life: 0.8 + Math.random() * 1.6, size: 0.8 + Math.random() * 1.8, color: Math.random() < 0.6 ? 0xffa040 : 0xffffff, alpha: 1, drag: 0.5, lift: -16 });
        }
        if (e.water) {
            // a huge splash and steam
            for (let k = 0; k < 4; k++) fx.event({ type: 'splash', x: e.x + (Math.random() - 0.5) * 4, z: e.z + (Math.random() - 0.5) * 4 }, sim);
            for (let i = 0; i < Math.round(70 * Q); i++) {
                const an = Math.random() * 6.283, sp = 3 + Math.random() * 9;
                smoke.emit({ x: e.x, y: 0.4, z: e.z, vx: Math.cos(an) * sp, vz: Math.sin(an) * sp, vy: 12 + Math.random() * 22, life: 2 + Math.random() * 1.8, size: 4 + Math.random() * 4, grow: 2, color: 0xeef4f7, alpha: 0.9, drag: 0.6, lift: -14 });
            }
            ocean.addRing(e.x, e.z, 1);
        }
    }
    function updateShards(dt) {
        if (shardT < 0) return;
        shardT += dt;
        for (let i = 0; i < SHARDS; i++) {
            const p = sh[i];
            p.v.y -= 22 * dt;
            p.p.addScaledVector(p.v, dt);
            const g = Math.max(-0.3, world.height(p.p.x, p.p.z));
            if (p.p.y < g) { p.p.y = g; p.v.multiplyScalar(0.3); p.v.y = Math.abs(p.v.y) * 0.3; }
            p.r.x += p.w.x * dt; p.r.y += p.w.y * dt; p.r.z += p.w.z * dt;
            q4.setFromEuler(p.r);
            const k = p.s * Math.max(0, 1 - Math.max(0, shardT - 3.5) / 1.5);
            m4.compose(p.p, q4, sv.set(k, k * 0.6, k));
            shards.setMatrixAt(i, m4);
            if (shardT < 2.5 && Math.random() < 0.3) smoke.emit({ x: p.p.x, y: p.p.y, z: p.p.z, vx: 0, vz: 0, vy: 1, life: 1.2, size: 1, grow: 2, color: 0x2a2624, alpha: 0.5, drag: 1 });
        }
        shards.instanceMatrix.needsUpdate = true;
        shardMat.emissiveIntensity = Math.max(0, 0.9 - shardT * 0.3);
        if (shardT > 5) { shardT = -1; shards.visible = false; }
    }
    function rewarp(e) {
        // the new craft arrives through a small time portal
        for (let i = 0; i < 90; i++) {
            const an = Math.random() * 6.283, el = (Math.random() - 0.5) * 3, sp = 5 + Math.random() * 8;
            glow.emit({ x: e.x, y: e.y, z: e.z, vx: Math.cos(an) * Math.cos(el) * sp, vz: Math.sin(an) * Math.cos(el) * sp, vy: Math.sin(el) * sp, life: 0.9, size: 1.2, color: Math.random() < 0.5 ? 0x7fe6ff : 0xffffff, alpha: 1, drag: 2.2 });
        }
    }
    const Q = quality.particles;

    // ---------- camera ----------
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
    let camInit = false, frameBlend = 0, shake = 0, fovBoost = 0;
    const focus = new THREE.Vector3();
    const nozzleW = [];
    let trailAcc = 0;
    const tmp = new THREE.Vector3();
    const proj = new THREE.Vector3();
    let baseFov = camera.fov;

    function updateCamera(dt) {
        const c = sim.craft;
        const fx_ = fwdX(c.yaw), fz = fwdZ(c.yaw);
        // chase: behind and above, looking ahead of the craft
        // the chase follows the nose up and down (a little less than the nose)
        const cpch = c.pitch * 0.75, ch = Math.cos(cpch), sh = Math.sin(cpch);
        const dist = 10.5 + c.speed * 0.12, h = 3.6;
        wantPos.set(c.x - fx_ * dist * ch, c.y + h - dist * sh, c.z - fz * dist * ch);
        wantLook.set(c.x + fx_ * 7 * ch, c.y + 0.6 + 7 * sh, c.z + fz * 7 * ch);
        if (sim.dead) {
            // pull back and up from the wreck, looking at it
            const d = sim.dead, t = d.t;
            wantPos.set(d.x - fx_ * (16 + t * 7), d.y + 7 + t * 3.5, d.z - fz * (16 + t * 7));
            wantLook.set(d.x, d.y + 1, d.z);
        }
        if (!camInit) { camPos.copy(wantPos); camLook.copy(wantLook); camInit = true; }
        const k = 1 - Math.exp(-4.2 * dt), kl = 1 - Math.exp(-7 * dt);
        camPos.lerp(wantPos, k);
        camLook.lerp(wantLook, kl);
        // viewfinder: from the craft's nose along the gimbal
        frameBlend += ((c.framing ? 1 : 0) - frameBlend) * (1 - Math.exp(-10 * dt));
        const cp = Math.cos(c.aimPitch), sp = Math.sin(c.aimPitch);
        const vfPos = tmp.set(c.x + fx_ * 1.4, c.y + 0.55, c.z + fz * 1.4);
        const p = camera.position, b = frameBlend;
        p.copy(camPos).lerp(vfPos, b);
        const look = new THREE.Vector3(vfPos.x + fx_ * cp * 20, vfPos.y + sp * 20, vfPos.z + fz * cp * 20);
        const lk = camLook.clone().lerp(look, b);
        // never below the ground
        const g = world.height(p.x, p.z) + 1.2;
        if (p.y < g) p.y = g;
        if (shake > 0.001 && dt > 0) {
            const s = shake * shake * 0.9;
            p.x += (Math.random() - 0.5) * s; p.y += (Math.random() - 0.5) * s; p.z += (Math.random() - 0.5) * s;
            shake = Math.max(0, shake - dt * 1.8);
        }
        camera.lookAt(lk);
        // a touch wider when boosting, narrower in the viewfinder
        fovBoost += ((c.boostT > 0 ? 8 : 0) - fovBoost) * (1 - Math.exp(-6 * dt));
        camera.fov = baseFov + fovBoost - b * baseFov * 0.25;
        camera.updateProjectionMatrix();
        craft.group.visible = b < 0.55 && !sim.dead;
        shared.cam.copy(p);
    }

    return {
        focus,
        get forward() { return new THREE.Vector3(fwdX(sim.craft.yaw), 0, fwdZ(sim.craft.yaw)); },
        setBaseFov(f) { baseFov = f; },
        showCraft(v) { craft.group.visible = v; },
        shake(k) { shake = Math.min(1, shake + k); },
        event(e) {
            fx.event(e, sim);
            if (lvl && lvl.event) lvl.event(e, sim);
            if (e.type === 'impact') shake = Math.min(1, shake + 0.25 + e.near * 0.9);
            if (e.type === 'shock') shake = Math.min(1, shake + 0.3 * e.k);
            if (e.type === 'hurt' && e.why === 'lightning') shake = Math.min(1, shake + 0.5);
            if (e.type === 'scrape') {
                shake = Math.min(1, shake + 0.3 + 0.5 * (e.sev || 0));
                // sparks (or spray) at the contact
                for (let i = 0; i < 26; i++) glow.emit({ x: e.x, y: e.y - 0.6, z: e.z, vx: (Math.random() - 0.5) * 10, vz: (Math.random() - 0.5) * 10, vy: 2 + Math.random() * 6, life: 0.5 + Math.random() * 0.4, size: 0.5, color: e.water ? 0xd8eef5 : (Math.random() < 0.5 ? 0xffc060 : 0xffffff), alpha: 1, drag: 0.6, lift: -14 });
                if (e.water) fx.event({ type: 'splash', x: e.x, z: e.z }, sim);
            }
            if (e.type === 'destroyed') { shake = 1; explodeCraft(e); }
            if (e.type === 'respawn') { rewarp(e); camInit = false; }
        },
        update(_sim, dt, time) {
            const c = sim.craft;
            if (lvl && lvl.prepare) { lvl.prepare(dt, time); syncLook(); }
            shared.uTime.value = time;
            // craft pose
            craft.group.position.set(c.x, c.y, c.z);
            craft.group.rotation.y = -c.yaw;
            craft.update(dt, { bank: c.bank, pitch: c.pitch, thrust: Math.min(1, c.speed / 22), boost: c.boostT > 0 ? 1 : 0, light: c.light, wet: c.wet });
            craft.group.updateMatrixWorld(true);
            focus.set(c.x, c.y, c.z);
            // searchlight shared with the shaders
            if (c.light) {
                const sp = craft.spot;
                sp.getWorldPosition(tmp);
                const tgt = new THREE.Vector3(); sp.target.getWorldPosition(tgt);
                shared.uLamp.value.set(tmp.x, tmp.y, tmp.z, 1);
                shared.uLampDir.value.copy(tgt.sub(tmp).normalize());
            } else shared.uLamp.value.w = Math.max(0, shared.uLamp.value.w - dt * 8);
            // a soft shadow under the craft
            const gy = Math.max(0.15, world.height(c.x, c.z) + 0.15);
            shadow.position.set(c.x, gy, c.z);
            const hgt = c.y - gy;
            shadowMat.opacity = look.shadow * Math.max(0, 1 - hgt / 30);
            shadow.scale.setScalar(1 + hgt * 0.03);
            shadow.visible = hgt < 30;
            // engine trail and water spray
            trailAcc += dt;
            if (trailAcc > 0.03 && !c.wet) {
                trailAcc = 0;
                craft.nozzlesWorld(nozzleW);
                for (const n of nozzleW) glow.emit({ x: n.x, y: n.y, z: n.z, vx: -fwdX(c.yaw) * 3, vz: -fwdZ(c.yaw) * 3, life: 0.35 + (c.boostT > 0 ? 0.4 : 0), size: c.boostT > 0 ? 1.6 : 0.9, color: 0x7fe6ff, alpha: 0.7 });
                if (c.y < 3.5 && c.speed > 4) smoke.emit({ x: c.x - fwdX(c.yaw) * 2.5, y: 0.3, z: c.z - fwdZ(c.yaw) * 2.5, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 3, life: 0.9, size: 1.4, grow: 1.6, color: 0xc8d0d4, alpha: 0.35 * (1 - c.y / 3.5), drag: 0.8, lift: -6 });
            }
            // life state (the clearing changes the colonies)
            for (const s of allSites) {
                const l = lives.get(s.id);
                if (l) l.setState({ react: s.react, fate: s.fate, survives: s.survives, harm: s.harm || 0 });
            }
            updateCamera(dt);
            // the camera's sensor gain: the viewfinder sees more than the eye
            renderer.toneMappingExposure = (look.exposure || 1) * (1 + frameBlend * (look.vfGain ?? 0.9));
            // under water: a dense teal fog
            const under = camera.position.y < 0;
            scene.fog.color.copy(under ? look.underFog : look.fogColor);
            scene.fog.density = under ? 0.06 : look.fogDensity * (1 + (look.highFog ?? 2.5) * c.high);
            for (const b of beacons) {
                const d = Math.hypot(b.s.x - camera.position.x, b.s.z - camera.position.z);
                const rec = sim.entry(b.s.id);
                const active = sim.sites.includes(b.s);
                const want = (active ? 1 : 0) * (rec && rec.stars >= 2 ? 0.25 : 1) * Math.min(1, Math.max(0, (d - 30) / 50)) * (look.beacon ?? 1);
                b.m.uniforms.uK.value += (want - b.m.uniforms.uK.value) * Math.min(1, dt * 3);
                b.mesh.visible = b.m.uniforms.uK.value > 0.01 && !b.s.gone && !b.s.hidden && !b.s.iced;
            }
            scene.background.copy(scene.fog.color);
            sky.mesh.visible = !under;
            sky.update(dt, time, camera.position);
            ocean.update(dt, time, camera.position);
            terrain.update(dt, time);
            fx.update(dt, time, sim, camera.position, sources);
            if (lvl && lvl.update) lvl.update(dt, time, camera);
            updateShards(dt);
            smoke.update(dt); glow.update(dt);
            const h = renderer.domElement.height;
            smoke.setScale(h * 0.6); glow.setScale(h * 0.6);
            lava.intensity = (1.1 + Math.sin(time * 2.3) * 0.25 + Math.sin(time * 5.1) * 0.15) * (+look.ash || 0);
        },
        // HUD markers: screen positions of things worth flying to
        markers(w, h) {
            const out = [];
            const add = (x, y, z, kind, color, label) => {
                proj.set(x, y, z).project(camera);
                const behind = proj.z > 1;
                let sx = (proj.x * 0.5 + 0.5) * w, sy = (0.5 - proj.y * 0.5) * h;
                if (behind) { sx = w - sx; sy = h - sy; }
                const inside = !behind && sx > 20 && sx < w - 20 && sy > 20 && sy < h - 20;
                if (!inside) { // clamp to the screen edge
                    const cx = w / 2, cy = h / 2, dx = sx - cx, dy = sy - cy;
                    const k = Math.min((w / 2 - 28) / Math.abs(dx || 1e-3), (h / 2 - 28) / Math.abs(dy || 1e-3));
                    sx = cx + dx * k; sy = cy + dy * k;
                }
                const dist = Math.hypot(x - sim.craft.x, y - sim.craft.y, z - sim.craft.z);
                out.push({ x: sx, y: sy, kind, color, label, edge: !inside, dist: Math.round(dist) });
            };
            const tut = sim.tutorial && sim.tutorial.site;
            const alwaysMark = typeof extra.alwaysMark === 'function' ? extra.alwaysMark() : extra.alwaysMark;
            for (const s of sim.sites) {
                if (s.hidden || s.iced) continue;
                const scanned = sim.scanT > 0 && !sim.entry(s.id);
                if (!(s.reveal > 0) && !scanned && s !== tut && !(s.found && alwaysMark)) continue;
                const rec = sim.entry(s.id) || sim.entry(s.id + ':fate');
                if (rec && rec.stars >= 3 && !alwaysMark) continue;
                add(s.x, s.y + 1, s.z, rec ? 'done' : 'site', s.color, s.title);
            }
            if (lvl && lvl.markers) lvl.markers(add);
            return out;
        },
    };
}
