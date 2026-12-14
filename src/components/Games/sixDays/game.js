// Six Days: scene, time playback and teardown.
// createGame(container, onHud) mounts a WebGL canvas into `container` (the
// page sizes it) and shows the globe at a point on the timeline. The page
// drives the time with setU(u) (u = 0 at 4.5 Ga, 1 at the end of day 6, 11.7 ka; see timeline.js)
// and receives HUD updates through onHud. Call dispose() when leaving.
// opts.sound: a shared sound (sound.js) owned by the page; without it the
// globe makes and disposes its own.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { stateAt, tOf, uOf, extinctionCue, dayAt, epochAt, EXTINCTIONS, DAYS, formatAgo, clamp01, T_END } from './timeline.js';
import { createAssets, createGlobe } from './assets.js';
import { createStarSphere } from '../swarmHarvest/assets.js';
import { createSound } from './sound.js';

const PLAY_SECONDS = 80; // a full 4.5 Ga -> 11.7 ka sweep
const SPIN = 0.07; // rad/s of the globe's stylized turn
const FOV = 38;
const FIT_RADIUS = 1.32; // globe + atmosphere, with a margin
const HUD_INTERVAL = 0.05;
const START_U = uOf(4.0e9);
const DAY_US = DAYS.slice(1).map((d) => uOf(d.openFrom));
const EXT_US = EXTINCTIONS.map((e) => uOf(e.T));

