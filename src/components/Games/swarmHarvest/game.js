// Swarm Harvest: scene, game flow, camera and teardown.
// createGame(container, onHud) mounts a WebGL canvas into `container` and
// returns a small control API. Call dispose() when the page is left.
// The simulation itself lives in swarm.js (pure, deterministic); this file
// steps it with a fixed timestep and draws it, interpolating between steps.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import LEVELS from './levels.js';
import {
    createSim, stepSim, launchWave, setRecall, setRules, departNow, counts, starsFor,
    SIM_DT, DEFAULT_RULES, WAVE, DRONE, HANGAR, DOCKED, LOST, MINE,
} from './swarm.js';
import {
    createAssets, createStarSphere, createSparks, createCarrier, createAsteroidMesh,
    createSwarm, createDebrisField, createMarkerPoints, COLORS,
} from './assets.js';
import { createSound } from './sound.js';

const PROGRESS_KEY = 'webworks3d.swarmHarvest.progress';
const RULES_KEY = 'webworks3d.swarmHarvest.rules';
const FOV = 50;
const MAX_STEPS_PER_FRAME = 10;
const HUD_EVERY = 0.1; // s between HUD pushes
const LOW_FUEL = 0.15;
const RULE_KEYS = ['spread', 'cohesion', 'alignment', 'returnAt', 'scouts'];
const MAX_DRONES = Math.max(...LEVELS.map((l) => l.drones));

function readProgress() {
    try {
        const p = JSON.parse(localStorage.getItem(PROGRESS_KEY));
        if (p && typeof p.unlocked === 'number' && p.best) return p;
    } catch (e) { /* missing or corrupt */ }
    return { unlocked: 1, best: {} };
}
function writeProgress(p) {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch (e) { /* storage unavailable */ }
}
function readRules() {
    const r = { ...DEFAULT_RULES };
    try {
        const saved = JSON.parse(localStorage.getItem(RULES_KEY));
        if (saved) for (const k of RULE_KEYS) if (typeof saved[k] === 'number') r[k] = Math.min(1, Math.max(0, saved[k]));
    } catch (e) { /* missing or corrupt */ }
    r.returnAt = Math.max(0.2, r.returnAt);
    r.focus = -1;
    return r;
}
function writeRules(r) {
    const out = {};
    for (const k of RULE_KEYS) out[k] = r[k];
    try { localStorage.setItem(RULES_KEY, JSON.stringify(out)); } catch (e) { /* storage unavailable */ }
}

