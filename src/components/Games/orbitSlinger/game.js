// Orbit Slinger: scene, game flow, input and teardown.
// createGame(container, onHud) mounts a WebGL canvas into `container` and
// returns a small control API. Call dispose() when the page is left.
import * as THREE from 'three';
import LEVELS from './levels.js';
import {
    compileLevel, positionsAt, createFlight, stepFlight, previewPath, launchState,
    SIM_DT, MIN_POWER, PREVIEW_TIME,
} from './physics.js';
import { createAssets, createPlanet, createProbe, createTarget, createAimArrow, createTrail } from './assets.js';
import { createStarfield, createParticles } from '../asteroidMiner/assets.js';
import { createSound } from './sound.js';

const PROGRESS_KEY = 'webworks3d.orbitSlinger.progress';
const VIEW_KEY = 'webworks3d.orbitSlinger.view';
const FOV = 40;
const FOLLOW_ZOOM = 0.6; // share of the whole-system view shown while following
const TRAIL_EVERY = 2; // sim steps per trail point
const RESULT_TIME = 1.6; // s the crash/lost message shows before re-aiming
const FAST_FORWARD = 3;
const DRAG_FULL = 0.32; // share of the short screen side for a full-power pull
const MAX_STEPS_PER_FRAME = 120;
const PREVIEW_SPACING = 0.9; // world units between aim preview dots

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round1 = (v) => Math.round(v * 10) / 10;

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
function readView() {
    try { return localStorage.getItem(VIEW_KEY) === 'system' ? 'system' : 'follow'; } catch (e) { return 'follow'; }
}

// Stars for a win: by attempts, minus one on fuel levels if the burn ran long.
export function starsFor(level, attempts, fuelUsed) {
    const [three, two] = level.stars || [1, 3];
    let stars = attempts <= three ? 3 : attempts <= two ? 2 : 1;
    if (level.fuel && fuelUsed > (level.fuelStars ?? 1) * level.fuel + 1e-6) stars -= 1;
    return Math.max(1, stars);
}

