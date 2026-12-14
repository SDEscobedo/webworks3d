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
import { createDay1View } from './view1.js';
import { createDay2View } from './view2.js';
import { createDay3View } from './view3.js';
import { createDay4View } from './view4.js';
import { createDay5View } from './view5.js';
import { createDay6View } from './view6.js';
import { cellStrength } from './storms.js';

const VIEWS = { day1: createDay1View, day2: createDay2View, day3: createDay3View, day4: createDay4View, day5: createDay5View, day6: createDay6View };
const HUD_INTERVAL = 0.08;
// keys -> [turn, pitch]; throttle is a lever (R/F, mouse wheel)
const AXES = {
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
    KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
};
const THROTTLE = { KeyR: 1, KeyF: -1 };
// mouse flight: the neutral band (fractions of the half-width / half-height)
export const MOUSE_BAND = { x: 0.1, y: 0.2 };
const BUTTONS = { Space: 'camera', ShiftLeft: 'boost', ShiftRight: 'boost', KeyX: 'boost', KeyC: 'sonar', KeyL: 'light', KeyV: 'climb' };
// the climb hold (day 2): a steady climb at about 30 degrees and a strong
// throttle, so a long climb needs no held key; a push down or V ends it
export const CLIMB_HOLD = { pitch: 0.6, throttle: 0.6, off: 138 };
const SOUND_FOR = {
    shutter: 'shutter', sonar: 'sonar', echo: 'echo', impact: 'impact', boost: 'dash', splash: 'splash', denied: 'denied',
    disturb: 'disturb', scrape: 'hit', lightning: 'thunder', portal: 'portal', frame: 'focus', light: 'click',
    overheat: 'warn', gust: 'updraft', plume: 'burn', win: 'win', lose: 'lose', sunPhoto: 'shelter',
    destroyed: 'explode', respawn: 'portal', high: 'warn', tutorial: 'click',
    stall: 'warn', iceWarn: 'warn', gustWarn: 'warn', blooms: 'shelter', glacier: 'shelter', refuge: 'shelter', iced: 'sink',
    // days 3 to 6
    floodWarn: 'warn', flooded: 'sink', anoxia: 'warn', deadWater: 'warn', reefDead: 'sink',
    fireWarn: 'warn', fire: 'burn', burnt: 'burn', charcoal: 'shelter', aurora: 'shelter', traps: 'warn', dieback: 'warn', forestDead: 'sink',
    ballGone: 'sink', chicxulub: 'impact',
    bolt: 'disturb', ash: 'warn', blizzard: 'warn',
};

