// Orbit Slinger: flight physics. Pure functions, no three.js and no DOM, so
// the game and scripts/verify-orbit-levels.mjs run exactly the same code.
//
// Bodies are point masses on fixed rails (static, or circular orbits around
// another body); only the probe is integrated. The orbit clock starts at
// launch, so a given angle and power always fly the same path.

export const SIM_DT = 1 / 120; // fixed physics step (s)
export const PROBE_RADIUS = 0.3;
export const MAX_LAUNCH_SPEED = 22; // u/s at 100% power
export const MIN_POWER = 5; // %
export const BURN_ACCEL = 12; // u/s^2, prograde
export const MAX_FLIGHT = 40; // s of flight before the probe counts as lost
export const PREVIEW_TIME = 0.7; // s of path shown by the aim preview
export const BOUNDS_MARGIN = 4; // u past the level bounds before "lost"

const DEG = Math.PI / 180;

// Turn a level definition (see levels.js) into a flat system: nodes in an
// array (parents before children), with indices instead of ids.
export function compileLevel(level) {
    const nodes = [];
    const index = {};
    const add = (def, isTarget) => {
        const n = {
            id: def.id || 'target',
            radius: def.radius,
            gm: isTarget ? 0 : (def.gm || 0),
            x: def.x || 0,
            y: def.y || 0,
            parent: -1,
            orbitR: 0,
            omega: 0,
            phase: 0,
        };
        if (def.orbit) {
            const p = index[def.orbit.around];
            if (p === undefined) throw new Error(`${level.id}: ${n.id} orbits unknown body ${def.orbit.around}`);
            n.parent = p;
            n.orbitR = def.orbit.radius;
            n.omega = (2 * Math.PI) / def.orbit.period; // negative period = clockwise
            n.phase = (def.orbit.phase || 0) * DEG;
        }
        index[n.id] = nodes.length;
        nodes.push(n);
    };
    level.bodies.forEach((b) => add(b, false));
    add(level.target, true);
    const home = index[level.home];
    if (home === undefined || nodes[home].parent !== -1) throw new Error(`${level.id}: home must be a static body`);
    return {
        nodes,
        bodyCount: level.bodies.length,
        targetIndex: nodes.length - 1,
        home,
        halfW: level.bounds[0],
        halfH: level.bounds[1],
        fuel: level.fuel || 0,
        maxPower: level.maxPower || 100,
    };
}

// Fill pos (Float64Array of 2 * nodes) with every node's position at time t.
export function positionsAt(sys, t, pos) {
    const nodes = sys.nodes;
    for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.parent < 0) {
            pos[i * 2] = n.x;
            pos[i * 2 + 1] = n.y;
        } else {
            const a = n.phase + n.omega * t;
            pos[i * 2] = pos[n.parent * 2] + Math.cos(a) * n.orbitR;
            pos[i * 2 + 1] = pos[n.parent * 2 + 1] + Math.sin(a) * n.orbitR;
        }
    }
    return pos;
}

function accel(sys, pos, x, y, out) {
    let ax = 0, ay = 0;
    const nodes = sys.nodes;
    for (let i = 0; i < sys.bodyCount; i++) {
        const gm = nodes[i].gm;
        if (!gm) continue;
        const dx = pos[i * 2] - x;
        const dy = pos[i * 2 + 1] - y;
        const d2 = dx * dx + dy * dy;
        const inv = gm / (d2 * Math.sqrt(d2));
        ax += dx * inv;
        ay += dy * inv;
    }
    out[0] = ax;
    out[1] = ay;
}

// Probe launch point and velocity for an angle (degrees, 0 = +x, CCW) and power (%).
export function launchState(sys, angleDeg, power) {
    const h = sys.nodes[sys.home];
    const a = angleDeg * DEG;
    const cx = Math.cos(a), cy = Math.sin(a);
    const d = h.radius + PROBE_RADIUS + 0.15;
    const sp = (Math.max(MIN_POWER, Math.min(sys.maxPower, power)) / 100) * MAX_LAUNCH_SPEED;
    return { x: h.x + cx * d, y: h.y + cy * d, vx: cx * sp, vy: cy * sp };
}

