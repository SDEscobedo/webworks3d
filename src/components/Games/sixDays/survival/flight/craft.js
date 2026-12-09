// Six Days: the time-travel craft and its camera (pure logic, no three.js).
// Third-person arcade flight: steer (yaw), throttle, climb/dive, a short
// boost; the craft can skim and dip into the water. The camera is a gimbal
// that tilts toward the subject; the photo score is a pure function.
//
// Flight input (from the runner, all in craft terms):
//   { mx: steer -1..1 (right +), my: throttle -1..1, climb: -1..1,
//     camera: bool (held = framing), boost: bool, sonar: bool, light: bool }
// sonar and light are edges: true on the step the button went down.
import { clamp, clamp01 } from '../core.js';

export const CRAFT = {
    cruise: 11, // speed at neutral throttle; full back = hover, full = 2x
    turnRate: 1.55, // rad/s
    yawAccel: 6,
    accel: 2.2, // speed response (1/s)
    climbSpeed: 9,
    climbAccel: 3,
    boostSpeed: 24,
    boostTime: 0.6,
    boostCost: 0.18,
    frameSlow: 0.4, // speed factor while framing a photo
    frameTurn: 0.45,
    waterDrag: 0.55, // speed factor under water
    clearance: 1.2, // above the terrain
    scrapeSpeed: 9,
    energyRegen: 0.05,
    sonarCost: 0.22,
    sonarCooldown: 1.4,
    sonarRange: 100,
    sonarSpeed: 70, // ring growth, units/s
    revealTime: 5,
    batteryDrain: 1 / 45,
    batteryRegen: 1 / 100,
    focusTime: 0.6, // the focus ring closes over this
    halfFov: 0.5, // rad, horizontal half field of the viewfinder
    pitchMin: -1.35, pitchMax: 1.25,
    gimbalRate: 5,
};

export function createCraft(x = 0, y = 14, z = 0, yaw = 0) {
    return {
        x, y, z, yaw,
        speed: CRAFT.cruise, vy: 0, yawRate: 0,
        px: 0, py: 0, pz: 0, // external push velocity (shock waves, gusts)
        boostT: 0, bank: 0, wet: false,
        energy: 1, battery: 1, light: false,
        sonarT: -1, sonarCd: 0, sonarX: 0, sonarZ: 0,
        framing: false, frameT: 0, focus: 0, steady: 1, aimPitch: -0.35, target: null,
        shotCd: 0, scrapeCd: 0,
    };
}