export function createGame(container, onHud, opts = {}) {
    const lowPower = !!opts.lowPower;
    // ---------- renderer, scene, camera ----------
    const renderer = new THREE.WebGLRenderer({ antialias: !lowPower });
    let pixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x02030a, 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 900);
    camera.position.set(30, 20, 40);

    scene.add(new THREE.AmbientLight(0x6070a0, 0.45));
    scene.add(new THREE.HemisphereLight(0x8fb0ff, 0x302018, 0.35));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.35);
    sun.position.set(-30, 40, 25);
    scene.add(sun);

    const assets = createAssets();
    const sound = createSound();
    const stars = createStarSphere(assets, lowPower ? 900 : 1600);
    scene.add(stars);
    const sparks = createSparks(assets, lowPower ? 700 : 1400);
    scene.add(sparks.points);
    const carrier = createCarrier(assets);
    scene.add(carrier);
    const swarm = createSwarm(assets, MAX_DRONES);
    scene.add(swarm.mesh);
    scene.add(swarm.trails);
    const markers = createMarkerPoints(assets);
    scene.add(markers.points);
    let trailsOn = true;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.7;
    controls.zoomSpeed = 0.9;
    controls.minDistance = 10;
    controls.maxDistance = 160;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

    // ---------- state ----------
    const progress = readProgress();
    const rules = readRules();
    const s = {
        mode: 'select', // select | play | paused | over
        pausedFrom: null,
        level: Math.min(progress.unlocked, LEVELS.length) - 1,
        started: false, // the clock runs from the first wave
        speed: 1,
        time: 0,
        result: null,
    };
    let level = null;
    let sim = null;
    let acc = 0;
    let alpha = 1;
    let prevX = new Float64Array(0), prevY = new Float64Array(0), prevZ = new Float64Array(0);
    let levelGroup = null;
    let levelRes = null; // { meshes, materials }
    const astMeshes = [];
    const rings = [];
    let debrisMesh = null;
    const miningLists = [];

    // ---------- camera framing ----------
    let viewW = 1, viewH = 1;
    const sceneCentre = new THREE.Vector3();
    let sceneRadius = 30;
    function frameDistance() {
        const t = Math.tan((FOV / 2) * Math.PI / 180);
        const aspect = viewW / viewH;
        return (sceneRadius / t) * (aspect < 1 ? Math.max(1, (sim && sim.asteroids.length > 1 ? 1 : 0.8) / aspect) : 1) * 1.05;
    }
    function resize() {
        viewW = Math.max(container.clientWidth, 1);
        viewH = Math.max(container.clientHeight, 1);
        camera.aspect = viewW / viewH;
        camera.updateProjectionMatrix();
        renderer.setSize(viewW, viewH);
    }
    function frameScene() {
        const d = frameDistance();
        // look from above and to the side of the carrier, so the swarm's
        // lanes between carrier and rock run across the screen
        const c = sim.carrier;
        const a = sim.asteroids[0];
        const portrait = viewH > viewW * 1.1;
        const along = portrait
            ? new THREE.Vector3(sceneCentre.x - c.x, sceneCentre.y - c.y, sceneCentre.z - c.z).normalize()
            : new THREE.Vector3(a.cx - c.x, a.cy - c.y, a.cz - c.z).normalize();
        const side = new THREE.Vector3().crossVectors(along, new THREE.Vector3(0, 1, 0)).normalize();
        // in portrait, look from behind the carrier instead, so the lanes
        // run up the tall screen
        const dir = portrait
            ? side.multiplyScalar(0.25).add(new THREE.Vector3(0, 0.75, 0)).add(along.multiplyScalar(-0.9)).normalize()
            : side.multiplyScalar(0.85).add(new THREE.Vector3(0, 0.55, 0)).add(along.multiplyScalar(-0.35)).normalize();
        controls.target.copy(sceneCentre);
        camera.position.copy(sceneCentre).addScaledVector(dir, d);
        controls.maxDistance = Math.max(80, d * 2.2);
        controls.update();
    }

    // ---------- level building ----------
    function clearLevel() {
        if (levelGroup) scene.remove(levelGroup);
        if (levelRes) {
            levelRes.meshes.forEach((m) => m.dispose());
            levelRes.materials.forEach((m) => m.dispose());
        }
        levelGroup = null;
        levelRes = null;
        astMeshes.length = 0;
        rings.length = 0;
        debrisMesh = null;
        sparks.clear();
    }

    function buildLevel(i) {
        clearLevel();
        level = LEVELS[i];
        s.level = i;
        rules.focus = -1;
        sim = createSim(level, { rules });
        sim.rules = rules; // live sliders write straight into the sim
        prevX = new Float64Array(sim.px); prevY = new Float64Array(sim.py); prevZ = new Float64Array(sim.pz);
        acc = 0;
        alpha = 1;
        s.started = false;
        s.result = null;
        levelRes = { meshes: [], materials: [] };
        const lt = { material: (m) => (levelRes.materials.push(m), m) };
        levelGroup = new THREE.Group();
        scene.add(levelGroup);

        const box = new THREE.Box3();
        sim.asteroids.forEach((a, k) => {
            const g = createAsteroidMesh(assets, a, lt);
            g.userData.setMatrixFrom(a);
            levelGroup.add(g);
            astMeshes.push(g);
            levelRes.meshes.push(g.userData);
            miningLists[k] = [];
            box.expandByPoint(new THREE.Vector3(a.cx, a.cy, a.cz).addScalar(a.bound));
            box.expandByPoint(new THREE.Vector3(a.cx, a.cy, a.cz).addScalar(-a.bound));
            if (sim.asteroids.length > 1) {
                const ring = new THREE.Mesh(assets.ringGeo, lt.material(assets.ringMat.clone()));
                ring.position.set(a.cx, a.cy, a.cz);
                ring.scale.setScalar(a.bound * 0.95);
                levelGroup.add(ring);
                rings.push(ring);
            }
        });
        if (sim.debris.length) {
            debrisMesh = createDebrisField(assets, sim.debris);
            levelGroup.add(debrisMesh);
            levelRes.meshes.push(debrisMesh);
        }
        // carrier: bow bay on the simulation's bay point, facing the rock
        const c = sim.carrier;
        const dir = new THREE.Vector3(...c.dir);
        carrier.position.set(...c.bay).addScaledVector(dir, -3.9);
        carrier.lookAt(new THREE.Vector3(...c.bay).addScaledVector(dir, 10));
        box.expandByPoint(new THREE.Vector3(c.x, c.y, c.z).addScalar(6));
        box.expandByPoint(new THREE.Vector3(c.x, c.y, c.z).addScalar(-6));
        box.getCenter(sceneCentre);
        sceneRadius = box.getSize(new THREE.Vector3()).length() * 0.36;
        drawSim(0);
        frameScene();
    }

    // ---------- flow ----------
    function startLevel(i) {
        if (i < 0 || i >= LEVELS.length || i + 1 > progress.unlocked) return;
        buildLevel(i);
        s.mode = 'play';
        s.speed = 1;
        controls.autoRotate = false;
        sound.levelStart();
    }

    function launch() {
        if (s.mode !== 'play' || !sim || sim.over) return 0;
        if (sim.recall) { setRecall(sim, false); sound.recall(false); }
        const k = launchWave(sim, WAVE);
        if (k > 0) s.started = true;
        return k;
    }

    function endLevel() {
        const ore = Math.floor(sim.delivered);
        const stars = starsFor(level, ore);
        const prev = progress.best[level.id];
        const isNew = !prev || ore > prev.ore;
        if (isNew) progress.best[level.id] = { stars: Math.max(stars, prev ? prev.stars : 0), ore };
        else if (stars > prev.stars) prev.stars = stars;
        if (stars >= 1) progress.unlocked = Math.max(progress.unlocked, Math.min(s.level + 2, LEVELS.length));
        writeProgress(progress);
        s.result = {
            stars, ore, isNew,
            best: progress.best[level.id] ? progress.best[level.id].ore : ore,
            lost: sim.lost, stranded: sim.stranded || 0, collisions: sim.collisions,
            reason: sim.reason,
            hasNext: s.level + 1 < LEVELS.length,
            nextUnlocked: s.level + 1 < progress.unlocked,
        };
        s.mode = 'over';
        sound.win(stars);
        for (let k = 0; k < stars; k++) sound.star(k);
    }

    // ---------- simulation events -> effects ----------
    function handleEvents() {
        for (const e of sim.events) {
            switch (e.type) {
                case 'launch':
                    sound.launch(e.n);
                    sparks.burst(sim.carrier.bay[0], sim.carrier.bay[1], sim.carrier.bay[2], 24, COLORS.worker, 5, 0.6);
                    break;
                case 'deliver': sound.deliver(); break;
                case 'mined':
                    sparks.burst(e.x, e.y, e.z, 14, COLORS.ore, 3.5, 0.8);
                    sound.mined();
                    break;
                case 'bump': sound.bump(); break;
                case 'hit':
                    sparks.burst(e.x, e.y, e.z, 8, 0xffa060, 4, 0.4);
                    sound.hit();
                    break;
                case 'lost':
                    sparks.burst(e.x, e.y, e.z, 30, 0xff7040, 6, 0.8);
                    sound.lost();
                    break;
                case 'cleared': sound.cleared(); break;
                default: break;
            }
        }
        sim.events.length = 0;
    }

    function stepOnce() {
        prevX.set(sim.px); prevY.set(sim.py); prevZ.set(sim.pz);
        stepSim(sim);
        handleEvents();
    }

    // ---------- drawing ----------
    const mtx = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3(1.5, 1.5, 1.5);
    const fwd = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const col = new THREE.Color();
    const rot = new THREE.Matrix4();
    const axisV = new THREE.Vector3();
    const tmpV = new THREE.Vector3();

    function drawSim(dt) {
        const n = sim.n;
        const a1 = alpha, a0 = 1 - alpha;
        // asteroids, rotated to the interpolated angle
        sim.asteroids.forEach((a, k) => {
            const g = astMeshes[k];
            if (a.omega) {
                axisV.set(a.axis[0], a.axis[1], a.axis[2]);
                rot.makeRotationAxis(axisV, a.angle - a.omega * SIM_DT * a0);
                rot.setPosition(a.cx, a.cy, a.cz);
                g.matrix.copy(rot);
                g.matrixWorldNeedsUpdate = true;
            }
            miningLists[k].length = 0;
        });
        // drones
        let k = 0;
        const { mesh, trailPos, trailCol } = swarm;
        for (let i = 0; i < n; i++) {
            const st = sim.state[i];
            if (st === HANGAR || st === DOCKED || st === LOST) continue;
            pos.set(prevX[i] * a0 + sim.px[i] * a1, prevY[i] * a0 + sim.py[i] * a1, prevZ[i] * a0 + sim.pz[i] * a1);
            fwd.set(sim.vx[i], sim.vy[i], sim.vz[i]);
            const sp = fwd.length();
            if (sp > 0.05) quat.setFromUnitVectors(zAxis, fwd.multiplyScalar(1 / sp));
            else quat.identity();
            mtx.compose(pos, quat, scl);
            mesh.setMatrixAt(k, mtx);
            if (sim.stun[i] > 0) col.copy(COLORS.stunned);
            else {
                col.copy(sim.scout[i] ? COLORS.scout : COLORS.worker);
                const cap = sim.scout[i] ? DRONE.scoutCap : DRONE.cap;
                if (sim.cargo[i] > 0) col.lerp(COLORS.cargo, Math.sqrt(Math.min(1, sim.cargo[i] / cap)));
            }
            mesh.setColorAt(k, col);
            if (trailsOn) {
                const j = k * 6;
                trailPos[j] = pos.x; trailPos[j + 1] = pos.y; trailPos[j + 2] = pos.z;
                trailPos[j + 3] = pos.x - sim.vx[i] * 0.2; trailPos[j + 4] = pos.y - sim.vy[i] * 0.2; trailPos[j + 5] = pos.z - sim.vz[i] * 0.2;
                trailCol[j] = col.r * 0.8; trailCol[j + 1] = col.g * 0.8; trailCol[j + 2] = col.b * 0.8;
                trailCol[j + 3] = trailCol[j + 4] = trailCol[j + 5] = 0;
            }
            if (st === MINE && sim.tVox[i] >= 0) {
                miningLists[sim.tAst[i]].push(sim.tVox[i]);
                // chips fly off the rock now and then
                if (dt > 0 && Math.random() < dt * 1.5) sparks.burst(pos.x, pos.y, pos.z, 1, COLORS.ore, 1.5, 0.45);
            }
            k++;
        }
        mesh.count = k;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        swarm.trails.visible = trailsOn;
        if (trailsOn) {
            swarm.trailGeo.setDrawRange(0, k * 2);
            swarm.trailGeo.attributes.position.needsUpdate = true;
            swarm.trailGeo.attributes.color.needsUpdate = true;
        }
        // ore voxels: hide mined ones, shrink the ones being mined, shimmer
        sim.asteroids.forEach((a, j) => {
            const u = astMeshes[j].userData;
            u.sync(miningLists[j]);
            u.shimmer(s.time);
        });
        // debris at the interpolated time
        if (debrisMesh) {
            const t = sim.t - SIM_DT * a0;
            sim.debris.forEach((d, j) => {
                const c = Math.cos(d.w * t + d.ph) * d.R, sn = Math.sin(d.w * t + d.ph) * d.R;
                pos.set(d.cx + d.ux * c + d.vx * sn, d.cy + d.uy * c + d.vy * sn, d.cz + d.uz * c + d.vz * sn);
                quat.setFromAxisAngle(axisV.set(0.3, 1, 0.2).normalize(), t * (1 + (j % 5) * 0.3) + j);
                tmpV.setScalar(d.size);
                mtx.compose(pos, quat, tmpV);
                debrisMesh.setMatrixAt(j, mtx);
            });
            debrisMesh.instanceMatrix.needsUpdate = true;
        }
        // markers the carrier knows about
        let m = 0;
        for (const mk of sim.markers) {
            if (!mk.alive || m >= markers.max) continue;
            pos.set(mk.x, mk.y, mk.z);
            const len = pos.length() || 1;
            pos.multiplyScalar((len + 1.6) / len).applyMatrix4(astMeshes[mk.ast].matrix);
            markers.pos[m * 3] = pos.x; markers.pos[m * 3 + 1] = pos.y; markers.pos[m * 3 + 2] = pos.z;
            const p = 0.55 + 0.45 * Math.sin(s.time * 4 + mk.id);
            const b = Math.min(1, 0.35 + mk.strength * 0.4) * p;
            markers.col[m * 3] = COLORS.marker.r * b; markers.col[m * 3 + 1] = COLORS.marker.g * b; markers.col[m * 3 + 2] = COLORS.marker.b * b;
            m++;
        }
        markers.geo.setDrawRange(0, m);
        markers.geo.attributes.position.needsUpdate = true;
        markers.geo.attributes.color.needsUpdate = true;
        // focus rings face the camera
        rings.forEach((r, j) => {
            r.quaternion.copy(camera.quaternion);
            const on = rules.focus === j;
            r.material.opacity = rules.focus < 0 ? 0.18 : on ? 0.5 + 0.15 * Math.sin(s.time * 3) : 0.06;
        });
        // carrier bay pulses while drones come and go
        carrier.userData.glow.material.opacity = 0.45 + 0.2 * Math.sin(s.time * 5);
    }

    // ---------- update ----------
    let lowFuelT = 0;
    function update(dt) {
        s.time += dt;
        if (s.mode === 'play' && s.started && !sim.over) {
            acc += dt * s.speed;
            let steps = 0;
            while (acc >= SIM_DT && steps < MAX_STEPS_PER_FRAME && !sim.over) {
                acc -= SIM_DT;
                steps++;
                stepOnce();
            }
            if (steps >= MAX_STEPS_PER_FRAME) acc = 0;
            alpha = sim.over ? 1 : Math.min(1, acc / SIM_DT);
            if (sim.over) endLevel();
            else if (sim.fuel < sim.fuelMax * LOW_FUEL && !sim.recall) {
                lowFuelT -= dt;
                if (lowFuelT <= 0) { sound.lowFuel(); lowFuelT = 2.5; }
            }
        }
        if (sim) drawSim(dt);
        sparks.update(dt);
        stars.rotation.y += dt * 0.004;
    }

    // ---------- HUD ----------
    let lastHud = '';
    let hudT = 0;
    function pushHud(force) {
        const c = sim ? counts(sim) : { docked: 0, out: 0, hangar: 0, lost: 0 };
        const hud = {
            mode: s.mode,
            pausedFrom: s.pausedFrom,
            level: s.level + 1,
            levelCount: LEVELS.length,
            name: level ? level.name : '',
            hint: level ? level.hint : '',
            started: s.started,
            fuel: sim ? Math.round((sim.fuel / sim.fuelMax) * 1000) / 10 : 100,
            fuelLow: !!(sim && sim.fuel < sim.fuelMax * LOW_FUEL),
            ore: sim ? Math.floor(sim.delivered) : 0,
            oreTotal: sim ? Math.round(sim.oreTotal) : 0,
            starsAt: level ? level.stars : [1, 2, 3],
            starsNow: sim && level ? starsFor(level, sim.delivered) : 0,
            out: c.out, docked: c.docked, hangar: c.hangar, lost: c.lost,
            drones: sim ? sim.n : 0,
            wave: WAVE,
            recall: !!(sim && sim.recall),
            canDepart: !!(sim && s.started && !sim.over && c.out === 0),
            speed: s.speed,
            rules: { spread: rules.spread, cohesion: rules.cohesion, alignment: rules.alignment, returnAt: rules.returnAt, scouts: rules.scouts },
            focus: rules.focus,
            asteroids: sim ? sim.asteroids.length : 1,
            result: s.result,
            levels: LEVELS.map((l, i) => ({
                name: l.name,
                stars: progress.best[l.id] ? progress.best[l.id].stars : 0,
                best: progress.best[l.id] ? progress.best[l.id].ore : 0,
                unlocked: i < progress.unlocked,
            })),
        };
        const key = JSON.stringify(hud);
        if (key !== lastHud || force) {
            lastHud = key;
            onHud(hud);
        }
    }

    // ---------- loop ----------
    let rafId = 0;
    let last = performance.now();
    // frame-time watch: drop the pixel ratio and trails if frames run slow
    const perf = { frames: 0, total: 0, worst: 0, degraded: false, samples: [] };
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const raw = (now - last) / 1000;
        const dt = Math.min(raw, 0.1);
        last = now;
        const t0 = performance.now();
        if (s.mode !== 'paused') update(dt);
        controls.autoRotate = s.mode === 'select';
        controls.autoRotateSpeed = 0.5;
        controls.update();
        renderer.render(scene, camera);
        const work = performance.now() - t0;
        perf.samples.push(work);
        if (perf.samples.length > 600) perf.samples.shift();
        if (s.mode === 'play' && s.started) {
            perf.frames++;
            perf.total += raw * 1000;
            if (!perf.degraded && perf.frames >= 120) {
                if (perf.total / perf.frames > 30) {
                    perf.degraded = true;
                    trailsOn = false;
                    pixelRatio = 1;
                    renderer.setPixelRatio(1);
                    resize();
                }
                perf.frames = 0;
                perf.total = 0;
            }
        }
        hudT -= dt;
        if (hudT <= 0) { hudT = HUD_EVERY; pushHud(); }
    }

    buildLevel(s.level);
    resize();
    frameScene();
    rafId = requestAnimationFrame(frame);

    // ---------- public API ----------
    const api = {
        resize() { resize(); },
        get mode() { return s.mode; },
        launch() { if (launch() === 0) sound.click(); pushHud(true); },
        // Space / Enter: launch a wave while playing, next level on the result
        primary() {
            if (s.mode === 'play') api.launch();
            else if (s.mode === 'over') api.next();
            else if (s.mode === 'select') startLevel(Math.min(progress.unlocked, LEVELS.length) - 1);
        },
        toggleRecall() {
            if (s.mode !== 'play' || !sim || !s.started) return;
            setRecall(sim, !sim.recall);
            sound.recall(sim.recall);
            pushHud(true);
        },
        depart() {
            if (s.mode !== 'play' || !sim || !s.started || counts(sim).out > 0) return;
            departNow(sim);
            handleEvents();
            endLevel();
            pushHud(true);
        },
        setRule(key, value) {
            if (!RULE_KEYS.includes(key)) return;
            let v = Math.min(1, Math.max(0, Number(value)));
            if (key === 'returnAt') v = Math.max(0.2, v);
            rules[key] = Math.round(v * 100) / 100;
            if (sim) setRules(sim, {});
            writeRules(rules);
            sound.tick();
            pushHud(true);
        },
        resetRules() {
            Object.assign(rules, DEFAULT_RULES, { focus: rules.focus });
            writeRules(rules);
            sound.click();
            pushHud(true);
        },
        setFocus(f) {
            if (!sim) return;
            rules.focus = f >= 0 && f < sim.asteroids.length ? f : -1;
            sound.click();
            pushHud(true);
        },
        toggleSpeed() {
            s.speed = s.speed === 1 ? 2 : 1;
            sound.click();
            pushHud(true);
        },
        retry() { if (s.mode === 'over' || s.mode === 'play') startLevel(s.level); },
        next() {
            if (s.mode === 'over' && s.level + 1 < progress.unlocked) startLevel(s.level + 1);
            else if (s.mode === 'over') api.openSelect();
        },
        selectLevel(i) { startLevel(i); },
        openSelect() {
            if (s.mode === 'paused') s.mode = s.pausedFrom;
            s.mode = 'select';
            s.result = null;
            // show the chosen level's rock behind the list, fresh
            buildLevel(Math.min(s.level, progress.unlocked - 1));
            pushHud(true);
        },
        togglePause() {
            if (s.mode === 'paused') {
                s.mode = s.pausedFrom;
                s.pausedFrom = null;
                last = performance.now();
            } else if (s.mode === 'play') {
                s.pausedFrom = s.mode;
                s.mode = 'paused';
            }
            pushHud(true);
        },
        pause() {
            if (s.mode === 'play') api.togglePause();
        },
        unlockAudio() { sound.unlock(); },
        get muted() { return sound.muted; },
        setMuted(v) { sound.setMuted(v); },
        dispose() {
            if (import.meta.env.DEV && window.__swarmHarvest === api) delete window.__swarmHarvest;
            cancelAnimationFrame(rafId);
            rafId = 0;
            controls.dispose();
            const audioCtx = sound.dispose();
            if (import.meta.env.DEV) window.__swarmHarvestLastAudio = audioCtx;
            clearLevel();
            swarm.dispose();
            scene.clear();
            assets.dispose();
            renderer.renderLists.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            const cv = renderer.domElement;
            if (cv.parentNode) cv.parentNode.removeChild(cv);
        },
    };
    // Test hook for the dev server only; stripped from production builds.
    if (import.meta.env.DEV) {
        api._debug = {
            state: s, camera, controls, renderer, progress, rules, LEVELS, perf,
            get sim() { return sim; },
            get trailsOn() { return trailsOn; },
            // run the game forward synchronously (for scripted screenshots)
            advance(seconds) {
                const n = Math.round(seconds * 60);
                for (let i = 0; i < n; i++) update(1 / 60);
            },
            frameScene,
        };
        window.__swarmHarvest = api;
    }
    return api;
}
