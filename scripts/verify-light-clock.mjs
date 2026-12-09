// Checks Light Clock's physics (src/components/Games/lightClock/relativity.js)
// against closed-form values, to 1e-9.
//
// Usage (Node 22+): node scripts/verify-light-clock.mjs
//
// Exits non-zero if any check fails.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const file = resolve(here, '../src/components/Games/lightClock/relativity.js');
// package.json has no "type": "module", so load the ES module as a data URL.
const R = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(file, 'utf8')).toString('base64'));

const TOL = 1e-9;
let failed = 0, passed = 0;
function check(name, got, want, tol = TOL) {
    const err = Math.abs(got - want) / Math.max(1, Math.abs(want));
    if (!(err <= tol)) {
        failed++;
        console.log(`FAIL ${name}: got ${got}, want ${want} (rel err ${err.toExponential(2)})`);
    } else {
        passed++;
    }
}

const BETAS = [0, 0.1, 0.5, 0.6, 0.8, 0.9, 0.99];

// gamma: closed forms for "nice" speeds, and the definition elsewhere
check('gamma(0)', R.gamma(0), 1);
check('gamma(0.6)', R.gamma(0.6), 1.25);
check('gamma(0.8)', R.gamma(0.8), 5 / 3);
check('gamma(sqrt(3)/2)', R.gamma(Math.sqrt(3) / 2), 2);
check('gamma(0.99)', R.gamma(0.99), 1 / Math.sqrt(0.0199));
check('gamma(0.1)', R.gamma(0.1), 10 / Math.sqrt(99));

for (const b of BETAS) {
    const g = 1 / Math.sqrt(1 - b * b);
    // contraction: 1/gamma, and L0 = 100 m measured as 100/gamma
    check(`contraction(${b})`, R.contraction(b), 1 / g);
    check(`contractedLength(100, ${b})`, R.contractedLength(100, b), 100 / g);

    // aberration at theta = 0, 90, 180 deg (station frame)
    check(`aberrate(cos 0, ${b})`, R.aberrate(1, b), 1); // straight ahead stays ahead
    check(`aberrate(cos 90, ${b})`, R.aberrate(0, b), b); // side moves forward to cos theta' = beta
    check(`aberrate(cos 180, ${b})`, R.aberrate(-1, b), -1); // straight behind stays behind
    // the ring at 90 deg in the ship frame came from cos theta = -beta
    check(`unaberrate(cos 90, ${b})`, R.unaberrate(0, b), -b);
    // round trip at an arbitrary angle
    const c = Math.cos(1.1);
    check(`unaberrate(aberrate) ${b}`, R.unaberrate(R.aberrate(c, b), b), c);

    // Doppler at ship-frame theta' = 0, 90, 180 deg
    check(`doppler(0 deg, ${b})`, R.doppler(1, b), Math.sqrt((1 + b) / (1 - b))); // longitudinal blueshift
    check(`doppler(90 deg, ${b})`, R.doppler(0, b), 1 / g); // transverse: pure time dilation, redshift
    check(`doppler(180 deg, ${b})`, R.doppler(-1, b), Math.sqrt((1 - b) / (1 + b))); // longitudinal redshift
    // the station-frame form agrees: D = gamma (1 + beta cos theta)
    check(`dopplerFromStation(90 deg station, ${b})`, R.dopplerFromStation(0, b), g); // side star seen ahead, blueshifted by gamma
    check(`doppler forms agree ${b}`, R.dopplerFromStation(c, b), R.doppler(R.aberrate(c, b), b));
    // beaming: D^4
    check(`beaming ahead ${b}`, R.beaming(R.doppler(1, b)), Math.pow((1 + b) / (1 - b), 2));
}
check('BEAM_EXPONENT', R.BEAM_EXPONENT, 4);
check('shiftedTemperature', R.shiftedTemperature(5800, 2), 11600);

// photon height: a triangle wave, bottom at whole ticks, top at half ticks
check('photonHeight(0)', R.photonHeight(0), 0);
check('photonHeight(0.25)', R.photonHeight(0.25), 0.5);
check('photonHeight(0.5)', R.photonHeight(0.5), 1);
check('photonHeight(3.75)', R.photonHeight(3.75), 0.5);

// tau / t = 1/gamma over a run at constant speed (game-sized steps)
for (const b of BETAS) {
    const run = R.createClockRun();
    const dt = 1 / 60 / 1.5; // one 60 fps frame at 1.5 s per tick
    for (let i = 0; i < 60 * 600; i++) R.stepClock(run, dt, b); // 10 minutes
    check(`tau/t over a run (${b})`, run.tau / run.t, Math.sqrt(1 - b * b));
    check(`x = beta c t over a run (${b})`, run.x, 2 * b * run.t); // c = 2 L per tick
}
// a run through a speed ramp: tau = integral of sqrt(1 - beta^2) dt.
// For beta = s (s from 0 to B over time T), the integral is
// T/(2B) (B sqrt(1-B^2) + asin B); fine steps make the trapezoid exact to 1e-9.
{
    const B = 0.95, T = 50, n = 2_000_000;
    const run = R.createClockRun();
    for (let i = 0; i < n; i++) R.stepClock(run, T / n, (B * i) / n, (B * (i + 1)) / n);
    check('tau over a speed ramp', run.tau, (T / (2 * B)) * (B * Math.sqrt(1 - B * B) + Math.asin(B)), 1e-9);
}
// the moving clock's tick in the station frame: gamma ticks of t
{
    const b = 0.8, g = 5 / 3;
    const run = R.createClockRun();
    const dt = 1e-4;
    while (run.tau < 1 - 1e-12) R.stepClock(run, Math.min(dt, (1 - run.tau) * g), b);
    check('one proper tick = gamma ticks of t (0.8c)', run.t, g);
    // the photon's diagonal: half a tick covers L across and beta c gamma/2 along
    const along = 2 * b * (g / 2), across = 1;
    check('diagonal path length = c * gamma/2', Math.hypot(along, across), 2 * (g / 2));
}

// cruise and acceleration stay in range and hit the ends
check('cruiseBeta(0)', R.cruiseBeta(0, 40), 0);
check('cruiseBeta(half period)', R.cruiseBeta(20, 40), R.BETA_MAX);
check('approachBeta reaches target', R.approachBeta(0.5, 0.6, 100, 1), 0.6);
check('approachBeta clamps to BETA_MAX', R.approachBeta(0.5, 1.5, 100, 1), R.BETA_MAX);

console.log(`${passed} checks passed, ${failed} failed`);
if (failed) process.exit(1);
