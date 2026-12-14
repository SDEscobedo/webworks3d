// Renders a game's cover image (public/games/<game>-cover.webp) from the real
// game, using its dev-only test hook (window.__asteroidMiner, window.__orbitSlinger,
// window.__lightClock, window.__swarmHarvest,
// window.__sixDays).
//
// Usage (Node 22+, google-chrome installed, or CHROME=<path to a Chrome binary>):
//   npx vite --port 5199 --strictPort &      # dev server: the hooks exist only in dev
//   node scripts/render-game-cover.mjs http://localhost:5199 [asteroid-miner|orbit-slinger|light-clock|swarm-harvest|six-days]
//
// It drives headless Chrome over the DevTools protocol (no npm dependencies),
// composes a still from the game, hides the HTML overlay and saves a
// 1200x750 WebP screenshot. The game defaults to asteroid-miner.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const BASE = process.argv[2] || 'http://localhost:5173';
const GAME = process.argv[3] || 'asteroid-miner';
const OUT = process.env.COVER_OUT ? resolve(process.env.COVER_OUT) : resolve(dirname(fileURLToPath(import.meta.url)), `../public/games/${GAME}-cover.webp`);
const PORT = 9400 + Math.floor(Math.random() * 400);
const W = 1200, H = 750;
const profile = `${tmpdir()}/render-game-cover-${process.pid}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// WebP quality; dense starfields compress poorly, so Light Clock uses less
const QUALITY = { 'light-clock': 78, 'six-days': 84 };
// One composition per game. Each loads the game page, freezes a scene and
// hides the HTML overlay; the caller takes the screenshot.
const COMPOSE = {
    async 'asteroid-miner'(send, ev) {
        // composition: tug position/heading and the rock it is breaking
        const SX = -7, SY = 2.5, HEADING = -1.3;
        const TX = SX - Math.sin(HEADING) * 12.5, TY = SY + Math.cos(HEADING) * 12.5;
        await send('Page.navigate', { url: `${BASE}/g/AsteroidMiner` });
        await sleep(2500);
        if (!(await ev('!!window.__asteroidMiner'))) throw new Error('test hook missing: run against the vite dev server');

        // start a game, then freeze it and compose the scene
        await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 });
        await sleep(300);
        await ev(`var SX = ${SX}, SY = ${SY}, HEADING = ${HEADING}, TX = ${TX}, TY = ${TY}; (() => {
            const d = window.__asteroidMiner._debug;
            d.state.invuln = 999;
            d.camera.zoom = 1.6; d.camera.updateProjectionMatrix();
            // split rocks so several sizes are on screen: 3 large, 1 medium, 2 small + 1 medium target
            d.breakRock(0);                                   // large -> 2 medium
            d.breakRock(d.rocks.findIndex(r => r.size === 'medium')); // medium -> 2 small
        })()`);
        await sleep(1300); // let the split bursts fade out
        await ev(`var SX = ${SX}, SY = ${SY}, HEADING = ${HEADING}, TX = ${TX}, TY = ${TY}; (() => {
            const g = window.__asteroidMiner, d = g._debug;
            g.togglePause();
            const place = (r, x, y, rx, ry) => { r.mesh.position.set(x, y, 0); r.mesh.rotation.set(rx, ry, 0.3); };
            const L = d.rocks.filter(r => r.size === 'large');
            const M = d.rocks.filter(r => r.size === 'medium');
            const S = d.rocks.filter(r => r.size === 'small');
            // composed for a card crop: action in the upper middle, text goes below
            place(L[0], 14.5, -3.5, 0.4, 1.1);
            place(L[1], -15.5, 7.5, 1.2, 0.2);
            place(L[2], TX, TY, 2.0, 0.8);     // burst target, split below
            place(M[0], 9.5, -9, 0.7, 2.1);
            place(S[0], -3, 10.3, 0.1, 0.5);
            place(S[1], 15.5, 8.5, 1.5, 1.0);
            // ore crystals drifting near the tug
            d.spawnOre(-2.2, -0.6, 0, 0);
            d.spawnOre(-11.5, -1.5, 0, 0);
            d.spawnOre(9.8, 1.6, 0, 0);
            // the tug, heading up-right with its flame lit
            d.state.heading = HEADING;
            d.state.vx = d.state.vy = 0;
            d.ship.position.set(SX, SY, 0);
            d.ship.rotation.z = d.state.heading;
            d.ship.userData.body.rotation.y = 0.25;
            d.ship.userData.flame.visible = true;
            d.ship.userData.flame.scale.set(1.1, 1.25, 1.1);
            d.ship.visible = true;
        })()`);
        // a short burst of simulation so the rock break throws particles outward
        await ev(`var SX = ${SX}, SY = ${SY}, HEADING = ${HEADING}, TX = ${TX}, TY = ${TY}; (() => { const g = window.__asteroidMiner, d = g._debug;
            const m = d.rocks.find(r => r.size === 'large' && Math.abs(r.mesh.position.x - TX) < 0.01);
            m.vx = m.vy = 0;
            d.breakRock(d.rocks.indexOf(m));
            g.togglePause(); })()`);
        await sleep(220);
        await ev(`var SX = ${SX}, SY = ${SY}, HEADING = ${HEADING}, TX = ${TX}, TY = ${TY}; (() => { const g = window.__asteroidMiner, d = g._debug;
            g.togglePause();
            // put the two fresh fragments just off the impact point
            d.rocks.filter(r => r.size === 'medium').slice(-2).forEach((r, i) => r.mesh.position.set(TX + (i ? 2.4 : -0.6), TY + (i ? -1.2 : 2.0), 0));
            // re-pose the tug (the brief run moved it) and fire a string of bolts
            d.ship.position.set(SX, SY, 0); d.state.heading = HEADING; d.ship.rotation.z = HEADING;
            d.ship.userData.flame.visible = true; d.ship.visible = true;
            d.bolts.forEach(b => b.mesh.parent && b.mesh.parent.remove(b.mesh)); d.bolts.length = 0;
            const fx = -Math.sin(HEADING), fy = Math.cos(HEADING);
            for (let k = 0; k < 5; k++) { d.state.fireTimer = 0; d.fire(); }
            d.bolts.forEach((b, k) => b.mesh.position.set(SX + fx * (2.6 + k * 1.9), SY + fy * (2.6 + k * 1.9), 0.2));
            d.ores.forEach(o => { o.mesh.visible = true; o.crystal.rotation.set(0.3, 0.6, 0); });
            // hide the HTML overlay, keep only the canvas
            const css = document.createElement('style');
            css.textContent = '#app > div > *:not(:first-child) { display: none !important; }'
                + ' canvas { filter: brightness(1.3) contrast(1.08) saturate(1.25); }';
            document.head.appendChild(css);
        })()`);
        await sleep(300);
    },

    async 'orbit-slinger'(send, ev) {
        // Twin Moons: a probe mid-slingshot round the giant, beacon ahead
        // (a winning shot: see scripts/verify-orbit-levels.mjs), 4.5 s into the flight
        const LEVEL = 4, ANGLE = 27, POWER = 45, AT = 4.5;
        await send('Page.navigate', { url: `${BASE}/g/OrbitSlinger` });
        await sleep(2500);
        if (!(await ev('!!window.__orbitSlinger'))) throw new Error('test hook missing: run against the vite dev server');
        await ev(`(() => {
            const g = window.__orbitSlinger, d = g._debug;
            d.progress.unlocked = d.LEVELS.length; // in memory only
            g.selectLevel(${LEVEL});
            if (g.mode !== 'aim') throw new Error('level did not start');
            g.setAim(${ANGLE}, ${POWER});
            g.launch();
            d.advance(${AT});
            g.togglePause();
            d.camera.position.set(0, -4, 50);
            d.camera.lookAt(0, -4, 0);
            const css = document.createElement('style');
            css.textContent = '#app > div > *:not(:first-child) { display: none !important; }'
                + ' canvas { filter: brightness(1.12) contrast(1.05) saturate(1.2); }';
            document.head.appendChild(css);
        })()`);
        await sleep(400);
    },

    async 'light-clock'(send, ev) {
        // forward view at 0.88c: the sky crowded and blueshifted ahead, the
        // two clocks and the station on top, a few ticks into the run
        const BETA = 0.88, RUN = 5.2;
        await send('Page.navigate', { url: `${BASE}/g/LightClock` });
        await sleep(2500);
        if (!(await ev('!!window.__lightClock'))) throw new Error('test hook missing: run against the vite dev server');
        await ev(`(() => {
            const g = window.__lightClock, d = g._debug;
            d.setBeta(${BETA});
            g.resetClocks();
            d.advance(${RUN});
            d.state.stationX = 0.3; // the station just under the ship's ruler
            g.togglePause();
            // panels move to the top (the card's text sits at the bottom);
            // every HTML label is hidden, only the canvas shows
            const L = '#app > div > div:nth-child(2)';
            const css = document.createElement('style');
            css.textContent = '#app > div > *:nth-child(n+3) { display: none !important; }'
                + L + ' { flex-direction: column-reverse !important; }'
                + L + ' > div:first-child > *, ' + L + ' > div:nth-child(2) { display: none !important; }'
                + L + ' .cap, ' + L + ' .ptitle, ' + L + ' .pcount { display: none !important; }'
                + L + ' > div:last-child { padding: 14px 14px 0 !important; gap: 12px !important; }'
                + ' canvas { filter: brightness(1.1) contrast(1.05) saturate(1.15); }';
            document.head.appendChild(css);
        })()`);
        await sleep(600);
    },

    async 'swarm-harvest'(send, ev) {
        // Debris Halo mid-harvest: the whole hangar out, lanes of drones
        // between the carrier's bay and the rock, rubble circling it
        const LEVEL = 4, RUN = 7;
        await send('Page.navigate', { url: `${BASE}/g/SwarmHarvest` });
        await sleep(2500);
        if (!(await ev('!!window.__swarmHarvest'))) throw new Error('test hook missing: run against the vite dev server');
        await ev(`(() => {
            const g = window.__swarmHarvest, d = g._debug;
            d.progress.unlocked = d.LEVELS.length; // in memory only
            g.selectLevel(${LEVEL});
            if (g.mode !== 'play') throw new Error('level did not start');
            const rules = { spread: 0.3, cohesion: 0.7, alignment: 0.3, returnAt: 0.9, scouts: 0.4 };
            for (const k in rules) d.rules[k] = rules[k];
            for (let k = 0; k < 16; k++) { g.launch(); d.advance(0.5); }
            d.advance(${RUN});
            g.togglePause();
            // closer than the play framing, the rock upper right, the carrier left
            const c = d.sim.carrier, a = d.sim.asteroids[0];
            d.controls.target.set(a.cx * 0.55 + c.x * 0.45, a.cy * 0.55 + c.y * 0.45 - 7, a.cz * 0.55 + c.z * 0.45);
            d.camera.position.set(d.controls.target.x + 36, d.controls.target.y + 13, d.controls.target.z + 2);
            d.controls.update();
            const css = document.createElement('style');
            css.textContent = '#app > div > *:not(:first-child) { display: none !important; }'
                + ' canvas { filter: brightness(1.12) contrast(1.05) saturate(1.15); }';
            document.head.appendChild(css);
        })()`);
        await sleep(600);
    },

    async 'six-days'(send, ev) {
        // Day 5-A by day: the time craft over the turquoise Jurassic lagoon,
        // closing on the bait ball as Rhamphorhynchus dive on it and
        // ichthyosaurs circle below, a pale limestone island beyond.
        // SIX_DAYS_COVER (JSON) overrides any of P while composing.
        const P = { seed: 3, run: 38, dist: 15, alt: 8, side: -4.5, back: 11, up: 5, ahead: 26, fov: 46, frames: 8, bright: 1,
            ...JSON.parse(process.env.SIX_DAYS_COVER || '{}') };
        await send('Page.navigate', { url: `${BASE}/g/SixDays` });
        await sleep(2500);
        if (!(await ev('!!window.__sixDays'))) throw new Error('test hook missing: run against the vite dev server');
        await ev(`window.__sixDaysSeed = ${P.seed}`);
        await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5', key: '5' }))`);
        for (let i = 0; i < 20 && !(await ev(`!![...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Begin')`)); i++) await sleep(500);
        await ev(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Begin').click()`);
        for (let i = 0; i < 60 && !(await ev('!!(window.__sixDaysLevel && window.__sixDaysLevel._debug)')); i++) await sleep(500);
        if (!(await ev('!!window.__sixDaysLevel'))) throw new Error('level did not start');
        await ev(`var P = ${JSON.stringify(P)}; (() => {
            const css = document.createElement('style');
            css.textContent = '.z-40 > *:not(:first-child) { display: none !important; }'
                + ' canvas { filter: brightness(' + P.bright + ') saturate(1.08); }';
            document.head.appendChild(css);
            const r = window.__sixDaysLevel, d = r._debug, sim = d.sim;
            if (sim.phase !== 'lagoon') throw new Error('day 5 did not open on the lagoon: ' + sim.phase);
            d.setBot(false);
            d.advance(P.run);
            // stop the level's own frame loop, or its chase camera moves the
            // view away from the composed one before the screenshot
            r.hide();
            // the craft on the far side of the bait ball from the nearest
            // island, heading for the ball, so the island stands behind it
            const ball = sim.allSites.find((q) => q.id === 'baitball');
            const isl = sim.world.islands.reduce((m, q) => Math.hypot(q.x - ball.x, q.z - ball.z) < Math.hypot(m.x - ball.x, m.z - ball.z) ? q : m);
            const L = Math.hypot(isl.x - ball.x, isl.z - ball.z) || 1, ux = (isl.x - ball.x) / L, uz = (isl.z - ball.z) / L;
            const c = sim.craft;
            c.x = ball.x - ux * P.dist; c.z = ball.z - uz * P.dist; c.y = P.alt;
            c.yaw = Math.atan2(ux, -uz); c.yawRate = 0; c.bank = 0; c.pitch = 0;
            const fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = -fz, rz = fx;
            for (let i = 0; i < P.frames; i++) d.renderFrom(-fx * P.back + rx * P.side, P.up, -fz * P.back + rz * P.side, fx * P.ahead, -P.alt * 0.55, fz * P.ahead, true, P.fov);
        })()`);
        await sleep(800);
    },
};

const chrome = spawn(process.env.CHROME || 'google-chrome', [
    '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`, `--window-size=${W},${H}`, `--user-data-dir=${profile}`,
    '--no-first-run', 'about:blank',
], { stdio: 'ignore' });

try {
    let wsUrl;
    for (let i = 0; i < 50 && !wsUrl; i++) {
        await sleep(200);
        try {
            const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
            wsUrl = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
        } catch { /* not up yet */ }
    }
    if (!wsUrl) throw new Error('Chrome did not start');
    const ws = new WebSocket(wsUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed');
        return r.result?.result?.value;
    };

    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    if (!COMPOSE[GAME]) throw new Error(`unknown game ${GAME}; one of: ${Object.keys(COMPOSE).join(', ')}`);
    await COMPOSE[GAME](send, ev);
    const shot = await send('Page.captureScreenshot', { format: 'webp', quality: QUALITY[GAME] ?? 92 });
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
    console.log(`wrote ${OUT} (${Math.round(Buffer.from(shot.result.data, 'base64').length / 1024)} KB)`);
    ws.close();
} finally {
    chrome.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true });
}