export const fwdX = (yaw) => Math.sin(yaw);
export const fwdZ = (yaw) => -Math.cos(yaw);
export const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// advance the craft one step; returns events as an array of [type, data]
export function stepCraft(c, inp, dt, world, opts = {}) {
    const ev = [];
    const ceiling = opts.ceiling ?? 80;
    const frame = c.framing ? CRAFT.frameSlow : 1;
    // yaw: smoothed turn rate
    const wantRate = clamp(inp.mx || 0, -1, 1) * CRAFT.turnRate * (c.framing ? CRAFT.frameTurn : 1);
    c.yawRate += (wantRate - c.yawRate) * (1 - Math.exp(-CRAFT.yawAccel * dt));
    c.yaw = wrapAngle(c.yaw + c.yawRate * dt);
    // throttle and boost
    if (inp.boost && c.boostT <= 0 && c.energy >= CRAFT.boostCost) {
        c.energy -= CRAFT.boostCost;
        c.boostT = CRAFT.boostTime;
        ev.push(['boost', { x: c.x, y: c.y, z: c.z }]);
    }
    let want = CRAFT.cruise * (1 + clamp(inp.my || 0, -1, 1)) * frame;
    if (c.boostT > 0) { c.boostT -= dt; want = CRAFT.boostSpeed + want * 0.5; }
    const wet = c.y < 0;
    if (wet) want *= CRAFT.waterDrag;
    c.speed += (want - c.speed) * (1 - Math.exp(-(c.boostT > 0 ? 8 : CRAFT.accel) * dt));
    // climb / dive
    const vyWant = clamp(inp.climb || 0, -1, 1) * CRAFT.climbSpeed * (wet ? 0.6 : 1);
    c.vy += (vyWant - c.vy) * (1 - Math.exp(-CRAFT.climbAccel * dt));
    // pushes decay
    const pd = Math.exp(-1.6 * dt);
    c.px *= pd; c.py *= pd; c.pz *= pd;
    c.x += (fwdX(c.yaw) * c.speed + c.px) * dt;
    c.z += (fwdZ(c.yaw) * c.speed + c.pz) * dt;
    c.y += (c.vy + c.py) * dt;
    // water entry and exit
    if (wet !== (c.y < 0)) ev.push(['splash', { x: c.x, z: c.z, into: c.y < 0 }]);
    c.wet = c.y < 0;
    // terrain and ceiling
    const floor = world.height(c.x, c.z) + CRAFT.clearance;
    if (c.y < floor) {
        const hard = c.vy < -4 || c.speed > CRAFT.scrapeSpeed;
        c.y = floor;
        if (c.vy < 0) c.vy = 0;
        if (c.py < 0) c.py = 0;
        c.scrapeCd -= dt;
        if (hard && c.scrapeCd <= 0) { c.scrapeCd = 0.8; ev.push(['scrape', { x: c.x, y: c.y, z: c.z }]); }
        c.speed *= 0.97;
    } else c.scrapeCd = Math.max(0, c.scrapeCd - dt);
    if (c.y > ceiling) { c.y = ceiling; if (c.vy > 0) c.vy = 0; }
    // keep inside the world: turn back softly at the edge
    const r = Math.hypot(c.x, c.z), R = world.radius;
    if (r > R) {
        const k = (r - R) / r;
        c.x -= c.x * k; c.z -= c.z * k;
        const inward = Math.atan2(-c.x, c.z); // yaw that points at the centre
        c.yaw = wrapAngle(c.yaw + wrapAngle(inward - c.yaw) * Math.min(1, dt * 1.5));
    }
    // visual bank from the turn rate
    c.bank = clamp(-c.yawRate * 0.42, -0.6, 0.6);
    // energy and the searchlight battery
    c.energy = clamp01(c.energy + CRAFT.energyRegen * dt);
    if (inp.light) {
        if (c.light) c.light = false;
        else if (c.battery > 0.05) c.light = true;
        ev.push(['light', { on: c.light }]);
    }
    if (c.light) { c.battery = clamp01(c.battery - CRAFT.batteryDrain * dt); if (c.battery <= 0) { c.light = false; ev.push(['light', { on: false, empty: true }]); } }
    else c.battery = clamp01(c.battery + CRAFT.batteryRegen * dt);
    // sonar
    c.sonarCd = Math.max(0, c.sonarCd - dt);
    if (c.sonarT >= 0) { c.sonarT += dt; if (c.sonarT * CRAFT.sonarSpeed > CRAFT.sonarRange) c.sonarT = -1; }
    if (inp.sonar) {
        if (c.sonarCd <= 0 && c.energy >= CRAFT.sonarCost) {
            c.energy -= CRAFT.sonarCost;
            c.sonarCd = CRAFT.sonarCooldown;
            c.sonarT = 0; c.sonarX = c.x; c.sonarZ = c.z;
            ev.push(['sonar', { x: c.x, z: c.z }]);
        } else ev.push(['denied']);
    }
    return ev;
}

// ---------- photography ----------
// Score one photo. All angles in radians, distance in world units.
//   dist, near, far: the subject's distance and its ideal range
//   off: horizontal off-centre angle; offV: vertical (gimbal lag)
//   elev: look-down angle onto the subject (for flat life on the ground);
//         use elevOk: false for subjects where the angle does not matter
//   focus 0..1, steady 0..1, light 0..1 (1 = well lit)
// Returns { q 0..1, stars 0..3, parts }. 0 stars = not usable (not recorded).
export function scorePhoto({ dist, near, far, off, offV = 0, elev = 0.7, elevOk = true, focus, steady, light = 1, halfFov = CRAFT.halfFov }) {
    if (Math.abs(off) > halfFov || Math.abs(offV) > halfFov * 0.8) return { q: 0, stars: 0, parts: { inFrame: 0 } };
    const d = dist < near ? Math.pow(dist / near, 1.5) : dist <= far ? 1 : clamp01(1 - (dist - far) / (far * 1.1));
    const ro = Math.hypot(off / halfFov, offV / (halfFov * 0.8));
    const centre = clamp01(1 - 0.85 * ro * ro);
    // 25..65 degrees down is ideal for life on the ground; grazing looks flat
    const deg = elev * 57.3;
    const angle = !elevOk ? 1 : deg < 25 ? clamp01(0.25 + 0.75 * Math.max(0, deg) / 25) : deg <= 65 ? 1 : clamp01(1 - (deg - 65) / 60);
    const st = 0.35 + 0.65 * clamp01(steady);
    const lit = 0.7 + 0.3 * clamp01(light);
    const f = clamp01(focus);
    const sharp = f >= 1 ? 1 : 0.25 + 0.35 * f;
    const q = clamp01(d * centre * angle * st * lit * sharp);
    let stars = q >= 0.72 ? 3 : q >= 0.48 ? 2 : q >= 0.16 ? 1 : 0;
    if (f < 1) stars = Math.min(stars, 1); // a photo without focus is at most a record shot
    return { q, stars, parts: { dist: d, centre, angle, steady: st, light: lit, sharp } };
}
export const STAR_Q = [0.16, 0.48, 0.72];