export function createGame(container, onHud) {
    // ---------- renderer, scene, camera ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x02030a, 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);
    camera.position.set(0, 0, 60);

    const ambient = new THREE.AmbientLight(0x7080a8, 0.35);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.15);
    keyLight.position.set(-8, 10, 14);
    scene.add(keyLight);
    const starLight = new THREE.PointLight(0xffd9a0, 1.6, 0, 1);
    starLight.visible = false;
    scene.add(starLight);

    const assets = createAssets();
    const sound = createSound();
    const stars = createStarfield(assets, 1400);
    stars.material.size = 1.8;
    stars.position.z = -60;
    stars.scale.set(1.6, 2.2, 1);
    scene.add(stars);
    const particles = createParticles(assets, 900);
    scene.add(particles.points);

    const probe = createProbe(assets);
    probe.visible = false;
    scene.add(probe);
    const arrow = createAimArrow(assets);
    arrow.visible = false;
    scene.add(arrow);
    const trail = createTrail(assets);
    scene.add(trail.mesh);

    // previous attempt, drawn faint while aiming
    const GHOST_MAX = 3000;
    const ghostGeo = assets.track(new THREE.BufferGeometry());
    ghostGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GHOST_MAX * 3), 3));
    ghostGeo.setDrawRange(0, 0);
    const ghost = new THREE.Line(ghostGeo, assets.trackMaterial(new THREE.LineBasicMaterial({
        color: new THREE.Color(0x6f86c8).convertSRGBToLinear(), transparent: true, opacity: 0.45, depthWrite: false,
    })));
    ghost.frustumCulled = false;
    scene.add(ghost);

    // aim preview dots
    const PREVIEW_MAX = 80;
    const previewGeo = assets.track(new THREE.BufferGeometry());
    previewGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PREVIEW_MAX * 3), 3));
    previewGeo.setDrawRange(0, 0);
    const preview = new THREE.Points(previewGeo, assets.trackMaterial(new THREE.PointsMaterial({
        color: new THREE.Color(0xfff1a8).convertSRGBToLinear(), size: 5, sizeAttenuation: false,
        transparent: true, opacity: 0.9, depthWrite: false,
    })));
    preview.frustumCulled = false;
    scene.add(preview);

    // arrival shockwave
    const wave = new THREE.Mesh(assets.ringGeo, assets.trackMaterial(new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x5ff7d2).convertSRGBToLinear(), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
    })));
    wave.visible = false;
    scene.add(wave);

    // ---------- state ----------
    const progress = readProgress();
    const s = {
        mode: 'select', // select | aim | flight | result | won | paused
        pausedFrom: null,
        level: Math.min(progress.unlocked, LEVELS.length) - 1,
        angle: 0, power: 50,
        attempts: 0,
        message: '',
        resultTimer: 0,
        winStars: 0, winNew: false, fuelUsed: 0,
        view: readView(),
        burnHeld: false,
        fast: false,
        time: 0,
        shake: 0,
        waveT: 0,
        aimDirty: true,
    };
    let sys = null; // compiled level
    let flight = null;
    let stepCount = 0;
    let acc = 0;
    let level = null;
    let levelGroup = null;
    let levelRes = null; // { materials, textures } for the current level
    const bodyMeshes = [];
    const rails = []; // { line, parent }
    let target = null;
    const nodePos = new Float64Array(64);
    let visualT = 0;

    // ---------- camera framing ----------
    let viewW = 1, viewH = 1;
    let portrait = false;
    const cam = { x: 0, y: 0, d: 60 }; // smoothed camera
    function systemDistance() {
        const t = Math.tan((FOV / 2) * DEG);
        const aspect = viewW / viewH;
        // in portrait the camera is turned 90 degrees, so the level's long
        // axis runs down the screen
        const hw = (sys ? sys.halfW : 32) + 1.5;
        const hh = (sys ? sys.halfH : 19) + 1.5;
        const across = portrait ? hh : hw; // world extent along screen x
        const up = portrait ? hw : hh; // world extent along screen y
        return Math.max(up / t, across / (t * aspect));
    }
    function resize() {
        viewW = Math.max(container.clientWidth, 1);
        viewH = Math.max(container.clientHeight, 1);
        portrait = viewH > viewW * 1.05;
        camera.aspect = viewW / viewH;
        camera.up.set(portrait ? 1 : 0, portrait ? 0 : 1, 0);
        camera.updateProjectionMatrix();
        renderer.setSize(viewW, viewH);
        snapCamera();
    }
    function cameraGoal() {
        const full = systemDistance();
        if (s.mode === 'flight' || (s.mode === 'result' && flight)) {
            if (s.view === 'follow' && flight) {
                const d = full * FOLLOW_ZOOM;
                // keep the view inside the level where possible
                const t = Math.tan((FOV / 2) * DEG);
                const visH = d * t, visW = visH * camera.aspect;
                const vx = portrait ? visH : visW, vy = portrait ? visW : visH;
                const mx = Math.max(0, sys.halfW + 3 - vx), my = Math.max(0, sys.halfH + 3 - vy);
                return { x: clamp(flight.x, -mx, mx), y: clamp(flight.y, -my, my), d };
            }
        }
        return { x: 0, y: 0, d: full };
    }
    function snapCamera() {
        const g = cameraGoal();
        cam.x = g.x; cam.y = g.y; cam.d = g.d;
        applyCamera();
    }
    function applyCamera() {
        const sx = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;
        const sy = s.shake > 0 ? (Math.random() - 0.5) * s.shake : 0;
        camera.position.set(cam.x + sx, cam.y + sy, cam.d);
        camera.lookAt(cam.x + sx, cam.y + sy, 0);
        // parallax on the starfield
        stars.position.x = cam.x * 0.25;
        stars.position.y = cam.y * 0.25;
    }

    // ---------- level building ----------
    function clearLevel() {
        if (levelGroup) scene.remove(levelGroup);
        if (levelRes) {
            levelRes.materials.forEach((m) => m.dispose());
            levelRes.textures.forEach((t) => t.dispose());
            levelRes.geometries.forEach((g) => g.dispose());
        }
        levelGroup = null;
        levelRes = null;
        bodyMeshes.length = 0;
        rails.length = 0;
        target = null;
    }

    function buildLevel(i) {
        clearLevel();
        level = LEVELS[i];
        sys = compileLevel(level);
        levelRes = { materials: [], textures: [], geometries: [] };
        const lt = {
            material: (m) => (levelRes.materials.push(m), m),
            texture: (t) => (levelRes.textures.push(t), t),
            geometry: (g) => (levelRes.geometries.push(g), g),
        };
        levelGroup = new THREE.Group();
        scene.add(levelGroup);

        // dashed level bounds
        const bw = sys.halfW, bh = sys.halfH;
        const bgeo = lt.geometry(new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(-bw, -bh, -0.5), new THREE.Vector3(bw, -bh, -0.5),
            new THREE.Vector3(bw, bh, -0.5), new THREE.Vector3(-bw, bh, -0.5), new THREE.Vector3(-bw, -bh, -0.5),
        ]));
        const border = new THREE.Line(bgeo, assets.boundsMat);
        border.computeLineDistances();
        levelGroup.add(border);

        starLight.visible = false;
        keyLight.intensity = 1.15;
        level.bodies.forEach((def, k) => {
            const mesh = createPlanet(assets, def, lt);
            levelGroup.add(mesh);
            bodyMeshes.push(mesh);
            if (def.look === 'star') {
                starLight.visible = true;
                starLight.userData.body = k;
                keyLight.intensity = 0.55;
            }
            if (def.orbit) {
                const line = new THREE.LineLoop(assets.circleGeo, assets.railMat);
                line.scale.setScalar(def.orbit.radius);
                line.computeLineDistances();
                line.position.z = -0.4;
                levelGroup.add(line);
                rails.push({ line, parent: sys.nodes[k].parent });
            }
        });
        if (level.target.orbit) {
            const line = new THREE.LineLoop(assets.circleGeo, assets.railMat);
            line.scale.setScalar(level.target.orbit.radius);
            line.computeLineDistances();
            line.position.z = -0.4;
            levelGroup.add(line);
            rails.push({ line, parent: sys.nodes[sys.targetIndex].parent });
        }
        target = createTarget(assets);
        target.scale.setScalar(level.target.radius);
        levelGroup.add(target);

        s.level = i;
        s.attempts = 0;
        s.angle = level.aim ? level.aim.angle : 0;
        s.power = level.aim ? Math.min(level.aim.power, sys.maxPower) : 50;
        s.fuelUsed = 0;
        flight = null;
        trail.clear();
        ghostGeo.setDrawRange(0, 0);
        visualT = 0;
        placeBodies(0);
        snapCamera();
    }

    function placeBodies(t) {
        positionsAt(sys, t, nodePos);
        for (let k = 0; k < bodyMeshes.length; k++) {
            bodyMeshes[k].position.set(nodePos[k * 2], nodePos[k * 2 + 1], 0);
        }
        for (const r of rails) {
            r.line.position.x = nodePos[r.parent * 2];
            r.line.position.y = nodePos[r.parent * 2 + 1];
        }
        const ti = sys.targetIndex;
        target.position.set(nodePos[ti * 2], nodePos[ti * 2 + 1], 0);
        if (starLight.visible) {
            const b = starLight.userData.body;
            starLight.position.set(nodePos[b * 2], nodePos[b * 2 + 1], 6);
        }
    }

    // ---------- aiming ----------
    function setAim(angle, power) {
        const a = ((round1(angle) % 360) + 360) % 360;
        const p = clamp(round1(power), MIN_POWER, sys.maxPower);
        if (a !== s.angle || p !== s.power) {
            s.angle = a;
            s.power = p;
            s.aimDirty = true;
            sound.aimTick();
        }
    }

    function updateAimVisuals() {
        const aiming = s.mode === 'aim' || (s.mode === 'paused' && s.pausedFrom === 'aim');
        arrow.visible = aiming;
        if (!aiming) {
            previewGeo.setDrawRange(0, 0);
            return;
        }
        if (!s.aimDirty) return;
        s.aimDirty = false;
        const l = launchState(sys, s.angle, s.power);
        probe.visible = true;
        probe.position.set(l.x, l.y, 0.3);
        probe.userData.body.rotation.z = s.angle * DEG;
        probe.userData.flame.visible = false;
        arrow.position.set(l.x, l.y, 0.2);
        arrow.rotation.z = s.angle * DEG;
        const len = 1 + (s.power / 100) * 3.5;
        arrow.userData.setLength(len);
        const pts = previewPath(sys, s.angle, s.power, PREVIEW_TIME, 1);
        const arr = previewGeo.attributes.position.array;
        // evenly spaced dots, starting past the arrow head
        const clear2 = (len + 1) * (len + 1);
        let k = 0, px = l.x, py = l.y;
        for (let i = 1; i < pts.length / 2 && k < PREVIEW_MAX; i++) {
            const x = pts[i * 2], y = pts[i * 2 + 1];
            if ((x - l.x) ** 2 + (y - l.y) ** 2 < clear2) continue;
            if (k > 0 && (x - px) ** 2 + (y - py) ** 2 < PREVIEW_SPACING ** 2) continue;
            arr[k * 3] = px = x;
            arr[k * 3 + 1] = py = y;
            arr[k * 3 + 2] = 0.3;
            k++;
        }
        previewGeo.attributes.position.needsUpdate = true;
        previewGeo.setDrawRange(0, k);
    }

    // ---------- flow ----------
    function enterAim() {
        s.mode = 'aim';
        s.message = '';
        s.burnHeld = false;
        s.fast = false;
        sound.silence();
        flight = null;
        visualT = 0;
        placeBodies(0);
        s.aimDirty = true;
        // keep the last path as a faint guide
        const pts = trail.points();
        const arr = ghostGeo.attributes.position.array;
        const n = Math.min(pts.length / 2, GHOST_MAX);
        for (let i = 0; i < n; i++) {
            arr[i * 3] = pts[i * 2];
            arr[i * 3 + 1] = pts[i * 2 + 1];
            arr[i * 3 + 2] = 0;
        }
        ghostGeo.attributes.position.needsUpdate = true;
        ghostGeo.setDrawRange(0, n);
        trail.clear();
        wave.visible = false;
        target.visible = true;
    }

    function startLevel(i) {
        if (i < 0 || i >= LEVELS.length || i + 1 > progress.unlocked) return;
        buildLevel(i);
        enterAim();
        sound.levelStart();
    }

    function launch() {
        if (s.mode !== 'aim') return;
        s.attempts += 1;
        flight = createFlight(sys, s.angle, s.power);
        stepCount = 0;
        acc = 0;
        trail.clear();
        trail.push(flight.x, flight.y);
        s.mode = 'flight';
        s.message = '';
        arrow.visible = false;
        previewGeo.setDrawRange(0, 0);
        probe.visible = true;
        const h = sys.nodes[sys.home];
        particles.burst(flight.x, flight.y, 30, 0xffd27a, 7, 0.6);
        particles.burst(h.x + Math.cos(s.angle * DEG) * h.radius, h.y + Math.sin(s.angle * DEG) * h.radius, 16, 0xffffff, 4, 0.5);
        s.shake = 0.35;
        sound.launch(s.power);
    }

    function endFlight(status) {
        sound.setBurn(false);
        const ti = sys.targetIndex;
        if (status === 'won') {
            s.mode = 'won';
            s.fuelUsed = flight.fuelUsed;
            s.winStars = starsFor(level, s.attempts, flight.fuelUsed);
            const prev = progress.best[level.id];
            s.winNew = !prev || s.winStars > prev.stars;
            if (!prev || s.winStars > prev.stars || (s.winStars === prev.stars && s.attempts < prev.attempts)) {
                progress.best[level.id] = { stars: s.winStars, attempts: s.attempts };
            }
            progress.unlocked = Math.max(progress.unlocked, Math.min(s.level + 2, LEVELS.length));
            writeProgress(progress);
            particles.burst(nodePos[ti * 2], nodePos[ti * 2 + 1], 70, 0x5ff7d2, 12, 1.2);
            particles.burst(nodePos[ti * 2], nodePos[ti * 2 + 1], 30, 0xffffff, 6, 0.8);
            wave.position.set(nodePos[ti * 2], nodePos[ti * 2 + 1], 0.2);
            wave.visible = true;
            s.waveT = 0;
            probe.visible = false;
            sound.win();
            for (let k = 0; k < s.winStars; k++) sound.star(k);
        } else if (status === 'crash') {
            s.mode = 'result';
            s.resultTimer = RESULT_TIME;
            const body = level.bodies[flight.hit];
            s.message = `Crashed into ${body.id === level.home ? 'home' : body.id.replace(/-/g, ' ')}`;
            particles.burst(flight.x, flight.y, 60, 0xffa040, 10, 1.1);
            particles.burst(flight.x, flight.y, 30, body.glow, 6, 0.9);
            probe.visible = false;
            s.shake = 1.1;
            sound.crash();
        } else {
            s.mode = 'result';
            s.resultTimer = RESULT_TIME;
            s.message = flight.t >= 39.9 ? 'Lost: the probe drifted too long' : 'Lost in deep space';
            sound.lost();
        }
    }

    function updateFlight(dt) {
        acc += dt * (s.fast ? FAST_FORWARD : 1);
        let steps = 0;
        while (acc >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
            acc -= SIM_DT;
            steps++;
            const st = stepFlight(sys, flight, s.burnHeld);
            stepCount++;
            if (stepCount % TRAIL_EVERY === 0 || st !== 'flying') trail.push(flight.x, flight.y);
            if (st !== 'flying') {
                visualT = flight.t;
                placeBodies(visualT);
                endFlight(st);
                return;
            }
        }
        if (steps >= MAX_STEPS_PER_FRAME) acc = 0;
        visualT = flight.t;
        sound.setBurn(flight.burning);
        probe.position.set(flight.x, flight.y, 0.3);
        probe.userData.body.rotation.z = Math.atan2(flight.vy, flight.vx);
        const { flame } = probe.userData;
        flame.visible = flight.burning;
        if (flight.burning) {
            const f = 0.8 + Math.random() * 0.5;
            flame.scale.set(f, f * 1.3, f);
        }
    }

    // ---------- update ----------
    function update(dt) {
        s.time += dt;
        if (s.mode === 'select') {
            // attract: let the system turn behind the level list
            visualT = s.time * 0.5;
            placeBodies(visualT);
        } else if (s.mode === 'flight') {
            updateFlight(dt);
            placeBodies(visualT);
        } else if (s.mode === 'result') {
            s.resultTimer -= dt;
            if (s.resultTimer <= 0) enterAim();
        }
        updateAimVisuals();
        if (s.mode === 'select') {
            probe.visible = false;
            arrow.visible = false;
        }
        trail.update();

        // body spin and target pulse
        for (const m of bodyMeshes) m.userData.sphere.rotation.y += dt * m.userData.spin;
        if (target) {
            const u = target.userData;
            u.ring.rotation.z += dt * 0.8;
            u.ring2.rotation.z -= dt * 1.3;
            u.ring2.rotation.x = Math.sin(s.time * 1.1) * 0.6;
            u.core.rotation.y += dt * 2;
            u.core.rotation.x += dt * 1.1;
            u.glow.material.opacity = 0.4 + Math.sin(s.time * 3) * 0.15;
            u.glow.scale.setScalar(2.6 + Math.sin(s.time * 3) * 0.2);
        }
        probe.userData.glow.material.opacity = 0.7 + Math.sin(s.time * 8) * 0.2;
        if (wave.visible) {
            s.waveT += dt;
            const k = s.waveT / 1.2;
            wave.scale.setScalar(level.target.radius * (1 + k * 5));
            wave.material.opacity = Math.max(0, 0.9 * (1 - k));
            if (k >= 1) wave.visible = false;
        }

        particles.update(dt);
        if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 2.5);

        // camera eases toward its goal
        const g = cameraGoal();
        const k = 1 - Math.exp(-dt * 3);
        cam.x += (g.x - cam.x) * k;
        cam.y += (g.y - cam.y) * k;
        cam.d += (g.d - cam.d) * k;
        applyCamera();
    }

    // ---------- pointer aiming (drag back like a slingshot) ----------
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const ndc = new THREE.Vector2();
    function toWorld(clientX, clientY, out) {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        return ray.ray.intersectPlane(plane, out);
    }
    let drag = null; // { id, sx, sy, start: Vector3 }
    function onPointerDown(e) {
        sound.unlock();
        if (s.mode === 'aim') {
            const start = toWorld(e.clientX, e.clientY, new THREE.Vector3());
            if (!start) return;
            drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, start };
            try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        } else if (s.mode === 'flight' && sys.fuel > 0) {
            s.burnHeld = true;
            drag = { id: e.pointerId, burn: true };
        }
    }
    const tmpW = new THREE.Vector3();
    function onPointerMove(e) {
        if (!drag || drag.id !== e.pointerId || drag.burn || s.mode !== 'aim') return;
        const px = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
        if (px < 6) return;
        if (!toWorld(e.clientX, e.clientY, tmpW)) return;
        const dx = drag.start.x - tmpW.x, dy = drag.start.y - tmpW.y;
        const full = Math.min(viewW, viewH) * DRAG_FULL;
        const power = MIN_POWER + clamp(px / full, 0, 1) * (sys.maxPower - MIN_POWER);
        setAim(Math.atan2(dy, dx) / DEG, power);
    }
    function onPointerUp(e) {
        if (!drag || drag.id !== e.pointerId) return;
        if (drag.burn) s.burnHeld = false;
        drag = null;
    }
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', onPointerDown);
    cv.addEventListener('pointermove', onPointerMove);
    cv.addEventListener('pointerup', onPointerUp);
    cv.addEventListener('pointercancel', onPointerUp);

    // ---------- HUD ----------
    let lastHud = '';
    function pushHud() {
        const hud = {
            mode: s.mode,
            pausedFrom: s.pausedFrom,
            level: s.level + 1,
            levelCount: LEVELS.length,
            name: level ? level.name : '',
            hint: level ? level.hint : '',
            attempts: s.attempts,
            angle: s.angle.toFixed(1),
            power: s.power.toFixed(1),
            maxPower: sys ? sys.maxPower : 100,
            fuelMax: sys ? sys.fuel : 0,
            fuel: flight ? round1((flight.fuel / sys.fuel) * 100) : 100,
            burning: !!(flight && flight.burning),
            message: s.message,
            winStars: s.winStars,
            winNew: s.winNew,
            fuelUsed: round1(s.fuelUsed),
            view: s.view,
            fast: s.fast,
            hasNext: s.level + 1 < LEVELS.length,
            levels: LEVELS.map((l, i) => ({
                name: l.name,
                stars: progress.best[l.id] ? progress.best[l.id].stars : 0,
                unlocked: i < progress.unlocked,
            })),
        };
        const key = JSON.stringify(hud);
        if (key !== lastHud) {
            lastHud = key;
            onHud(hud);
        }
    }

    // ---------- loop ----------
    let rafId = 0;
    let last = performance.now();
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        if (s.mode !== 'paused') update(dt);
        renderer.render(scene, camera);
        pushHud();
    }

    buildLevel(s.level);
    resize();
    rafId = requestAnimationFrame(frame);

    // ---------- public API ----------
    const api = {
        resize,
        get mode() { return s.mode; },
        // aiming
        nudge(dAngle, dPower) {
            if (s.mode === 'aim') setAim(s.angle + dAngle, s.power + dPower);
        },
        setAim(angle, power) { if (s.mode === 'aim') setAim(angle, power); },
        // Space / Enter / the big button: launch while aiming, otherwise the
        // natural next step (next level on the win screen)
        primary() {
            if (s.mode === 'aim') launch();
            else if (s.mode === 'won') api.next();
            else if (s.mode === 'select') startLevel(Math.min(progress.unlocked, LEVELS.length) - 1);
        },
        launch,
        setBurn(on) { s.burnHeld = !!on && s.mode === 'flight'; },
        get canBurn() { return !!(sys && sys.fuel > 0); },
        setFast(on) { s.fast = !!on; },
        toggleFast() { s.fast = !s.fast; },
        restart() {
            if (s.mode === 'flight' || s.mode === 'result') { sound.click(); enterAim(); }
        },
        retry() {
            if (s.mode === 'won') { startLevel(s.level); }
        },
        next() {
            if (s.mode === 'won' && s.level + 1 < LEVELS.length) startLevel(s.level + 1);
            else if (s.mode === 'won') api.openSelect();
        },
        selectLevel(i) { startLevel(i); },
        openSelect() {
            if (s.mode === 'paused') s.mode = s.pausedFrom;
            sound.silence();
            s.burnHeld = false;
            if (flight) { trail.clear(); flight = null; }
            wave.visible = false;
            s.mode = 'select';
            s.message = '';
        },
        toggleView() {
            s.view = s.view === 'follow' ? 'system' : 'follow';
            try { localStorage.setItem(VIEW_KEY, s.view); } catch (e) { /* ignore */ }
        },
        togglePause() {
            if (s.mode === 'paused') {
                s.mode = s.pausedFrom;
                s.pausedFrom = null;
                last = performance.now();
            } else if (s.mode === 'aim' || s.mode === 'flight' || s.mode === 'result') {
                s.pausedFrom = s.mode;
                s.mode = 'paused';
                s.burnHeld = false;
                sound.silence();
            }
        },
        pause() {
            if (s.mode === 'aim' || s.mode === 'flight' || s.mode === 'result') api.togglePause();
            s.burnHeld = false;
            sound.silence();
        },
        unlockAudio() { sound.unlock(); },
        get muted() { return sound.muted; },
        setMuted(v) { sound.setMuted(v); },
        dispose() {
            if (import.meta.env.DEV && window.__orbitSlinger === api) delete window.__orbitSlinger;
            cancelAnimationFrame(rafId);
            rafId = 0;
            cv.removeEventListener('pointerdown', onPointerDown);
            cv.removeEventListener('pointermove', onPointerMove);
            cv.removeEventListener('pointerup', onPointerUp);
            cv.removeEventListener('pointercancel', onPointerUp);
            const audioCtx = sound.dispose();
            if (import.meta.env.DEV) window.__orbitSlingerLastAudio = audioCtx;
            clearLevel();
            scene.clear();
            assets.dispose();
            renderer.renderLists.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            if (cv.parentNode) cv.parentNode.removeChild(cv);
        },
    };
    // Test hook for the dev server only; stripped from production builds.
    if (import.meta.env.DEV) {
        api._debug = {
            state: s, camera, probe, particles, trail, progress, LEVELS,
            get flight() { return flight; },
            get sys() { return sys; },
            renderer,
            placeBodies,
            // run the game forward synchronously (for scripted screenshots)
            advance(seconds) {
                const n = Math.round(seconds * 60);
                for (let i = 0; i < n; i++) update(1 / 60);
            },
        };
        window.__orbitSlinger = api;
    }
    return api;
}