// A flight in progress. status: flying | crash | lost | won.
export function createFlight(sys, angleDeg, power) {
    const l = launchState(sys, angleDeg, power);
    const f = {
        x: l.x, y: l.y, vx: l.vx, vy: l.vy,
        t: 0, ax: 0, ay: 0,
        fuel: sys.fuel, fuelUsed: 0,
        status: 'flying', hit: -1, burning: false,
        pos: new Float64Array(sys.nodes.length * 2),
        _a: [0, 0],
    };
    positionsAt(sys, 0, f.pos);
    accel(sys, f.pos, f.x, f.y, f._a);
    f.ax = f._a[0];
    f.ay = f._a[1];
    return f;
}

// Advance one fixed step (velocity Verlet). burning: thrust prograde while fuel lasts.
export function stepFlight(sys, f, burning = false) {
    if (f.status !== 'flying') return f.status;
    const dt = SIM_DT;
    f.x += f.vx * dt + 0.5 * f.ax * dt * dt;
    f.y += f.vy * dt + 0.5 * f.ay * dt * dt;
    f.t += dt;
    positionsAt(sys, f.t, f.pos);
    accel(sys, f.pos, f.x, f.y, f._a);
    f.vx += 0.5 * (f.ax + f._a[0]) * dt;
    f.vy += 0.5 * (f.ay + f._a[1]) * dt;
    f.ax = f._a[0];
    f.ay = f._a[1];
    f.burning = false;
    if (burning && f.fuel > 0) {
        f.burning = true;
        const burn = Math.min(dt, f.fuel);
        const sp = Math.hypot(f.vx, f.vy) || 1;
        f.vx += (f.vx / sp) * BURN_ACCEL * burn;
        f.vy += (f.vy / sp) * BURN_ACCEL * burn;
        f.fuel -= burn;
        f.fuelUsed += burn;
        if (f.fuel < 1e-9) f.fuel = 0;
    }

    const nodes = sys.nodes;
    for (let i = 0; i < sys.bodyCount; i++) {
        const dx = f.pos[i * 2] - f.x;
        const dy = f.pos[i * 2 + 1] - f.y;
        const rr = nodes[i].radius + PROBE_RADIUS;
        if (dx * dx + dy * dy < rr * rr) {
            f.status = 'crash';
            f.hit = i;
            return f.status;
        }
    }
    const ti = sys.targetIndex;
    const tdx = f.pos[ti * 2] - f.x;
    const tdy = f.pos[ti * 2 + 1] - f.y;
    const tr = nodes[ti].radius;
    if (tdx * tdx + tdy * tdy < tr * tr) {
        f.status = 'won';
        return f.status;
    }
    if (Math.abs(f.x) > sys.halfW + BOUNDS_MARGIN || Math.abs(f.y) > sys.halfH + BOUNDS_MARGIN || f.t >= MAX_FLIGHT) {
        f.status = 'lost';
    }
    return f.status;
}

// Points of the first `seconds` of a coasting flight, every `every` steps.
export function previewPath(sys, angleDeg, power, seconds = PREVIEW_TIME, every = 3) {
    const f = createFlight(sys, angleDeg, power);
    const pts = [f.x, f.y];
    const steps = Math.round(seconds / SIM_DT);
    for (let i = 1; i <= steps; i++) {
        if (stepFlight(sys, f) !== 'flying') {
            pts.push(f.x, f.y);
            break;
        }
        if (i % every === 0) pts.push(f.x, f.y);
    }
    return pts;
}

// Fly a whole shot without rendering. burnPlan(t) -> boolean decides when to
// burn (used by the level verifier). Returns the final flight state.
export function simulate(sys, angleDeg, power, burnPlan = null) {
    const f = createFlight(sys, angleDeg, power);
    while (stepFlight(sys, f, burnPlan ? burnPlan(f.t) : false) === 'flying');
    return f;
}
