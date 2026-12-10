// Usage: npm ci && npx playwright install chromium && node scripts/verify-ascent.mjs
// --physics-only skips the browser. --cover also regenerates the 1200×750 board image.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { missions, partsById, propellantDensity } from '../src/components/Games/ascent/parts.mjs';
import { atmosphere, compile, createFlight, DT, G0, jettison, MU, orbitFromState, RADIUS,
    rocketEquation, ROTATION, stageFlight, stepFlight } from '../src/components/Games/ascent/physics.mjs';

function near(actual, expected, tolerance, label) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual}, expected ${expected} ± ${tolerance}`);
}

function fly(mission, stack = mission.stack, program) {
    const flight = createFlight(compile(stack, mission.mass), mission, program);
    for (let i = 0; i < 1200 / DT && flight.status === 'flying'; i++) stepFlight(flight);
    return flight;
}

const k = n => (n / 1000).toFixed(2);
const ref = missions.find(mission => mission.id === 'leo');
const hop = missions.find(mission => mission.id === 'hop');
const expectedDv = 300 * 9.80665 * Math.log(2);
const dv = rocketEquation(300, 10000, 5000);
near(dv, 2039.23589, 0.001, 'Rocket equation, 300 s Isp and 2:1 mass ratio');
near(dv, expectedDv, 1e-8, 'Rocket equation analytic value');
console.log(`Rocket equation: ${dv.toFixed(3)} m/s (300 s, mass ratio 2:1)`);

const circularRadius = MU / 7800 ** 2;
const orbit = orbitFromState(circularRadius, 0, 0, 7800);
near(orbit.eccentricity, 0, 1e-12, 'Circular eccentricity');
near(orbit.periapsis, circularRadius - RADIUS, 1e-7, 'Circular periapsis');
near(orbit.apoapsis, circularRadius - RADIUS, 1e-7, 'Circular apoapsis');
const radial = orbitFromState(circularRadius, 0, 300, 0);
assert.ok(radial.apoapsis > circularRadius - RADIUS, 'Bound radial arc has a finite apex');
const escape = orbitFromState(circularRadius, 0, 0, 11300);
assert.equal(escape.apoapsis, Infinity);
console.log(`Circular state: 7.800 km/s, e=${orbit.eccentricity.toExponential(2)}, Ap/Pe=${k(orbit.apoapsis)}/${k(orbit.periapsis)} km`);

// Geometric altitude table, US Standard Atmosphere 1976.
for (const [altitude, expectedDensity] of [[0, 1.2250], [10000, 0.41351], [50000, 0.0010269]]) {
    const air = atmosphere(altitude);
    near(air.density, expectedDensity, expectedDensity * 0.0003, `Density at ${altitude} m`);
    console.log(`Density at ${altitude / 1000} km: ${air.density.toPrecision(6)} kg/m³ (table ${expectedDensity})`);
}
near(propellantDensity('hydrolox'), 342.78, 1, 'LH₂/LOX mixed density');

const reference = fly(ref);
assert.equal(reference.status, 'success', reference.phase);
assert.equal(reference.vehicle.cargo.mass, 100);
assert.ok(reference.telemetry.periapsis > 140000 && reference.telemetry.apoapsis < 200000);
assert.ok(reference.events.some(event => event.type === 'stage'));
assert.ok(reference.events.some(event => event.type === 'fairing'));
assert.ok(reference.margin > 350);
assert.equal(reference.stars, 3);
console.log(`Reference 100 kg LEO: Ap=${k(reference.telemetry.apoapsis)} km, Pe=${k(reference.telemetry.periapsis)} km, ` +
    `e=${reference.telemetry.eccentricity.toFixed(5)}, margin=${reference.margin.toFixed(0)} m/s, max-Q=${k(reference.maxQ)} kPa, ` +
    `T+${reference.time.toFixed(2)} s, ${reference.vehicle.cost} cr, ${reference.stars} stars`);

for (const mission of missions.filter(mission => ['hop', 'cargo', 'gto'].includes(mission.id))) {
    const flight = fly(mission);
    assert.equal(flight.status, 'success', `${mission.name}: ${flight.phase}`);
    if (mission.altitude) assert.ok(flight.telemetry.altitude > mission.altitude);
    else assert.ok(flight.telemetry.periapsis > mission.periapsis && Number.isFinite(flight.telemetry.apoapsis));
    if (mission.apoapsis) assert.ok(Math.abs(flight.telemetry.apoapsis - mission.apoapsis) <= mission.tolerance);
    console.log(`${mission.name}: ${mission.altitude ? `altitude ${k(flight.telemetry.altitude)} km`
        : `Ap/Pe=${k(flight.telemetry.apoapsis)}/${k(flight.telemetry.periapsis)} km`}`);
}

const bad = fly(hop, ['k90', 'fins', 'k8', 'payload', 'light'], { enabled: false });
assert.equal(bad.status, 'failed');
assert.match(bad.phase, /max-Q/);
assert.equal(bad.fairing, false);
assert.ok(bad.maxQ > partsById.light.qLimit);
const padFailure = fly(ref, ['h25', 'k18', 'payload', 'shield']);
assert.match(padFailure.phase, /liftoff thrust/);
assert.equal(padFailure.status, 'failed');
assert.ok(padFailure.vehicle.warnings.some(warning => warning.includes('propellant mismatch')));
near(padFailure.telemetry.velocity, RADIUS * ROTATION, 0.001, 'Rotating pad inertial speed');
const tumble = fly(ref, ref.stack.filter(id => id !== 'fins'));
assert.match(tumble.phase, /tumble/);
console.log(`Bad designs: light fairing torn at ${k(bad.maxQ)} kPa, mismatched engine TWR ${padFailure.vehicle.twr}, finless reference tumbled`);

const solid = createFlight(compile(['s4', 'fins', 'ring', 'x7', 'x1', 'payload', 'shield'], 25), hop, { enabled: false });
solid.throttle = 0.6;
stepFlight(solid);
const fuelAfterIgnition = solid.fuel[0].solid;
solid.throttle = 0;
stepFlight(solid);
assert.ok(solid.fuel[0].solid < fuelAfterIgnition);
near(solid.fuel[0].solid, partsById.s4.fuel - 2 * DT * partsById.s4.thrust / (partsById.s4.vacIsp * G0), 1e-6, 'Solid burns at full mass flow');
assert.equal(stageFlight(solid), false);
const liquid = createFlight(compile(['k90', 'fins', 'k8', 'ring', 'x7', 'x1', 'payload', 'shield'], 25), hop, { enabled: false });
stepFlight(liquid);
assert.equal(stageFlight(liquid), true);
assert.equal(jettison(liquid), true);
stepFlight(liquid);
const massBefore = liquid.telemetry.mass;
liquid.throttle = 0;
stepFlight(liquid);
near(liquid.telemetry.mass, massBefore, 1e-7, 'Shutdown retains all propellant');
liquid.throttle = 1;
stepFlight(liquid);
assert.equal(liquid.ignition[1][0].starts, 2);
assert.ok(liquid.telemetry.mass < massBefore);
console.log('Control checks: solid burns through cutoff, stage separation and fairing release work, hypergolic restart consumes propellant.');

const root = fileURLToPath(new URL('../', import.meta.url));
const shotsPath = '/tmp/claude-1000/s/120586885155/scratchpad/shots';

async function openPort() {
    const probe = createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const port = probe.address().port;
    await new Promise((done, reject) => probe.close(error => error ? reject(error) : done()));
    return port;
}

async function verifyBrowser() {
    const { chromium, devices } = await import('playwright');
    const port = await openPort();
    const origin = `http://127.0.0.1:${port}`;
    const vite = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'),
        '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    const stopped = once(vite, 'exit');
    let output = '';
    for (const pipe of [vite.stdout, vite.stderr]) pipe.on('data', data => { output += data; });
    const current = async page => page.evaluate(() => window.__ascent.state());
    const advance = async (page, seconds) => {
        await page.evaluate(n => window.__ascent.advance(n), seconds);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    };
    const capture = async (page, name, fullPage = false) => {
        await page.screenshot({ path: resolve(shotsPath, `ascent-${name}.png`), fullPage, animations: 'disabled' });
    };
    let browser;
    try {
        let ready = false;
        for (let attempt = 0; attempt < 100 && vite.exitCode === null; attempt++) {
            ready = await fetch(origin).then(result => result.ok, () => false);
            if (ready) break;
            await delay(100);
        }
        assert.ok(ready, `Vite did not start:\n${output}`);
        await mkdir(shotsPath, { recursive: true });
        browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
        const errors = [];
        const desktop = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
        desktop.on('pageerror', error => errors.push(error.message));
        await desktop.goto(origin);
        await desktop.getByRole('link', { name: /^Play Ascent/ }).waitFor();
        const cards = await desktop.getByRole('link', { name: /^Play / }).count();
        assert.ok(cards >= 7, `Expected Ascent and the existing board cards, found ${cards}`);
        await desktop.getByRole('link', { name: /^Play Ascent/ }).click();
        await desktop.locator('canvas').waitFor();
        await desktop.getByRole('button', { name: 'New stack' }).click();
        await desktop.getByRole('button', { name: 'Add K-90 Rift' }).click();
        await desktop.getByRole('button', { name: 'Tanks', exact: true }).click();
        await desktop.getByRole('combobox', { name: 'Snap position' }).selectOption('above');
        await desktop.getByRole('button', { name: 'Add Kerosene tank · 8 t' }).click();
        assert.equal(await desktop.locator('.stack-part').count(), 3);
        assert.match(await desktop.locator('.warnings').innerText(), /without fairing/);
        await desktop.getByRole('button', { name: 'Load reference' }).click();
        await desktop.getByRole('button', { name: 'Engines', exact: true }).click();
        await capture(desktop, 'builder');

        await desktop.getByRole('button', { name: /^Launch/ }).click();
        await advance(desktop, 3.0);
        assert.ok((await current(desktop)).t.altitude > 3);
        await capture(desktop, 'launch');
        await advance(desktop, 175.6);
        assert.equal((await current(desktop)).stage, 1);
        await capture(desktop, 'staging');
        await advance(desktop, 230);
        assert.equal((await current(desktop)).status, 'success');
        await desktop.getByText('Orbit map', { exact: true }).waitFor();
        await capture(desktop, 'orbit');
        await desktop.getByRole('button', { name: /Assembly/ }).click();
        await desktop.getByRole('checkbox', { name: 'Enable guidance' }).uncheck();
        await desktop.getByRole('button', { name: /^Launch/ }).click();
        await advance(desktop, 2);
        await desktop.keyboard.press('ArrowRight');
        assert.ok((await current(desktop)).command > 0, 'Keyboard pitch changes command');
        await desktop.keyboard.press('x');
        assert.equal((await current(desktop)).throttle, 0);
        await desktop.keyboard.press('Space');
        assert.equal((await current(desktop)).stage, 1);
        await desktop.keyboard.press('f');
        assert.equal((await current(desktop)).fairing, false);

        const phone = await browser.newPage({ ...devices['iPhone 13'], deviceScaleFactor: 1, defaultBrowserType: 'chromium' });
        phone.on('pageerror', error => errors.push(error.message));
        await phone.goto(`${origin}/g/Ascent`);
        await phone.locator('canvas').waitFor();
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'Phone builder overflows horizontally');
        await capture(phone, 'phone', true);
        await phone.getByRole('button', { name: /^Launch/ }).tap();
        await advance(phone, 5);
        await phone.getByRole('button', { name: 'Pitch toward horizon' }).tap();
        assert.ok((await current(phone)).command > 0, 'Touch pitch changes command');
        await phone.getByRole('button', { name: 'Orbit view' }).tap();
        assert.equal(await phone.getByText('Orbit map', { exact: true }).count(), 1);
        await phone.getByRole('button', { name: 'Chase view' }).tap();
        assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth === innerWidth), 'Phone flight overflows horizontally');
        await capture(phone, 'phone-flight', true);
        assert.deepEqual(errors, []);

        if (process.argv.includes('--cover')) {
            const cover = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1 });
            await cover.goto(`${origin}/g/Ascent`);
            await cover.locator('canvas').waitFor();
            await cover.getByRole('button', { name: /^Launch/ }).click();
            await advance(cover, 2.5);
            await cover.evaluate(() => window.__ascent.cover());
            await cover.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
            const cdp = await cover.context().newCDPSession(cover);
            const picture = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: 90, fromSurface: true });
            await writeFile(resolve(root, 'public/games/ascent-cover.webp'), Buffer.from(picture.data, 'base64'));
        }
        console.log(`Desktop and phone checked; screenshots in ${shotsPath}`);
    } finally {
        try {
            await browser?.close();
        } finally {
            if (vite.exitCode === null && vite.signalCode === null) process.kill(vite.pid, 'SIGTERM');
            await stopped;
        }
    }
}

if (!process.argv.includes('--physics-only')) await verifyBrowser();
