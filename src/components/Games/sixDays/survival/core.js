// Six Days survival: the level framework (pure logic, no three.js).
//
// A level is a plug-in (see levels.js) whose createSim(seed) returns an
// object built on createLevelBase():
//   sim.step(input, dt)   advance one fixed step (FIXED_DT); input is
//                          { mx, my, action } in world terms: mx along +x,
//                          my along -z ("forward"), each in [-1, 1]
//   sim.phase             'flourish' | 'crisisWarning' | 'crisis' | 'outcome'
//   sim.survival          0..1, the one survival meter (0 = lost)
//   sim.growth            0..1, how much you have grown
//   sim.caption           one plain line for the phase banner
//   sim.events            cues since the last drain (sounds, particles)
//   sim.outcome           null, or { survived, stars, growth, score }
// Everything random comes from the seeded rng, so a run is deterministic.

export const FIXED_DT = 1 / 60;
export const PHASES = ['flourish', 'crisisWarning', 'crisis', 'outcome'];

// Mulberry32: small, fast, seedable.
export function createRng(seed) {
    let a = (seed >>> 0) || 1;
    const next = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.range = (lo, hi) => lo + (hi - lo) * next();
    next.pick = (arr) => arr[Math.floor(next() * arr.length)];
    return next;
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const clamp01 = (x) => clamp(x, 0, 1);
export const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

// Stars: none unless you survive; one for surviving, one more for each
// growth threshold reached before the crisis.
export const STAR_THRESHOLDS = [0.5, 0.85];
export function starsFor(survived, growth, thresholds = STAR_THRESHOLDS) {
    if (!survived) return 0;
    return 1 + (growth >= thresholds[0] ? 1 : 0) + (growth >= thresholds[1] ? 1 : 0);
}
export function scoreFor(survived, growth, survival) {
    return Math.round(growth * 1000 + (survived ? 500 + survival * 500 : 0));
}

// The shared part of every level: phase machine, meters, events, outcome.
// durations: { flourish, crisisWarning, crisis } in seconds. A level may end
// the crisis earlier or later by calling base.endCrisis() (then crisis is the
// upper bound), and may hold extra sub-stages inside flourish.
export function createLevelBase(durations, captions) {
    const sim = {
        phase: 'flourish',
        t: 0, // seconds since the level began
        phaseT: 0, // seconds in this phase
        survival: 1,
        growth: 0,
        growthAtCrisis: 0,
        caption: captions.flourish,
        events: [],
        outcome: null,
        durations,
        // seconds left in the current timed phase (HUD countdown)
        get remaining() {
            const d = durations[sim.phase];
            return d ? Math.max(0, d - sim.phaseT) : 0;
        },
        emit(type, data) { sim.events.push(data ? { type, ...data } : { type }); },
        drainEvents() { const e = sim.events; sim.events = []; return e; },
        setPhase(p) {
            if (sim.phase === p) return;
            sim.phase = p;
            sim.phaseT = 0;
            if (captions[p]) sim.caption = captions[p];
            if (p === 'crisisWarning') sim.growthAtCrisis = sim.growth;
            sim.emit('phase', { phase: p });
        },
        hurt(amount) {
            if (sim.phase === 'outcome') return;
            sim.survival = clamp01(sim.survival - amount);
            if (sim.survival <= 0) sim.finish(false);
        },
        heal(amount) { if (sim.phase !== 'outcome') sim.survival = clamp01(sim.survival + amount); },
        grow(amount) {
            // growth counts while conditions are good: the flourish phase
            if (sim.phase === 'flourish') sim.growth = clamp01(sim.growth + amount);
        },
        endCrisis() { if (sim.phase === 'crisis') sim.finish(true); },
        finish(survived) {
            if (sim.phase === 'outcome') return;
            if (sim.phase === 'flourish') sim.growthAtCrisis = sim.growth;
            const growth = sim.growthAtCrisis;
            sim.outcome = {
                survived,
                growth,
                stars: starsFor(survived, growth),
                score: scoreFor(survived, growth, sim.survival),
                time: sim.t,
            };
            sim.phase = 'outcome';
            sim.phaseT = 0;
            sim.caption = survived ? captions.survived : captions.lost;
            sim.emit(survived ? 'win' : 'lose');
        },
        // advance time and the timed transitions; the level calls this first
        // in its step() and does its own work only if it returns true
        tick(dt) {
            if (sim.phase === 'outcome') return false;
            sim.t += dt;
            sim.phaseT += dt;
            const d = durations[sim.phase];
            if (d && sim.phaseT >= d) {
                if (sim.phase === 'flourish') sim.setPhase('crisisWarning');
                else if (sim.phase === 'crisisWarning') sim.setPhase('crisis');
                else if (sim.phase === 'crisis') { sim.finish(true); return false; }
            }
            return true;
        },
    };
    return sim;
}

// Run a level headless with a policy (sim -> input) until the outcome or a
// time limit. Used by the verify script and handy in the console.
export function simulate(level, seed, policy, maxSeconds = 600) {
    const sim = level.createSim(seed);
    const n = Math.ceil(maxSeconds / FIXED_DT);
    const phases = [sim.phase];
    for (let i = 0; i < n && sim.phase !== 'outcome'; i++) {
        sim.step(policy(sim), FIXED_DT);
        if (phases[phases.length - 1] !== sim.phase) phases.push(sim.phase);
        sim.drainEvents();
    }
    return { sim, outcome: sim.outcome, phases };
}

export const IDLE = () => ({ mx: 0, my: 0, action: false });
