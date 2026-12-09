// Light Clock: special-relativity formulas. Pure functions, no three.js and
// no DOM, so the game and scripts/verify-light-clock.mjs run the same code.
//
// Units: c = 1. The ship moves at speed beta along its forward axis relative
// to the "station frame" (the rest frame of the stars and the station).
// Angles are measured from the direction of motion: theta = 0 is straight
// ahead, theta = pi straight behind.
//
// The vertex shaders in assets.js repeat aberrate() and doppler() in GLSL;
// keep the two in step.

export const BETA_MAX = 0.99;
export const RAPIDITY_MAX = Math.atanh(BETA_MAX);

// Lorentz factor gamma = 1 / sqrt(1 - beta^2).
export function gamma(beta) {
    return 1 / Math.sqrt(1 - beta * beta);
}

// Length contraction factor: an object of rest length L0 moving at beta is
// measured L0 / gamma long along the motion (unchanged across it).
export function contraction(beta) {
    return Math.sqrt(1 - beta * beta);
}

export function contractedLength(restLength, beta) {
    return restLength * contraction(beta);
}

// Relativistic aberration. A star at angle theta from the direction of
// motion in the station frame is seen from the ship at theta', with
//   cos theta' = (cos theta + beta) / (1 + beta cos theta).
// Takes and returns cosines.
export function aberrate(cosTheta, beta) {
    return (cosTheta + beta) / (1 + beta * cosTheta);
}

// The inverse: ship-frame angle back to the station frame.
export function unaberrate(cosThetaShip, beta) {
    return (cosThetaShip - beta) / (1 - beta * cosThetaShip);
}

// Doppler factor for light arriving from ship-frame angle theta' (the angle
// at which the ship sees the source):
//   D = nu_ship / nu_station = 1 / (gamma (1 - beta cos theta')).
// D > 1 is a blueshift. Equivalent to gamma (1 + beta cos theta) in terms of
// the station-frame angle (see dopplerFromStation).
export function doppler(cosThetaShip, beta) {
    return 1 / (gamma(beta) * (1 - beta * cosThetaShip));
}

export function dopplerFromStation(cosTheta, beta) {
    return gamma(beta) * (1 + beta * cosTheta);
}

// A blackbody of temperature T seen with Doppler factor D is again a
// blackbody, of temperature D * T.
export function shiftedTemperature(T, D) {
    return T * D;
}

// Relativistic beaming of a point source. Bolometric (all-wavelength) flux
// scales as D^4: D^2 from aberration concentrating the solid angle, D from
// the photon energy, D from the arrival rate. The game uses this exponent
// (BEAM_EXPONENT); a single narrow band would use D^(3 - alpha) instead.
export const BEAM_EXPONENT = 4;
export function beaming(D, exponent = BEAM_EXPONENT) {
    return Math.pow(D, exponent);
}

// ---------- the light clock ----------
// A light clock is two mirrors a distance L apart across the direction of
// motion; a photon bounces between them. One tick is a round trip. In the
// ship frame a tick takes T0 = 2L / c of proper time tau. Time is counted
// in ticks, so T0 = 1 and the photon covers the gap in half a tick.
//
// In the station frame the clock moves at beta, so the photon runs a
// diagonal: speed c, sideways (transverse) speed c / gamma, and each tick
// takes gamma ticks of station time t.

// Photon height above the bottom mirror (0..1, in units of L) at proper
// time tau (in ticks). It leaves the bottom mirror at tau = 0.
export function photonHeight(tau) {
    const f = tau - Math.floor(tau);
    return f < 0.5 ? 2 * f : 2 - 2 * f;
}

export function createClockRun() {
    return {
        t: 0, // station-frame (coordinate) time, ticks
        tau: 0, // ship proper time, ticks
        x: 0, // ship position in the station frame, units of L
    };
}

// Advance a run by dt of station time while the speed goes from beta0 to
// beta1 (linearly over the step). Proper time is the integral of dt / gamma;
// the trapezoid rule is exact when the speed is constant. In units of L and
// ticks, c = 2 (light crosses the gap L in half a tick), so the ship moves
// 2 beta dt.
export function stepClock(run, dt, beta0, beta1 = beta0) {
    run.t += dt;
    run.tau += 0.5 * dt * (1 / gamma(beta0) + 1 / gamma(beta1));
    run.x += dt * (beta0 + beta1); // 2 * (beta0 + beta1) / 2 * dt
    return run;
}

// Cruise: a smooth sweep 0 -> BETA_MAX -> 0. It sweeps rapidity
// (eta = atanh beta) rather than beta, so the time is spread evenly over
// what changes: low speeds get as much time as the extreme end.
export function cruiseBeta(time, period) {
    const phase = (1 - Math.cos((2 * Math.PI * time) / period)) / 2;
    return Math.tanh(RAPIDITY_MAX * phase);
}

// Move beta toward a target at a limited rate of change of rapidity (a ship
// with finite acceleration). rate is in rapidity per second.
export function approachBeta(beta, target, rate, dt) {
    const eta = Math.atanh(beta);
    const goal = Math.atanh(Math.min(Math.max(target, 0), BETA_MAX));
    const step = rate * dt;
    const next = Math.abs(goal - eta) <= step ? goal : eta + Math.sign(goal - eta) * step;
    return Math.tanh(next);
}
