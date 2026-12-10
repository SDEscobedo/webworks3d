// node scripts/verify-peer-review.mjs [base-url] [--cover]
// Without a URL this starts and cleans up a Vite server for the run.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = '/tmp/claude-1000/s/120586885155/scratchpad/shots';
const args = process.argv.slice(2);
const givenUrl = args.find((arg) => !arg.startsWith('--'));
const base = givenUrl || 'http://127.0.0.1:5198';
const path = '/g/PeerReview';

async function loadPlaywright() {
    try {
        return await import('playwright');
    } catch (error) {
        if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
        const cache = join(homedir(), '.npm', '_npx');
        const modules = existsSync(cache) ? readdirSync(cache).map((dir) =>
            join(cache, dir, 'node_modules', 'playwright', 'index.mjs')) : [];
        const installed = modules.find(existsSync);
        if (!installed) throw new Error('Playwright is required. Run npx --yes playwright --version to cache it.');
        return import(pathToFileURL(installed));
    }
}

function waitForVite(server) {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Vite did not become ready')), 12000);
        server.stdout.on('data', (data) => {
            if (String(data).includes(base)) {
                clearTimeout(timeout);
                resolve();
            }
        });
        server.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
        });
        server.once('exit', (code) => {
            clearTimeout(timeout);
            reject(new Error('Vite exited with code ' + code));
        });
    });
}

function stopVite(server) {
    if (!server || server.exitCode !== null || server.signalCode) return Promise.resolve();
    return new Promise((resolve) => {
        const timeout = setTimeout(() => server.kill('SIGKILL'), 2000);
        server.once('exit', () => {
            clearTimeout(timeout);
            resolve();
        });
        server.kill('SIGTERM');
    });
}

// The browser still handles actual keyboard and touch events. Controlling the
// presentation clock keeps the jump timings independent of screenshot speed.
async function controlFrames(page) {
    await page.addInitScript(() => {
        const callbacks = new Map();
        let id = 0;
        let frame = 0;
        window.requestAnimationFrame = (callback) => {
            callbacks.set(++id, callback);
            return id;
        };
        window.cancelAnimationFrame = (key) => callbacks.delete(key);
        window.advancePeerReviewFrames = (count) => {
            for (let n = 0; n < count; n++) {
                const pending = [...callbacks.keys()];
                frame += 1;
                for (const key of pending) {
                    const callback = callbacks.get(key);
                    callbacks.delete(key);
                    callback?.(frame * (1000 / 60 + 0.00001));
                }
            }
        };
    });
}

const advance = (page, count) => page.evaluate((frames) => window.advancePeerReviewFrames(frames), count);
const phase = (page) => page.getByRole('region', { name: 'Peer Review game' }).getAttribute('data-phase');
const shot = (page, name) => page.screenshot({ path: join(OUT, 'peer-review-' + name + '.png') });
const jump = (frame) => [[frame, 'Space', true], [frame + 24, 'Space', false]];
const paper = (frame) => [[frame, 'x', true], [frame + 2, 'x', false]];
const routes = [
    [...jump(69), ...jump(97), ...paper(165), ...jump(239), ...paper(324), ...jump(352),
        ...paper(395), ...paper(445)],
    [...jump(33), ...jump(111), ...paper(175), ...jump(219), ...paper(257), ...jump(323),
        ...paper(393), ...jump(442), ...paper(478), ...paper(525)],
    [...jump(45), ...jump(74), ...paper(140), ...jump(177), ...paper(219), ...jump(271),
        ...paper(328), ...jump(370), [447, 'ArrowRight', false], [447, 'x', true],
        [579, 'x', false], [579, 'ArrowRight', true]],
];

async function playLevel(page, index) {
    let frame = 0;
    await page.keyboard.down('ArrowRight');
    for (const [target, key, down] of routes[index]) {
        await advance(page, target - frame);
        frame = target;
        if (down) await page.keyboard.down(key);
        else await page.keyboard.up(key);
        if (index === 0 && target === 165) await shot(page, 'gameplay');
    }
    await advance(page, 180);
    await page.keyboard.up('ArrowRight');
}

async function assertFit(page, scale) {
    await page.waitForFunction((width) => document.querySelector('canvas').clientWidth === width,
        320 * scale, { polling: 25, timeout: 4000 });
    const canvas = await page.locator('canvas').boundingBox();
    const viewport = page.viewportSize();
    assert.equal(canvas.width, 320 * scale);
    assert.equal(canvas.height, 180 * scale);
    assert.ok(canvas.x >= 0 && canvas.x + canvas.width <= viewport.width, 'canvas fits horizontally');
    assert.ok(canvas.y >= 0 && canvas.y + canvas.height <= viewport.height, 'canvas fits vertically');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth), 'no horizontal scroll');
}

async function samplePixel(page, x, y) {
    return page.locator('canvas').evaluate((canvas, [x, y]) =>
        Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data), [x, y]);
}

