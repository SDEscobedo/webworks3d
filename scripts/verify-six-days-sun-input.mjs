// Run against a Vite dev server with Playwright and Chromium installed.
// Usage: node scripts/verify-six-days-sun-input.mjs [baseUrl] [screenshotDir]
// PLAYWRIGHT_MODULE may point to a Playwright installation outside this repo.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const [baseUrl = 'http://127.0.0.1:5173', screenshotDir] = process.argv.slice(2);
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
    for (const mode of ['keyboard', 'mouse', 'touch']) await verify(mode);
} finally {
    await browser.close();
}

async function verify(mode) {
    const touch = mode === 'touch';
    const viewport = touch ? { width: 390, height: 844 } : { width: 1024, height: 640 };
    const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
    try {
        const page = await context.newPage();
        await page.addInitScript(() => { window.__sixDaysSeed = 7; });
        await page.goto(new URL('/g/SixDays', baseUrl).href);
        await page.waitForFunction(() => window.__sixDaysSound);
        await page.keyboard.press('Digit1');
        await page.getByRole('button', { name: 'Begin', exact: true }).click();
        await page.waitForFunction(() => window.__sixDaysLevel?._debug);

        // Play the earlier mission with its bot and hand off below the cloud
        // deck. From here every flight and camera action is a browser input.
        await page.evaluate(async () => {
            const runner = window.__sixDaysLevel;
            runner.pause();
            const { sim, level } = runner;
            const root = '/src/components/Games/sixDays/survival';
            const { FIXED_DT } = await import(root + '/core.js');
            const { DAY1B } = await import(root + '/day1b.js');
            while (sim.t < 500 && !sim.outcome && !(sim.phase === 'sun' && sim.craft.y >= DAY1B.cloudBase - 4)) {
                sim.step(level.bot(sim), FIXED_DT);
                sim.drainEvents();
            }
            if (sim.phase !== 'sun' || sim.craft.y >= DAY1B.cloudBase) throw new Error('Failed to reach the cloud break');
            window.readSunFlight = () => {
                const { craft, sun } = sim;
                const { camera } = window.__sixDaysLevel._debug;
                const direction = camera.getWorldDirection(camera.position.clone());
                const disk = camera.position.clone()
                    .addScaledVector(direction.clone().set(sun.dx, sun.dy, sun.dz), 1200)
                    .project(camera);
                const off = sun.yaw - craft.yaw;
                return {
                    altitude: craft.y - DAY1B.cloudBase,
                    off: Math.atan2(Math.sin(off), Math.cos(off)),
                    pitch: Math.asin(direction.y),
                    diskX: disk.x, diskY: disk.y, diskZ: disk.z,
                    elapsed: craft.frameT, target: craft.target?.id, focus: craft.focus,
                    stars: sim.entry('sun')?.stars, phase: sim.phase,
                };
            };
        });

        const canvas = await page.locator('.z-40 canvas').boundingBox();
        const cx = canvas.x + canvas.width / 2, cy = canvas.y + canvas.height / 2;
        const cdp = touch ? await context.newCDPSession(page) : null;
        const tap = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        let camera;
        let stick;
        if (touch) {
            const joy = await page.locator('.joy').boundingBox();
            stick = { id: 1, x: joy.x + joy.width / 2, y: joy.y + joy.height / 2 };
            const button = await page.getByRole('button', { name: 'Camera: hold to frame, release to shoot' }).boundingBox();
            camera = { id: 0, x: button.x + button.width / 2, y: button.y + button.height / 2 };
            await tap('touchStart', { ...stick, y: stick.y - 62 });
        } else if (mode === 'mouse') {
            await page.mouse.move(cx, canvas.y + canvas.height * 0.12);
        } else {
            await page.keyboard.down('KeyW');
        }
        await page.evaluate(() => window.__sixDaysLevel.resume());
        await page.waitForFunction(() => window.readSunFlight().altitude > 7, null, { polling: 50 });
        if (touch) {
            await tap('touchEnd');
            await tap('touchStart', camera);
        } else if (mode === 'mouse') {
            await page.mouse.move(cx, cy);
            await page.mouse.down();
        } else {
            await page.keyboard.up('KeyW');
            await page.keyboard.down('Space');
        }

        await page.waitForFunction(() => window.readSunFlight().elapsed > 0.85, null, { polling: 50 });
        const search = await page.evaluate(() => window.readSunFlight());
        assert.ok(Math.abs(search.off) > 0.525 && !search.target, `${mode}: start outside the Sun's acquisition cone`);
        assert.ok(search.pitch > 0.4, `${mode}: viewfinder should look up while searching, pitch ${search.pitch.toFixed(3)} rad`);
        await page.locator('.marker.sun.edge').waitFor({ state: 'visible' });

        const turn = Math.sign(search.off);
        const steer = turn > 0 ? 'KeyD' : 'KeyA';
        if (touch) {
            await tap('touchStart', camera, stick);
            await tap('touchMove', camera, { ...stick, x: stick.x + turn * 57 });
        } else if (mode === 'mouse') {
            await page.mouse.move(cx + turn * canvas.width * 0.4, cy);
        } else {
            await page.keyboard.down(steer);
        }
        await page.waitForFunction((sign) => window.readSunFlight().off * sign < 0.16, turn, { polling: 50 });
        if (touch) {
            await tap('touchMove', camera, stick);
        } else if (mode === 'mouse') {
            await page.mouse.move(cx, cy);
        } else {
            await page.keyboard.up(steer);
        }

        await page.waitForFunction(() => {
            const s = window.readSunFlight();
            return s.target === 'sun' && s.focus >= 1
                && Math.abs(s.diskX) < 0.6 && Math.abs(s.diskY) < 0.3 && Math.abs(s.diskZ) < 1;
        }, null, { polling: 50 });
        if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `day1-sun-framed-${mode}.png`) });

        if (touch) await tap('touchEnd');
        else if (mode === 'mouse') await page.mouse.up();
        else await page.keyboard.up('Space');

        const result = await page.waitForFunction(() => {
            const s = window.readSunFlight();
            return s.phase === 'portal' && s.stars;
        });
        console.log(`PASS ${mode}: climbed through the cloud break, raised the camera, and recorded a ${await result.jsonValue()}-star Sun photo`);
    } finally {
        await context.close();
    }
}
