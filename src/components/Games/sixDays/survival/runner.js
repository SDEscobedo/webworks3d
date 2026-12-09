// Six Days survival: runs one creature level in the browser (the craft
// missions of day 1 run in flight/flightRunner.js). It owns a WebGL canvas,
// the level's logic (stepped at FIXED_DT) and its view, maps the one control
// scheme (move + action) to the level, and turns the level's events into
// sounds and effects. The page drives it:
//   const r = createLevelRunner(container, level, { sound, seed, onHud, onOutcome });
//   r.setStick(x, y) / r.setAction(down) (on-screen controls), r.key(code, down),
//   r.pause() / r.resume(), r.dispose() when leaving.
import * as THREE from 'three';
import { FIXED_DT } from './core.js';
import { createAssets } from '../assets.js';
import { createDay5View } from './view5.js';

// the views of the playable levels, by the key in levels.js
const VIEWS = { day5: createDay5View };

const HUD_INTERVAL = 0.08;
const KEYS = {
    KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const SOUND_FOR = {
    eat: 'eat', catch: 'eat', bite: 'bite', divide: 'divide', denied: 'denied', dash: 'dash', hit: 'hit',
    uvWarn: 'warn', uv: 'uv', burn: 'burn', splash: 'splash', sink: 'sink', updraft: 'updraft', chase: 'chase',
    impact: 'impact', debris: 'debris', shelter: 'shelter', stage: 'stage', toAir: 'stage', win: 'win', lose: 'lose',
};

export function createLevelRunner(container, level, { sound, seed = (Date.now() % 100000) + 1, onHud = () => {}, onOutcome = () => {} } = {}) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const assets = createAssets();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 1200);
    const sim = level.createSim(seed);
    const view = VIEWS[level.view](assets, scene, camera, sim);

    function resize() {
        const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
        renderer.setSize(w, h);
        camera.aspect = w / h;
        // keep the horizontal view wide enough on a portrait phone
        camera.fov = w / h < 0.8 ? 70 : 55;
        camera.updateProjectionMatrix();
    }
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);

    // ---------- input: keys, on-screen stick, mouse steering ----------
    const keys = new Set();
    const stick = { x: 0, y: 0 };
    const mouse = { down: false, x: 0, y: 0 };
    let actionUi = false, actionKey = false;
    const input = { mx: 0, my: 0, action: false };
    const pv = new THREE.Vector3();
    function readInput() {
        let sx = stick.x, sy = stick.y;
        for (const k of keys) { const d = KEYS[k]; if (d) { sx += d[0]; sy += d[1]; } }
        if (mouse.down) {
            // steer toward the pointer, from the player's place on screen
            pv.copy(view.focus).project(camera);
            const r = renderer.domElement.getBoundingClientRect();
            const px = (pv.x * 0.5 + 0.5) * r.width, py = (0.5 - pv.y * 0.5) * r.height;
            const dx = mouse.x - px, dy = py - mouse.y, d = Math.hypot(dx, dy);
            if (d > 12) { const k = Math.min(1, d / 90); sx += dx / d * k; sy += dy / d * k; }
        }
        const m = Math.hypot(sx, sy);
        if (m > 1) { sx /= m; sy /= m; }
        const f = view.forward; // camera facing on the sea plane
        const wx = f.x * sy - f.z * sx, wz = f.z * sy + f.x * sx;
        input.mx = wx; input.my = -wz;
        input.action = actionUi || actionKey;
        return input;
    }
    const cv = renderer.domElement;
    const onDown = (e) => {
        if (e.pointerType !== 'mouse') return;
        if (e.button === 2) { actionKey = true; return; }
        if (e.button !== 0) return;
        mouse.down = true; mouse.x = e.offsetX; mouse.y = e.offsetY;
        try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    const onMove = (e) => { if (e.pointerType === 'mouse') { mouse.x = e.offsetX; mouse.y = e.offsetY; } };
    const onUp = (e) => {
        if (e.pointerType !== 'mouse') return;
        if (e.button === 2) actionKey = false; else mouse.down = false;
    };
    const onCtx = (e) => e.preventDefault();
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('contextmenu', onCtx);

    // ---------- loop ----------
    let paused = false, hidden = false, reported = false;
    let autoBot = false; // dev test hook only
    let acc = 0, time = 0, hudTimer = 0;
    function actionLabel() {
        const c = level.controls;
        if (sim.phase === 'crisis' || sim.phase === 'crisisWarning') return c.crisisAction || c.action;
        if (sim.stage === 'air' || sim.stage === 'toAir') return c.airAction || c.action;
        return c.action;
    }
    function pushHud(force) {
        if (!force && hudTimer > 0) return;
        hudTimer = HUD_INTERVAL;
        onHud({
            phase: sim.phase,
            stage: sim.stage || '',
            caption: sim.caption,
            survival: sim.survival,
            growth: sim.phase === 'flourish' ? sim.growth : sim.growthAtCrisis,
            remaining: sim.phase === 'crisis' && sim.crisisLeft != null ? sim.crisisLeft : sim.remaining,
            gauge: sim.gauge ? { ...sim.gauge } : null,
            threat: sim.threat || 0,
            warn: sim.uvWarn || 0,
            action: actionLabel(),
            paused,
        });
    }
    function handle(events) {
        for (const e of events) {
            const s = SOUND_FOR[e.type];
            if (s && sound) sound[s]();
            if (e.type === 'phase' && e.phase === 'crisisWarning' && sound) sound.warn();
            if (e.type === 'phase' && e.phase === 'crisis' && sound) sound.day();
            view.event(e, sim);
        }
    }
    function update(dt) {
        if (!paused) {
            acc += dt;
            let n = 0;
            while (acc >= FIXED_DT && n < 8) {
                sim.step(autoBot ? level.bot(sim) : readInput(), FIXED_DT);
                acc -= FIXED_DT;
                n++;
                handle(sim.drainEvents());
            }
            if (n === 8) acc = 0;
            time += dt;
        }
        hudTimer -= dt;
        view.update(sim, paused ? 0 : dt, time);
        pushHud(false);
        if (sim.outcome && !reported) {
            reported = true;
            pushHud(true);
            onOutcome(sim.outcome);
        }
    }

    let rafId = 0, last = performance.now();
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        update(dt);
        renderer.render(scene, camera);
    }
    function start() { if (!rafId) { last = performance.now(); rafId = requestAnimationFrame(frame); } }
    function stop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
    start();

    function clearInput() { keys.clear(); stick.x = stick.y = 0; actionUi = actionKey = false; mouse.down = false; }

    const api = {
        level,
        get sim() { return sim; },
        get paused() { return paused; },
        setStick(x, y) { stick.x = x; stick.y = y; },
        setAction(down) { actionUi = !!down; },
        // keyboard: returns true if the key belongs to the game
        key(code, down) {
            if (KEYS[code]) { if (down) keys.add(code); else keys.delete(code); return true; }
            if (code === 'Space' || code === 'Enter' || code === 'KeyJ') { actionKey = down; return true; }
            return false;
        },
        pause() {
            if (paused) return;
            paused = true;
            clearInput();
            if (sound) sound.stopAll();
            pushHud(true);
        },
        resume() {
            if (!paused) return;
            paused = false;
            acc = 0;
            pushHud(true);
        },
        // hidden tab: stop rendering too
        hide() { hidden = true; api.pause(); stop(); },
        show() { if (hidden) { hidden = false; start(); } },
        dispose() {
            stop();
            if (ro) ro.disconnect();
            cv.removeEventListener('pointerdown', onDown);
            cv.removeEventListener('pointermove', onMove);
            cv.removeEventListener('pointerup', onUp);
            cv.removeEventListener('pointercancel', onUp);
            cv.removeEventListener('contextmenu', onCtx);
            if (sound) sound.stopAll();
            scene.traverse((o) => { if (o.isInstancedMesh && o.dispose) o.dispose(); });
            scene.clear();
            assets.dispose();
            renderer.renderLists.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            if (cv.parentNode) cv.parentNode.removeChild(cv);
            if (import.meta.env.DEV && window.__sixDaysLevel === api) delete window.__sixDaysLevel;
        },
    };
    // Test hook for the dev server only; stripped from production builds.
    if (import.meta.env.DEV) {
        api._debug = {
            sim, camera, renderer, scene,
            // advance the level by `seconds`, with the level's bot or idle
            advance(seconds, useBot = true) {
                const n = Math.round(seconds / FIXED_DT);
                for (let i = 0; i < n && sim.phase !== 'outcome'; i++) {
                    sim.step(useBot ? level.bot(sim) : { mx: 0, my: 0, action: false }, FIXED_DT);
                    const ev = sim.drainEvents();
                    for (const e of ev) view.event(e, sim);
                }
                view.update(sim, 1 / 60, time += 1 / 60);
            },
            setBot(v) { autoBot = !!v; },
            renderNow() { view.update(sim, 1 / 60, time); renderer.render(scene, camera); },
        };
        window.__sixDaysLevel = api;
    }
    pushHud(true);
    return api;
}
