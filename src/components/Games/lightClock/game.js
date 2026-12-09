// Light Clock: scene, simulation loop and teardown.
// createGame(container, panels, onHud) mounts a WebGL canvas into
// `container`. `panels` holds four DOM elements laid out by the page:
//   view   - the window onto the sky (the camera centres on it)
//   ship   - panel: the light clock in the ship frame
//   rest   - panel: the same clock in the station frame
//   length - panel: the station passing the ship
// The panels are drawn into the same canvas with scissored viewports at the
// elements' positions, so the page's layout decides where they go.
// Returns a small control API; call dispose() when the page is left.
import * as THREE from 'three';
import {
    BETA_MAX, gamma as gammaOf, contraction, doppler, photonHeight,
    createClockRun, stepClock, cruiseBeta, approachBeta,
} from './relativity.js';
import {
    createAssets, createSky, createClock, createTrail, createMarkers, createStation, createShipRuler,
} from './assets.js';
import { createSound } from './sound.js';

const TICK_WALL = 1.5; // wall-clock seconds per tick of station time t
const ACCEL = 1.6; // rapidity per second when the target speed changes
const CRUISE_PERIOD = 48; // s for a full 0 -> 0.99c -> 0 sweep
const STATION_SPEED = 0.9; // length panel: 100 m units per wall second at beta = 1
const STATION_REST_M = 100;
const LOOK_TIME = 0.7; // s to turn round
const HUD_INTERVAL = 0.08; // s between HUD pushes
const CLOCK_VIEW = { bottom: -0.42, top: 1.3 }; // clock panels, units of L
const LENGTH_VIEW = { bottom: -0.56, top: 0.56 }; // length panel, units of 100 m
const BG = 0x01020a;
const PANEL_BG = 0x060b18;
const DEG = 180 / Math.PI;

const smooth = (x) => x * x * (3 - 2 * x);