export function createGame(container, onHud, opts = {}) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x01020a, 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const assets = createAssets();
    const ownSound = !opts.sound;
    const sound = opts.sound || createSound();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 1000);
    const stars = createStarSphere(assets, 2200, 400);
    scene.add(stars);
    const globe = createGlobe(assets);
    scene.add(globe.group);
    globe.spin.rotation.y = -1.2; // the Atlantic side (Pangaea) faces the viewer

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.7;
    controls.target.set(0, 0, 0);

    // distance that fits the globe in the smaller field of view
    function fitDistance() {
        const aspect = camera.aspect;
        const vHalf = THREE.MathUtils.degToRad(FOV / 2);
        const hHalf = Math.atan(Math.tan(vHalf) * aspect);
        return FIT_RADIUS / Math.sin(Math.min(vHalf, hHalf));
    }
    let fitted = false;
    function resize() {
        const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        const d = fitDistance();
        controls.minDistance = d * 0.5;
        controls.maxDistance = d * 2.2;
        if (!fitted) {
            camera.position.set(0, d * 0.22, d * 0.975);
            fitted = true;
        } else {
            const cur = camera.position.length();
            camera.position.setLength(Math.min(Math.max(cur, controls.minDistance), controls.maxDistance));
        }
        controls.update();
    }
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    if (ro) ro.observe(container);

    // ---------- state ----------
    const s = {
        u: START_U,
        playing: false,
        hidden: false,
        time: 0, // seconds of animation (clouds, magma)
        autoRotate: true,
        lastInteract: -10,
        fly: null, // { from, to, t, dur, done }
    };
    let state = stateAt(s.u);
    let cue = extinctionCue(s.u);
    let hudTimer = 0;

    controls.addEventListener('start', () => { s.lastInteract = s.time; });

    function pushHud(force) {
        if (!force && hudTimer > 0) return;
        hudTimer = HUD_INTERVAL;
        const T = tOf(s.u);
        onHud({
            u: s.u,
            T,
            ago: formatAgo(T),
            // the axis ends at the end of the last glacial period: show that
            // epoch there, not the Holocene that starts at the same moment
            epoch: epochAt(s.u >= 1 ? T_END + 1 : T),
            day: dayAt(T),
            cue: cue.index,
            cueStrength: cue.strength,
            playing: s.playing,
        });
    }

    function crossed(list, a, b) {
        const lo = Math.min(a, b), hi = Math.max(a, b);
        return list.some((x) => x > lo && x <= hi);
    }

    function setU(u, fromPlay, quiet) {
        const prev = s.u;
        s.u = clamp01(u);
        // sounds only for gradual moves, not jumps
        if (!quiet && Math.abs(s.u - prev) < 0.03) {
            if (crossed(EXT_US, prev, s.u)) sound.extinction();
            if (crossed(DAY_US, prev, s.u)) sound.day();
        }
        state = stateAt(s.u);
        cue = extinctionCue(s.u);
        if (!fromPlay) pushHud(true);
    }

    function update(dt) {
        s.time += dt;
        hudTimer -= dt;
        if (s.fly) {
            const f = s.fly;
            f.t = Math.min(f.dur, f.t + dt);
            const k = f.t / f.dur, e = k * k * (3 - 2 * k);
            setU(f.from + (f.to - f.from) * e, true, true);
            globe.spin.rotation.y += dt * 2.2 * Math.sin(Math.PI * k); // a flourish of spin
            if (f.t >= f.dur) { s.fly = null; pushHud(true); if (f.done) f.done(); }
        }
        if (s.playing) {
            const next = s.u + dt / PLAY_SECONDS;
            setU(next, true);
            if (s.u >= 1) { s.playing = false; sound.stopAll(); pushHud(true); }
        }
        // auto-rotation pauses for a moment after the viewer turns the globe
        const idle = s.time - s.lastInteract > 4;
        if (s.autoRotate && idle) globe.spin.rotation.y += SPIN * dt;
        globe.clouds.rotation.y += 0.004 * dt;
        globe.setTime(s.time);
        globe.apply(state, cue.strength);
        controls.update();
        pushHud(false);
    }

    let rafId = 0;
    let last = performance.now();
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        update(dt);
        renderer.render(scene, camera);
    }
    function start() {
        if (rafId) return;
        last = performance.now();
        rafId = requestAnimationFrame(frame);
    }
    function stop() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
    }
    start();

    const api = {
        get u() { return s.u; },
        get playing() { return s.playing; },
        setU(u) { setU(u, false); },
        nudge(du) { if (s.playing) { s.playing = false; sound.stopAll(); } setU(s.u + du, false); },
        togglePlay() {
            s.playing = !s.playing;
            if (!s.playing) sound.stopAll();
            if (s.playing && s.u >= 1) setU(0, false);
            sound.click();
            pushHud(true);
        },
        stopPlay() {
            if (s.playing) { s.playing = false; sound.stopAll(); pushHud(true); }
        },
        // animate the globe to u over `seconds`, then call done
        flyTo(u, seconds = 1.4, done = null) {
            s.playing = false;
            s.fly = { from: s.u, to: clamp01(u), t: 0, dur: Math.max(0.01, seconds), done };
            sound.day();
        },
        cancelFly() { s.fly = null; },
        toggleAutoRotate() { s.autoRotate = !s.autoRotate; return s.autoRotate; },
        // hidden tab: stop playback and rendering; visible again: render
        pause() {
            s.playing = false;
            if (s.fly) { const f = s.fly; s.fly = null; setU(f.to, false); if (f.done) f.done(); }
            s.hidden = true;
            sound.stopAll();
            stop();
            pushHud(true);
        },
        resume() {
            if (!s.hidden) return;
            s.hidden = false;
            start();
        },
        resize,
        unlockAudio() { sound.unlock(); },
        get muted() { return sound.muted; },
        setMuted(v) { sound.setMuted(v); },
        dispose() {
            if (import.meta.env.DEV && window.__sixDays === api) delete window.__sixDays;
            stop();
            if (ro) ro.disconnect();
            controls.dispose();
            if (ownSound) {
                const audioCtx = sound.dispose();
                if (import.meta.env.DEV) window.__sixDaysLastAudio = audioCtx;
            } else sound.stopAll();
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
            state: s, camera, controls, renderer, globe,
            get globeState() { return state; },
            setT(T) { setU(uOf(T), false); },
            advance(seconds) {
                const n = Math.round(seconds * 60);
                for (let i = 0; i < n; i++) update(1 / 60);
            },
            renderNow() { renderer.render(scene, camera); },
            get sound() { return sound._debug; },
        };
        window.__sixDays = api;
    }
    pushHud(true);
    return api;
}
