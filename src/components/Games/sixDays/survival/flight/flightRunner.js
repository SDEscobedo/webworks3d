// Six Days, day 1: runs one craft mission in the browser. It owns a WebGL
// canvas, the level's logic (stepped at FIXED_DT) and its view, maps the
// flight controls (keys, on-screen stick and buttons) to the level, turns
// the level's events into sounds and effects, and lowers the render quality
// when frames are slow. Loaded on demand (dynamic import) with its views.
//   const r = createFlightRunner(container, level, { sound, seed, onHud, onOutcome });
//   r.setStick(x, y), r.setButton(name, down), r.key(code, down),
//   r.pause() / r.resume(), r.dispose() when leaving.
import * as THREE from 'three';
import { FIXED_DT } from '../core.js';
import { createAssets } from '../../assets.js';
import { evaluateShot, viewOf, CRAFT } from './craft.js';
import { createDay1AView } from './view1a.js';
import { createDay1BView } from './view1b.js';

const VIEWS = { day1a: createDay1AView, day1b: createDay1BView };
const HUD_INTERVAL = 0.08;
// keys -> [steer, throttle, climb]
const AXES = {
    KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0],
    KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0],
    KeyE: [0, 0, 1], KeyR: [0, 0, 1], KeyQ: [0, 0, -1], KeyF: [0, 0, -1],
};
const BUTTONS = { Space: 'camera', ShiftLeft: 'boost', ShiftRight: 'boost', KeyX: 'boost', KeyC: 'sonar', KeyL: 'light' };
const SOUND_FOR = {
    shutter: 'shutter', sonar: 'sonar', echo: 'echo', impact: 'impact', boost: 'dash', splash: 'splash', denied: 'denied',
    disturb: 'disturb', scrape: 'hit', lightning: 'thunder', portal: 'portal', entry: 'entry', frame: 'focus', light: 'click',
    overheat: 'warn', gust: 'updraft', plume: 'burn', win: 'win', lose: 'lose', sunPhoto: 'shelter',
};