export function createFlightRunner(container, level, { sound, seed = (Date.now() % 100000) + 1, onHud = () => {}, onOutcome = () => {}, onPhoto = () => {} } = {}) {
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
    // Keys: W/S (or up/down) pitch the nose, A/D (or left/right) turn, R/F
    // or the wheel set the throttle lever. Mouse flight (desktop, on by
    // default, G toggles): the craft steers toward the pointer, measured
    // from the centre of the view. Touch: the stick's Y pitches, X turns;
    // buttons for throttle, camera, boost, sonar, lamp.
    const keys = new Set();
    const stick = { x: 0, y: 0 };
    const held = { camera: false, boost: false, faster: false, slower: false };
    const edges = { sonar: false, light: false };
    const keyHeld = { camera: false, boost: false };
    const mouse = { on: !touch, x: 0, y: 0, active: false, idleT: 9 };
    let throttle = 0; // the lever, -1..1 (0 = cruise)
    const controls = level.controls || {};
    let climbHold = false;
    function setClimb(v) {
        if (!controls.climbHold) return;
        climbHold = !!v;
        if (climbHold) throttle = Math.max(throttle, CLIMB_HOLD.throttle);
        if (sound && sound.click) sound.click();
        pushHud(true);
    }
    const input = { mx: 0, my: 0, pitch: 0, camera: false, boost: false, sonar: false, light: false };
    function readInput(dt) {
        const sdz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
        let sx = sdz(stick.x), sy = sdz(stick.y), kx = 0, ky = 0;
        for (const k of keys) { const d = AXES[k]; if (d) { kx += d[0]; ky += d[1]; } }
        let th = (held.faster ? 1 : 0) - (held.slower ? 1 : 0);
        for (const k of keys) if (THROTTLE[k]) th += THROTTLE[k];
        throttle = Math.max(-1, Math.min(1, throttle + th * dt * 1.2));
        sx += kx; sy += ky;
        // the mouse steers when no key or stick does
        if (mouse.on && mouse.active && !kx && !ky && !stick.x && !stick.y) {
            // a neutral band around the centre: the pointer at rest there flies level
            const dz = (v, b) => (Math.abs(v) < b ? 0 : (v - Math.sign(v) * b) / (1 - b));
            sx = dz(mouse.x, MOUSE_BAND.x) * 1.6; sy = dz(-mouse.y, MOUSE_BAND.y) * 1.8;
        }
        // the climb hold: on until the pilot pushes the nose down or reaches the sky band
        if (climbHold) {
            if (sy < -0.3 || sim.craft.y > CLIMB_HOLD.off || sim.dead) { climbHold = false; pushHud(true); }
            else { sy = Math.max(sy, CLIMB_HOLD.pitch); throttle = Math.max(throttle, CLIMB_HOLD.throttle); }
        }
        input.mx = Math.max(-1, Math.min(1, sx));
        input.pitch = Math.max(-1, Math.min(1, sy));
        input.my = throttle;
        input.camera = held.camera || keyHeld.camera;
        input.boost = held.boost || keyHeld.boost;
        input.sonar = edges.sonar; input.light = controls.lamp === false ? false : edges.light;
        edges.sonar = edges.light = false;
        return input;
    }
    const cv = renderer.domElement;
    function onMove(e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        const r = cv.getBoundingClientRect();
        mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
        mouse.active = true;
    }
    function onLeave() { mouse.active = false; }
    function onWheel(e) { e.preventDefault(); throttle = Math.max(-1, Math.min(1, throttle - Math.sign(e.deltaY) * 0.15)); }
    function onDown(e) { if (e.pointerType === 'mouse' && e.button === 0) keyHeld.camera = true; }
    function onUp(e) { if (e.pointerType === 'mouse' && e.button === 0) keyHeld.camera = false; }
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerleave', onLeave);
    cv.addEventListener('wheel', onWheel, { passive: false });
    cv.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    cv.style.cursor = mouse.on ? 'crosshair' : '';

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
    // radar blips: unrecorded life around the craft, in craft terms (up =
    // ahead), shown after a ping (fading) and always when close
    const RADAR_R = 220;
    function radar() {
        const c = sim.craft, out = [];
        const f = Math.max(0, Math.min(1, sim.scanT / 2));
        for (const s of sim.sites) {
            if (s.gone || sim.entry(s.id)) continue;
            const dx = s.x - c.x, dz = s.z - c.z, d = Math.hypot(dx, dz);
            const a = f > 0 ? f : d < 50 ? 0.5 : 0;
            if (!a || d > RADAR_R) continue;
            const rel = Math.atan2(dx, -dz) - c.yaw;
            out.push({ x: Math.sin(rel) * d / RADAR_R, y: -Math.cos(rel) * d / RADAR_R, a, color: s.color });
        }
        return { blips: out, ping: c.sonarT >= 0 ? c.sonarT * CRAFT.sonarSpeed / RADAR_R : -1 };
    }
    // the "warmer" cue: closeness to the nearest unrecorded life, and whether
    // it is rising
    let lastNear = Infinity, trend = 0;
    function signal() {
        const c = sim.craft;
        let d = Infinity;
        for (const s of sim.sites) if (!s.gone && !sim.entry(s.id)) d = Math.min(d, Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z));
        if (!isFinite(d)) return null;
        trend += ((lastNear - d) * 12 - trend) * 0.3;
        lastNear = d;
        return { k: Math.max(0, Math.min(1, 1 - d / 160)), warmer: trend > 0.6, colder: trend < -0.6 };
    }
    // day 2: the icing gauge, the sky, storms, stall and the ice
    function day2Hud() {
        if (!sim.storms) return {};
        const c = sim.craft;
        return {
            ice: sim.ice, icing: sim.icing || 0, thawing: sim.thawing || null,
            blue: sim.blue, iceR: isFinite(sim.iceR) ? Math.round(sim.iceR) : null,
            stall: sim.stallT > 0, thin: sim.thinK, inStorm: sim.inStorm ? sim.inStorm.stage : null, burst: !!sim.inBurst,
            inSnow: sim.freezeT > 0 && sim.inSnow(c.x, c.z),
            storms: sim.storms.cells.map((q) => {
                const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz);
                const rel = Math.atan2(dx, -dz) - c.yaw;
                return { x: Math.sin(rel) * d / RADAR_R, y: -Math.cos(rel) * d / RADAR_R, r: q.r / RADAR_R, k: cellStrength(q), stage: q.stage };
            }),
        };
    }
    let slowT = 0; // slow motion after the craft is destroyed
    let captureReq = null, lastWhy = '', uvSoundT = -9;
    const snap = document.createElement('canvas');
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
            altitude: Math.round(c.y), speed: Math.round(c.speed), throttle,
            pitch: c.pitch, bank: c.bank, clearance: Math.round(c.y - Math.max(0, sim.world.height(c.x, c.z))), overLand: sim.world.height(c.x, c.z) > 0,
            high: c.high, mouse: mouse.on && !touch, crafts: sim.crafts, maxCrafts: 3,
            dead: sim.dead ? { t: sim.dead.t, last: sim.dead.last, left: sim.crafts, water: sim.dead.water } : null,
            grace: c.safeT > 0 && !sim.dead,
            tutorial: sim.tutorial ? sim.tutorial.id : null,
            objective: sim.objective ? sim.objective() : null,
            radar: radar(), signal: signal(),
            remaining: sim.need && sim.phase === 'explore' ? sim.need - sim.entries.length : 0,
            gust: sim.gust && !sim.gust.on ? 1 : 0,
            climbHold: controls.climbHold ? climbHold : null,
            ...day2Hud(),
            extra: sim.hudExtra ? sim.hudExtra() : null,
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
            if (e.type === 'destroyed') { slowT = 1.3; if (sound && sound.hit) sound.hit(); }
            if (e.type === 'entry' && e.isNew) entryT = 2.5;
            // photo outcomes for the HUD: a snapshot for a new or better
            // entry; a reason for a blank or a duplicate
            if (e.type === 'shutter') { lastWhy = e.why; if (!e.stars) { onPhoto({ kind: 'fail', why: e.why }); if (sound && sound.denied) sound.denied(); } }
            if (e.type === 'entry') {
                if (e.better) { captureReq = { kind: e.isNew ? 'new' : 'better', id: e.id, title: e.title, stars: e.best, had: e.had, color: e.color, tag: e.tag }; if (sound && sound.entry) sound.entry(); }
                else onPhoto({ kind: 'dup', id: e.id, title: e.title, had: e.had, stars: e.stars, why: lastWhy });
            }
            if (e.type === 'phase' && sound) sound.stage();
            if (e.type === 'debrisWarn' && sound && Math.hypot(e.x - sim.craft.x, e.z - sim.craft.z) < 45) sound.warn();
            if (e.type === 'burstWarn' && sound && e.near) sound.warn();
            if (e.type === 'burst' && sound && Math.hypot(e.x - sim.craft.x, e.z - sim.craft.z) < 60) sound.updraft();
            if (e.type === 'hurt' && e.why === 'uv' && sound && sound.uv && time - uvSoundT > 4) { uvSoundT = time; sound.uv(); }
            view.event(e, sim);
        }
    }
    function update(dt) {
        if (!paused) {
            // a short slow motion when the craft is destroyed
            const scale = slowT > 0 ? 0.3 : 1;
            slowT -= dt;
            acc += dt * scale;
            let n = 0;
            while (acc >= FIXED_DT && n < 8) {
                sim.step(autoBot ? level.bot(sim) : readInput(FIXED_DT), FIXED_DT);
                acc -= FIXED_DT;
                n++;
                handle(sim.drainEvents());
            }
            if (n === 8) acc = 0;
            time += dt * scale;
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
        const dt = Math.max(0, Math.min(ms / 1000, 0.1)); // the first rAF time may precede start()
        last = now;
        update(dt);
        renderer.render(scene, camera);
        if (captureReq) {
            // the photo as taken: a small snapshot of this frame
            const src = renderer.domElement, w = 260, h = Math.round(w * Math.min(1.4, src.height / src.width));
            snap.width = w; snap.height = h;
            const sx = src.width, sy = src.height, k = Math.min(sx / w, sy / h);
            let img = null;
            try { snap.getContext('2d').drawImage(src, (sx - w * k) / 2, (sy - h * k) / 2, w * k, h * k, 0, 0, w, h); img = snap.toDataURL('image/jpeg', 0.7); } catch (err) { img = null; }
            onPhoto({ ...captureReq, img });
            captureReq = null;
        }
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
        keys.clear(); stick.x = stick.y = 0; climbHold = false;
        held.camera = held.boost = held.faster = held.slower = false;
        keyHeld.camera = keyHeld.boost = false;
    }

    const api = {
        level,
        get sim() { return sim; },
        get paused() { return paused; },
        setStick(x, y) { stick.x = x; stick.y = y; },
        // on-screen buttons: camera, boost, faster, slower (held); sonar, light (taps)
        setButton(name, down) {
            if (name === 'climb') { if (down) setClimb(!climbHold); return; }
            if (name === 'light' && controls.lamp === false) return;
            if (name === 'sonar' || name === 'light') { if (down) edges[name] = true; return; }
            if (name in held) held[name] = !!down;
        },
        key(code, down) {
            if (AXES[code] || THROTTLE[code]) { if (down) keys.add(code); else keys.delete(code); return true; }
            if (code === 'KeyG') { if (down) { mouse.on = !mouse.on; cv.style.cursor = mouse.on ? 'crosshair' : ''; pushHud(true); } return true; }
            const b = BUTTONS[code];
            if (!b) return false;
            if (b === 'climb') { if (!controls.climbHold) return false; if (down) setClimb(!climbHold); return true; }
            if (b === 'light' && controls.lamp === false) return true;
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
            cv.removeEventListener('pointermove', onMove);
            cv.removeEventListener('pointerleave', onLeave);
            cv.removeEventListener('wheel', onWheel);
            cv.removeEventListener('pointerdown', onDown);
            window.removeEventListener('pointerup', onUp);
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
                    sim.step(useBot ? level.bot(sim) : { mx: 0, my: 0, pitch: 0 }, FIXED_DT);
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