// Geometry of a subject seen from the craft: { dist, off, pitch, elev, horiz }
export function viewOf(c, s) {
    const dx = s.x - c.x, dy = s.y - c.y, dz = s.z - c.z;
    const horiz = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, -dz); // yaw that points at it
    const pitch = Math.atan2(dy, horiz);
    return { dist: Math.hypot(horiz, dy), horiz, off: wrapAngle(bearing - c.yaw), pitch, elev: -pitch, bearing };
}

// Framing: choose the subject nearest the centre of the viewfinder within
// reach and swing the gimbal to it. subjects: [{ id, x, y, z, near, far, ... }]
export function updateFraming(c, inp, dt, subjects) {
    const ev = [];
    c.shotCd = Math.max(0, c.shotCd - dt);
    // steadiness: low turn rate and low speed changes, smoothed
    const unsteady = Math.min(1, Math.abs(c.yawRate) / 0.9 + Math.abs(c.vy) / 9 * 0.5 + Math.hypot(c.px, c.pz, c.py) / 10 + (c.boostT > 0 ? 1 : 0));
    c.steady += (1 - unsteady - c.steady) * (1 - Math.exp(-4 * dt));
    if (inp.camera) {
        if (!c.framing) { c.framing = true; c.frameT = 0; c.focus = 0; c.target = null; ev.push(['frame']); }
        c.frameT += dt;
        let best = null, bestK = Infinity, bestV = null;
        for (const s of subjects) {
            const v = viewOf(c, s);
            if (Math.abs(v.off) > CRAFT.halfFov * 1.05 || v.dist > s.far * 2.4) continue;
            const k = Math.abs(v.off) + v.dist / (s.far * 6);
            if (k < bestK) { bestK = k; best = s; bestV = v; }
        }
        if ((best && best.id) !== (c.target && c.target.id)) { c.target = best; c.focus = 0; }
        const want = best ? clamp(bestV.pitch, CRAFT.pitchMin, CRAFT.pitchMax) : -0.35;
        c.aimPitch += (want - c.aimPitch) * (1 - Math.exp(-CRAFT.gimbalRate * dt));
        // the focus ring closes while the frame is steady enough
        const rate = c.steady > 0.35 ? 1 : 0.35;
        c.focus = clamp01(c.focus + dt / CRAFT.focusTime * rate);
    } else if (c.framing) {
        c.framing = false;
        if (c.frameT > 0.1 && c.shotCd <= 0) {
            c.shotCd = 0.35;
            ev.push(['shoot', c.target]);
        }
        c.target = null;
    } else {
        c.aimPitch += (-0.35 - c.aimPitch) * (1 - Math.exp(-3 * dt));
    }
    return ev;
}

// Evaluate the shot just taken on the framed subject
export function evaluateShot(c, s, light) {
    if (!s) return { q: 0, stars: 0, parts: { inFrame: 0 } };
    const v = viewOf(c, s);
    return scorePhoto({
        dist: v.dist, near: s.near, far: s.far, off: v.off, offV: v.pitch - c.aimPitch,
        elev: v.elev, elevOk: s.elevOk !== false, focus: c.focus, steady: c.steady, light,
    });
}

// ---------- bot helpers ----------
// steer and climb toward a point; returns a partial input
export function flyTo(c, x, y, z, { slowAt = 25, minSpeed = -0.6 } = {}) {
    const dx = x - c.x, dz = z - c.z;
    const d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, -dz);
    const dyaw = wrapAngle(want - c.yaw);
    const mx = clamp(dyaw * 2.2, -1, 1);
    // slow down when the target is close or behind
    let my = d < slowAt ? clamp(-1 + (d / slowAt) * 1.2, minSpeed, 0.2) : 0.4;
    if (Math.abs(dyaw) > 1.2) my = Math.min(my, -0.4);
    const climb = clamp((y - c.y) * 0.4, -1, 1);
    return { mx, my, climb, d, dyaw };
}