export function createGame(container, panels, onHud) {
    // ---------- renderer ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.autoClear = false;
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const assets = createAssets();
    const sound = createSound();

    // ---------- the sky ----------
    const skyScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 400);
    const sky = createSky(assets);
    sky.setPixelRatio(renderer.getPixelRatio());
    skyScene.add(sky.grid);
    skyScene.add(sky.stars);
    const qForward = new THREE.Quaternion();
    const qBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

    // ---------- panel scenes ----------
    const makePanel = () => {
        const scene = new THREE.Scene();
        const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
        return { scene, cam, rect: null };
    };
    const shipP = makePanel();
    const restP = makePanel();
    const lenP = makePanel();

    const shipClock = createClock(assets);
    shipP.scene.add(shipClock.group);
    const shipMarkers = createMarkers(assets, 200);
    shipP.scene.add(shipMarkers);
    // the photon's path in the ship frame: straight up and down
    const pathMat = assets.basic(0xffb347, { transparent: true, opacity: 0.35 });
    const shipPath = new THREE.Mesh(assets.plane, pathMat);
    shipPath.scale.set(0.012, 1, 1);
    shipPath.position.set(0, 0.5, -0.1);
    shipP.scene.add(shipPath);

    const restClock = createClock(assets);
    restP.scene.add(restClock.group);
    const restMarkers = createMarkers(assets, 120);
    restP.scene.add(restMarkers);
    const trail = createTrail(assets, 900);
    restP.scene.add(trail.line);

    const station = createStation(assets);
    station.position.y = -0.2;
    lenP.scene.add(station);
    const ruler = createShipRuler(assets);
    ruler.position.y = 0.16;
    lenP.scene.add(ruler);

    // ---------- state ----------
    const s = {
        beta: 0,
        target: 0.5,
        cruise: false,
        cruiseT: 0,
        back: false,
        look: 0, // 0 = forward, 1 = looking back
        beaming: true,
        grid: true,
        paused: false,
        run: createClockRun(),
        origin: 0, // trail rebase offset (station-frame x)
        shipShift: 0, // station markers' drift in the ship frame
        stationX: 0, // length panel
        flashShip: 0,
        flashStation: 0,
    };
    trail.push(0, 0);

    // ---------- layout ----------
    let W = 1, H = 1;
    const viewRect = { x: 0, y: 0, w: 1, h: 1 };
    function measure(el, out) {
        if (!el) return null;
        const c = container.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        out = out || {};
        out.x = r.left - c.left; out.y = r.top - c.top; out.w = r.width; out.h = r.height;
        return out.w > 2 && out.h > 2 ? out : null;
    }
    function resize() {
        W = Math.max(container.clientWidth, 1);
        H = Math.max(container.clientHeight, 1);
        renderer.setSize(W, H);
        sky.setPixelRatio(renderer.getPixelRatio());
    }
    // Centre the sky camera on the view box: a virtual frame centred there,
    // of which the canvas is an offset window. The field of view is ~100 deg
    // across the view box (less in tall boxes, max 80 deg vertically).
    let lastCam = '';
    function layoutCamera() {
        const v = measure(panels.view, viewRect) || { x: 0, y: 0, w: W, h: H };
        const key = `${W},${H},${v.x},${v.y},${v.w},${v.h}`;
        if (key === lastCam) return;
        lastCam = key;
        const aspect = v.w / v.h;
        const tanH = Math.min(Math.tan((100 / 2) / DEG) / aspect, Math.tan((80 / 2) / DEG));
        const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
        const fullW = 2 * Math.max(cx, W - cx), fullH = 2 * Math.max(cy, H - cy);
        camera.fov = 2 * Math.atan(tanH * fullH / v.h) * DEG;
        camera.aspect = fullW / fullH;
        camera.setViewOffset(fullW, fullH, fullW / 2 - cx, fullH / 2 - cy, W, H);
        camera.updateProjectionMatrix();
    }

    // ---------- simulation ----------
    function update(dt) {
        const b0 = s.beta;
        if (s.cruise) {
            s.cruiseT += dt;
            s.beta = cruiseBeta(s.cruiseT, CRUISE_PERIOD);
            s.target = s.beta;
        } else {
            s.beta = approachBeta(s.beta, s.target, ACCEL, dt);
        }
        const b1 = s.beta;
        const run = s.run;
        const tau0 = run.tau, t0 = run.t, x0 = run.x;
        stepClock(run, dt / TICK_WALL, b0, b1);

        // ticks: the same events in every panel
        if (Math.floor(run.tau) > Math.floor(tau0)) { s.flashShip = 1; sound.shipTick(); }
        if (Math.floor(run.t) > Math.floor(t0)) { s.flashStation = 1; sound.stationTick(); }
        s.flashShip = Math.max(0, s.flashShip - dt * 3);
        s.flashStation = Math.max(0, s.flashStation - dt * 3);

        // station-frame photon path, with exact corners at the bounces
        const dTau = run.tau - tau0;
        if (dTau > 0) {
            for (let k = Math.floor(2 * tau0) + 1; k <= Math.floor(2 * run.tau); k++) {
                const f = (k / 2 - tau0) / dTau;
                trail.push(x0 + f * (run.x - x0) - s.origin, photonHeight(k / 2));
            }
        }
        trail.push(run.x - s.origin, photonHeight(run.tau));
        if (run.x - s.origin > 200) { s.origin += 200; trail.shift(200); }

        // ship frame: station markers drift back at beta c (in proper time)
        s.shipShift = (s.shipShift + 2 * b1 * dTau) % 1e4;
        s.stationX -= b1 * STATION_SPEED * dt;

        const goal = s.back ? 1 : 0;
        if (s.look !== goal) {
            const step = dt / LOOK_TIME;
            s.look = Math.abs(goal - s.look) <= step ? goal : s.look + Math.sign(goal - s.look) * step;
        }
        sound.speed(b1);
    }

    // ---------- rendering ----------
    function panelCamera(p, view, centerX) {
        const h = view.top - view.bottom;
        const w = h * (p.rect.w / p.rect.h);
        p.cam.left = centerX - w / 2;
        p.cam.right = centerX + w / 2;
        p.cam.top = view.top;
        p.cam.bottom = view.bottom;
        p.cam.updateProjectionMatrix();
        return w;
    }
    function drawPanel(p) {
        const r = p.rect;
        renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
        renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
        renderer.setScissorTest(true);
        renderer.setClearColor(PANEL_BG, 1);
        renderer.clear();
        renderer.render(p.scene, p.cam);
    }

    function render() {
        const g = gammaOf(s.beta);
        const k = 1 / g;
        const run = s.run;
        const h = photonHeight(run.tau);

        // sky
        layoutCamera();
        sky.setSpeed(s.beta, g);
        sky.setBeaming(s.beaming);
        sky.grid.visible = s.grid;
        camera.quaternion.slerpQuaternions(qForward, qBack, smooth(s.look));
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, W, H);
        renderer.setClearColor(BG, 1);
        renderer.clear();
        renderer.render(skyScene, camera);

        // ship frame: clock at rest, station markers contracted and drifting
        shipP.rect = measure(panels.ship, shipP.rect);
        if (shipP.rect) {
            const w = panelCamera(shipP, CLOCK_VIEW, 0);
            shipClock.setContraction(1);
            shipClock.photon.position.set(0, h, 0);
            shipClock.flash(s.flashShip);
            const period = 2 * k;
            const start = Math.floor((-w / 2) / period) * period - period;
            shipMarkers.scale.x = k;
            shipMarkers.position.x = start - (s.shipShift % period);
            drawPanel(shipP);
        }

        // station frame: the clock moves right and is contracted
        restP.rect = measure(panels.rest, restP.rect);
        if (restP.rect) {
            const x = run.x - s.origin;
            const view = CLOCK_VIEW.top - CLOCK_VIEW.bottom;
            const w = view * (restP.rect.w / restP.rect.h);
            const cx = x - 0.2 * w;
            panelCamera(restP, CLOCK_VIEW, cx);
            restClock.group.position.x = x;
            restClock.setContraction(k);
            restClock.photon.position.set(0, h, 0);
            restClock.flash(s.flashShip);
            restMarkers.position.x = Math.floor((cx - w / 2) / 2) * 2 - 2;
            trail.update();
            drawPanel(restP);
        }

        // length: the station (100 m at rest) passes the ship's 100 m ruler
        lenP.rect = measure(panels.length, lenP.rect);
        if (lenP.rect) {
            const w = panelCamera(lenP, LENGTH_VIEW, 0);
            const half = 0.5 * k;
            if (s.stationX + half < -w / 2 - 0.1) s.stationX = w / 2 + half + 0.1;
            station.scale.x = k;
            station.position.x = s.stationX;
            drawPanel(lenP);
        }
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, W, H);
    }

    // ---------- HUD ----------
    let hudTimer = 0;
    let lastHud = '';
    function pushHud(force) {
        const g = gammaOf(s.beta);
        const run = s.run;
        const hud = {
            beta: s.beta.toFixed(3),
            target: s.target,
            gamma: g < 10 ? g.toFixed(3) : g.toFixed(2),
            inv: (1 / g).toFixed(3),
            tau: run.tau.toFixed(1),
            t: run.t.toFixed(1),
            ratio: run.t > 0 ? (run.tau / run.t).toFixed(3) : '1.000',
            side: (Math.acos(s.beta) * DEG).toFixed(1),
            dAhead: doppler(1, s.beta).toFixed(2),
            dBehind: doppler(-1, s.beta).toFixed(2),
            measured: (STATION_REST_M * contraction(s.beta)).toFixed(1),
            flashShip: Math.round(s.flashShip * 10) / 10,
            flashStation: Math.round(s.flashStation * 10) / 10,
            cruise: s.cruise,
            back: s.back,
            beaming: s.beaming,
            grid: s.grid,
            paused: s.paused,
        };
        const key = JSON.stringify(hud);
        if (force || key !== lastHud) {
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
        if (!s.paused) update(dt);
        render();
        hudTimer -= dt;
        if (hudTimer <= 0) { hudTimer = HUD_INTERVAL; pushHud(); }
    }

    resize();
    rafId = requestAnimationFrame(frame);

    // ---------- public API ----------
    const api = {
        resize,
        get paused() { return s.paused; },
        setTarget(b) {
            s.cruise = false;
            s.target = Math.min(Math.max(+b || 0, 0), BETA_MAX);
            pushHud(true);
        },
        nudge(d) { api.setTarget(s.target + d); },
        toggleCruise() {
            s.cruise = !s.cruise;
            // start the sweep at the current speed, on its way up
            if (s.cruise) {
                const phase = Math.atanh(s.beta) / Math.atanh(BETA_MAX);
                s.cruiseT = (Math.acos(1 - 2 * phase) / (2 * Math.PI)) * CRUISE_PERIOD;
            }
            sound.click();
            pushHud(true);
        },
        toggleBack() { s.back = !s.back; sound.click(); pushHud(true); },
        toggleBeaming() { s.beaming = !s.beaming; sound.click(); pushHud(true); },
        toggleGrid() { s.grid = !s.grid; sound.click(); pushHud(true); },
        resetClocks() {
            s.run = createClockRun();
            s.origin = 0;
            s.shipShift = 0;
            trail.clear();
            trail.push(0, 0);
            sound.click();
            pushHud(true);
        },
        togglePause() {
            s.paused = !s.paused;
            if (s.paused) sound.silence();
            last = performance.now();
            pushHud(true);
        },
        pause() {
            if (!s.paused) api.togglePause();
        },
        unlockAudio() { sound.unlock(); },
        get muted() { return sound.muted; },
        setMuted(v) { sound.setMuted(v); },
        dispose() {
            if (import.meta.env.DEV && window.__lightClock === api) delete window.__lightClock;
            cancelAnimationFrame(rafId);
            rafId = 0;
            const audioCtx = sound.dispose();
            if (import.meta.env.DEV) window.__lightClockLastAudio = audioCtx;
            [skyScene, shipP.scene, restP.scene, lenP.scene].forEach((sc) => sc.clear());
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
            state: s, camera, renderer, sky,
            // jump straight to a speed (no acceleration)
            setBeta(b) { s.cruise = false; s.target = s.beta = Math.min(Math.max(b, 0), BETA_MAX); },
            setLook(back) { s.back = !!back; s.look = back ? 1 : 0; },
            // run the simulation forward synchronously (for scripted screenshots)
            advance(seconds) {
                const n = Math.round(seconds * 60);
                for (let i = 0; i < n; i++) update(1 / 60);
            },
            get sound() { return sound._debug; },
        };
        window.__lightClock = api;
    }
    pushHud(true);
    return api;
}