async function saveCover(page) {
    const data = await page.locator('canvas').evaluate((source) => {
        const cover = document.createElement('canvas');
        cover.width = 1200;
        cover.height = 750;
        const ctx = cover.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#84bcc1';
        ctx.fillRect(0, 0, 1200, 15);
        ctx.fillStyle = '#293c56';
        ctx.fillRect(0, 735, 1200, 15);
        ctx.drawImage(source, -40, 15, 1280, 720);
        return cover.toDataURL('image/webp', 0.94).split(',')[1];
    });
    writeFileSync(join(ROOT, 'public/games/peer-review-cover.webp'), Buffer.from(data, 'base64'));
}

const { chromium, devices } = await loadPlaywright();
mkdirSync(OUT, { recursive: true });
let server;
let browser;
try {
    if (!givenUrl) {
        server = spawn(process.execPath, [
            join(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5198', '--strictPort',
        ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
        await waitForVite(server);
    }
    try {
        browser = await chromium.launch();
    } catch (error) {
        if (!error.message.includes("Executable doesn't exist")) throw error;
        browser = await chromium.launch({ channel: 'chrome' });
    }
    const errors = [];
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    desktop.on('pageerror', (error) => errors.push(error.message));
    await controlFrames(desktop);
    await desktop.goto(base);
    await desktop.getByRole('link', { name: /^Play Peer Review/ }).waitFor();
    assert.equal(await desktop.getByRole('link', { name: /^Play / }).count(), 6);
    assert.equal(await desktop.getByRole('link', { name: 'Particles', exact: true }).count(), 0);
    await desktop.getByRole('link', { name: /^Play Peer Review/ }).click();
    await desktop.waitForURL('**' + path);
    await desktop.getByRole('button', { name: 'Start game' }).waitFor();
    await advance(desktop, 1);
    assert.equal(await phase(desktop), 'title');
    assert.match(await desktop.getByRole('status').textContent(), /Collect experimental data/);
    await assertFit(desktop, 3);
    await shot(desktop, 'title');
    if (args.includes('--cover')) await saveCover(desktop);

    await desktop.keyboard.press('Enter');
    assert.equal(await phase(desktop), 'playing');
    await desktop.keyboard.press('Escape');
    assert.equal(await phase(desktop), 'paused');
    await desktop.keyboard.press('Escape');
    assert.equal(await phase(desktop), 'playing');
    let dataCollected = 0;
    for (let index = 0; index < routes.length; index++) {
        await playLevel(desktop, index);
        assert.equal(await phase(desktop), index < 2 ? 'complete' : 'win', 'deliver the manuscript in level ' + (index + 1));
        const status = await desktop.getByRole('status').textContent();
        const count = Number(status.match(/Experimental data collected: (\d+)/)?.[1]);
        assert.ok(count > dataCollected, 'collect experimental data in level ' + (index + 1));
        dataCollected = count;
        if (index < 2) await desktop.getByRole('button', { name: 'Next level' }).click();
    }
    await desktop.getByRole('button', { name: 'Play again' }).click();
    assert.equal(await phase(desktop), 'playing');
    for (let life = 0; life < 3; life++) {
        await desktop.keyboard.down('d');
        await advance(desktop, 250);
        await desktop.keyboard.up('d');
    }
    assert.equal(await phase(desktop), 'over');
    console.log('Desktop keyboard: all three mailboxes, guru, pause, win, replay, and game over.');

    const phone = await browser.newPage({ ...devices['iPhone 13'], defaultBrowserType: undefined });
    phone.on('pageerror', (error) => errors.push(error.message));
    await controlFrames(phone);
    await phone.goto(base + path);
    await phone.getByRole('button', { name: 'Start game' }).tap();
    await advance(phone, 1);
    await assertFit(phone, 1);
    const session = await phone.context().newCDPSession(phone);
    const location = async (name, id) => {
        const box = await phone.getByRole('button', { name, exact: true }).boundingBox();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
    };
    const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    const right = await location('Move right', 0);
    const up = await location('Jump', 1);
    await touch('touchStart', [right]);
    await advance(phone, 15);
    await touch('touchStart', [right, up]);
    await advance(phone, 11);
    assert.deepEqual(await samplePixel(phone, 98, 90), [209, 138, 116, 255], 'scientist moved right and jumped with both pads held');
    await touch('touchEnd', []);
    await shot(phone, 'phone');
    await phone.setViewportSize({ width: 844, height: 390 });
    await assertFit(phone, 2);
    await shot(phone, 'phone-landscape');
    assert.deepEqual(errors, []);
    console.log('Phone: simultaneous move and jump, portrait 1×, landscape 2×, no browser errors.');
    console.log('Screenshots saved in ' + OUT);
} finally {
    try {
        await browser?.close();
    } finally {
        await stopVite(server);
    }
}