export function createFlightRunner(container, level, { sound, seed = (Date.now() % 100000) + 1, onHud = () => {}, onOutcome = () => {} } = {}) {
    const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    const quality = { level: touch ? 1 : 2, particles: touch ? 0.6 : 1 };
    const renderer = new THREE.WebGLRenderer({ antialias: !touch, powerPreference: 'high-performance' });
    let pixelRatio = Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const assets = createAssets();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 2400);
    const sim = level.createSim(seed);
    const view = VIEWS[level.view](assets, scene, camera, sim, renderer, quality);

    let W = 1, H = 1;
    function resize() {
        W = Math.max(1, container.clientWidth); H = Math.max(1, container.clientHeight);
        renderer.setSize(W, H);
        camera.aspect = W / H;
        view.setBaseFov(W / H < 0.8 ? 74 : 60);
        camera.updateProjectionMatrix();
    }
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);

    // ---------- input ----------
    const keys = new Set();
    const stick = { x: 0, y: 0 };
    const held = { camera: false, boost: false, climbUp: false, climbDown: false };
    const edges = { sonar: false, light: false };
    const keyHeld = { camera: false, boost: false };
    const input = { mx: 0, my: 0, climb: 0, camera: false, boost: false, sonar: false, light: false };
    function readInput() {
        let sx = stick.x, sy = stick.y, cl = (held.climbUp ? 1 : 0) - (held.climbDown ? 1 : 0);
        for (const k of keys) { const d = AXES[k]; if (d) { sx += d[0]; sy += d[1]; cl += d[2]; } }
        input.mx = Math.max(-1, Math.min(1, sx));
        input.my = Math.max(-1, Math.min(1, sy));
        input.climb = Math.max(-1, Math.min(1, cl));
        input.camera = held.camera || keyHeld.camera;
        input.boost = held.boost || keyHeld.boost;
        input.sonar = edges.sonar; input.light = edges.light;
        edges.sonar = edges.light = false;
        return input;
    }

    // ---------- loop ----------
    let paused = false, hidden = false, reported = false, autoBot = false;
    let acc = 0, time = 0, hudTimer = 0;
    let flashT = 0, lastResult = null, resultT = 0, disturbT = 0, hurtT = 0, entryT = 0;
    // frame timing for the quality governor and the report
    const ft = { n: 0, sum: 0, worst: 0, samples: [] };
    let govT = 0, govN = 0, govSum = 0;

    function previewShot() {
        const c = sim.craft;
        if (!c.framing || !c.target) return null;
        const s = c.target;
        const q = evaluateShot(c, s, sim.lightFor(s));
        const v = viewOf(c, s);
        return { title: s.title || 'The Sun', stars: q.stars, q: q.q, dist: Math.round(v.dist), parts: q.parts };
    }
    function pushHud(force) {
        if (!force && hudTimer > 0) return;
        hudTimer = HUD_INTERVAL;
        const c = sim.craft;
        onHud({
            phase: sim.phase, caption: sim.caption, t: sim.t,
            hull: sim.hull, energy: c.energy, battery: c.battery, light: c.light,
            heat: sim.heat ?? null, shade: !!sim.inShade, wet: c.wet,
            entries: sim.entries.length, need: sim.need || 0, species: sim.species || 0,
            framing: c.framing, focus: c.focus, steady: c.steady, preview: previewShot(),
            sonarReady: c.sonarCd <= 0 && c.energy >= CRAFT.sonarCost, boostReady: c.energy >= CRAFT.boostCost,
            result: resultT > 0 ? lastResult : null, flash: flashT > 0,
            disturb: disturbT > 0, hurt: hurtT > 0, newEntry: entryT > 0 ? sim.entries[sim.entries.length - 1] : null,
            markers: view.markers(W, H),
            altitude: Math.round(c.y), speed: Math.round(c.speed),
            remaining: sim.need && sim.phase === 'explore' ? sim.need - sim.entries.length : 0,
            gust: sim.gust && !sim.gust.on ? 1 : 0,
            paused,
        });
    }
    function handle(events) {
        for (const e of events) {
            const s = SOUND_FOR[e.type];
            if (s && sound && sound[s]) sound[s](e);
            if (e.type === 'shutter') {
                flashT = 0.18; resultT = 2.2;
                const site = sim.sites.find((x) => x.id === e.id);
                lastResult = { stars: e.stars, q: e.q, id: e.id, title: site ? site.title : e.id === 'sun' ? 'The Sun' : '' };
            }
            if (e.type === 'disturb') disturbT = 1.6;
            if (e.type === 'hurt') hurtT = 0.4;
            if (e.type === 'entry' && e.isNew) entryT = 2.5;
            if (e.type === 'phase' && sound) sound.stage();
            if (e.type === 'debrisWarn' && sound && Math.hypot(e.x - sim.craft.x, e.z - sim.craft.z) < 45) sound.warn();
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
            flashT -= dt; resultT -= dt; disturbT -= dt; hurtT -= dt; entryT -= dt;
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
    // lower the pixel ratio (and particles) when frames are slow
    function governor(ms) {
        govN++; govSum += ms; govT += ms;
        if (govT < 2500) return;
        const avg = govSum / govN;
        govT = govN = govSum = 0;
        if (avg > 26 && pixelRatio > 0.75) {
            pixelRatio = Math.max(0.75, pixelRatio * 0.8);
            renderer.setPixelRatio(pixelRatio);
            resize();
            quality.particles = Math.max(0.4, quality.particles * 0.8);
        }
    }

    let rafId = 0, last = performance.now();
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const ms = now - last;
        const dt = Math.min(ms / 1000, 0.1);
        last = now;
        update(dt);
        renderer.render(scene, camera);
        if (!paused && ms > 0 && ms < 500) {
            ft.n++; ft.sum += ms; ft.worst = Math.max(ft.worst, ms);
            if (ft.samples.length < 2000) ft.samples.push(ms);
            governor(ms);
        }
    }
    function start() { if (!rafId) { last = performance.now(); rafId = requestAnimationFrame(frame); } }
    function stop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
    start();

    function clearInput() {
        keys.clear(); stick.x = stick.y = 0;
        held.camera = held.boost = held.climbUp = held.climbDown = false;
        keyHeld.camera = keyHeld.boost = false;
    }

    const api = {
        level,
        get sim() { return sim; },
        get paused() { return paused; },
        setStick(x, y) { stick.x = x; stick.y = y; },
        // on-screen buttons: camera, boost, climbUp, climbDown (held); sonar, light (taps)
        setButton(name, down) {
            if (name === 'sonar' || name === 'light') { if (down) edges[name] = true; return; }
            if (name in held) held[name] = !!down;
        },
        key(code, down) {
            if (AXES[code]) { if (down) keys.add(code); else keys.delete(code); return true; }
            const b = BUTTONS[code];
            if (!b) return false;
            if (b === 'sonar' || b === 'light') { if (down) edges[b] = true; } else keyHeld[b] = !!down;
            return true;
        },
        pause() {
            if (paused) return;
            paused = true;
            clearInput();
            if (sound) sound.stopAll();
            pushHud(true);
        },
        resume() { if (!paused) return; paused = false; acc = 0; pushHud(true); },
        hide() { hidden = true; api.pause(); stop(); },
        show() { if (hidden) { hidden = false; start(); } },
        frameStats() {
            const s = ft.samples.slice().sort((x, y) => x - y);
            return { frames: ft.n, avg: ft.n ? ft.sum / ft.n : 0, p95: s.length ? s[Math.floor(s.length * 0.95)] : 0, worst: ft.worst, pixelRatio, particles: quality.particles };
        },
        dispose() {
            stop();
            if (ro) ro.disconnect();
            if (sound) sound.stopAll();
            scene.traverse((o) => { if (o.isInstancedMesh && o.dispose) o.dispose(); });
            scene.clear();
            scene.environment = null;
            assets.dispose();
            renderer.renderLists.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
            if (import.meta.env.DEV && window.__sixDaysLevel === api) delete window.__sixDaysLevel;
        },
    };
    if (import.meta.env.DEV) {
        api._debug = {
            sim, camera, renderer, scene, view,
            advance(seconds, useBot = true) {
                const n = Math.round(seconds / FIXED_DT);
                for (let i = 0; i < n && sim.phase !== 'outcome'; i++) {
                    sim.step(useBot ? level.bot(sim) : { mx: 0, my: 0, climb: 0 }, FIXED_DT);
                    for (const e of sim.drainEvents()) view.event(e, sim);
                    if (i % 6 === 0) view.update(sim, FIXED_DT * 6, time += FIXED_DT * 6);
                }
                view.update(sim, 1 / 60, time += 1 / 60);
            },
            setBot(v) { autoBot = !!v; },
            renderNow(dt = 1 / 60) { view.update(sim, dt, time += dt); renderer.render(scene, camera); },
            // render from a given camera (relative to the craft when rel)
            renderFrom(px, py, pz, lx, ly, lz, rel = true, fov = 0) {
                view.update(sim, 1 / 60, time += 1 / 60);
                const c = sim.craft, o = rel ? [c.x, c.y, c.z] : [0, 0, 0];
                camera.position.set(o[0] + px, o[1] + py, o[2] + pz);
                camera.lookAt(o[0] + lx, o[1] + ly, o[2] + lz);
                if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
                view.showCraft && view.showCraft(true);
                renderer.render(scene, camera);
            },
        };
        window.__sixDaysLevel = api;
    }
    pushHud(true);
    return api;
}
