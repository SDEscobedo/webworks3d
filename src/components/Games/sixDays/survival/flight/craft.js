// Six Days: the time-travel craft and its camera (pure logic, no three.js).
// Third-person arcade flight in 3D: the stick pitches the nose up or down
// (the craft climbs or dives along its nose) and turns it left or right
// (with bank); a separate throttle sets the speed; a short boost. Near hover
// small lift thrusters still move it up and down. The craft collides with
// the terrain (scrape or crash) and with the water when it hits it steeply.
// The camera is a gimbal that tilts toward the subject.
//
// Flight input (from the runner, all in craft terms):
//   { mx: turn -1..1 (right +), pitch: -1..1 (nose up +), my: throttle -1..1,
//     camera: bool (held = framing), boost: bool, sonar: bool, light: bool }
// (climb is accepted as an old name for pitch.) sonar and light are edges.
import { clamp, clamp01 } from '../core.js';

export const CRAFT = {
    cruise: 11, // speed at neutral throttle; full back = hover, full = 2x
    turnRate: 1.55, // rad/s
    yawAccel: 6,
    accel: 2.2, // speed response (1/s)
    pitchMax: 0.85, // rad, nose angle at full stick
    pitchRate: 3.2, // attitude response (1/s)
    hoverLift: 6, // vertical speed of the lift thrusters at hover
    boostSpeed: 24,
    boostTime: 0.6,
    boostCost: 0.18,
    frameSlow: 0.4, // speed factor while framing a photo
    frameTurn: 0.45,
    waterDrag: 0.55, // speed factor under water
    clearance: 1.0, // hull clearance over the terrain
    bump: 2, // speed into the ground that starts to hurt (a scrape)
    crashSpeed: 5, // speed into the ground that wrecks the craft (cruise into a volcano slope)
    waterHurt: 6, // a steep dive at cruise speed hurts a little // vertical speed into the water that hurts
    waterCrash: 11, // diving into the sea at speed wrecks the craft
    energyRegen: 0.05,
    sonarCost: 0.22,
    sonarCooldown: 1.4,
    sonarRange: 100,
    sonarSpeed: 70, // ring growth, units/s
    revealTime: 5,
    scanTime: 7, // how long a ping shows the direction of all unrecorded life
    batteryDrain: 1 / 45,
    batteryRegen: 1 / 100,
    focusTime: 0.6, // the focus ring closes over this
    halfFov: 0.5, // rad, horizontal half field of the viewfinder
    gimbalMin: -1.35, gimbalMax: 1.25,
    gimbalRate: 5,
};

export function createCraft(x = 0, y = 14, z = 0, yaw = 0) {
    return {
        x, y, z, yaw, pitch: 0,
        speed: CRAFT.cruise, vy: 0, yawRate: 0,
        px: 0, py: 0, pz: 0, // external push velocity (shock waves, gusts, bounces)
        boostT: 0, bank: 0, wet: false,
        energy: 1, battery: 1, light: false,
        sonarT: -1, sonarCd: 0, sonarX: 0, sonarZ: 0,
        framing: false, frameT: 0, focus: 0, steady: 1, aimPitch: -0.35, target: null,
        shotCd: 0, scrapeCd: 0, safeT: 0, high: 0, holdY: y,
    };
}

export const fwdX = (yaw) => Math.sin(yaw);
export const fwdZ = (yaw) => -Math.cos(yaw);
export const wrapAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// hull points in craft terms: [forward, right]
const HULL = [[2.4, 0], [-1.8, 0], [-0.4, 2.6], [-0.4, -2.6]];

// advance the craft one step; returns events as an array of [type, data]
//   opts.top: altitude where a gentle push down starts (no hard wall)
//   opts.safe: altitude above which the haze is dangerous (c.high 0..1)
//   opts.mods: { speedK, turnK, liftK, sink, stall } a level's handicaps
//     (ice, thin air): top speed, turn rate and climb are scaled, sink (m/s)
//     pulls the craft down past the altitude hold, stall drops the nose
const NO_MODS = { speedK: 1, turnK: 1, liftK: 1, sink: 0, stall: false };
export function stepCraft(c, inp, dt, world, opts = {}) {
    const ev = [];
    const top = opts.top ?? 110;
    const m = opts.mods || NO_MODS;
    const frame = c.framing ? CRAFT.frameSlow : 1;
    // turn: smoothed turn rate
    const wantRate = clamp(inp.mx || 0, -1, 1) * CRAFT.turnRate * (c.framing ? CRAFT.frameTurn : 1) * (m.turnK ?? 1);
    c.yawRate += (wantRate - c.yawRate) * (1 - Math.exp(-CRAFT.yawAccel * dt));
    c.yaw = wrapAngle(c.yaw + c.yawRate * dt);
    // pitch: the stick sets the nose angle; released, the nose levels
    let pin = clamp(inp.pitch ?? inp.climb ?? 0, -1, 1);
    // a stall: the nose drops whatever the stick says
    if (m.stall) pin = -0.35 / CRAFT.pitchMax;
    const hands = Math.abs(pin) > 0.001;
    // released, the nose levels fast and the altitude hold takes over
    c.pitch += (pin * CRAFT.pitchMax * (c.framing ? 0.5 : 1) - c.pitch) * (1 - Math.exp(-(hands ? CRAFT.pitchRate : 7) * dt));
    if (!hands && Math.abs(c.pitch) < 0.002) c.pitch = 0;
    // throttle and boost
    if (inp.boost && c.boostT <= 0 && c.energy >= CRAFT.boostCost) {
        c.energy -= CRAFT.boostCost;
        c.boostT = CRAFT.boostTime;
        ev.push(['boost', { x: c.x, y: c.y, z: c.z }]);
    }
    let want = CRAFT.cruise * (1 + clamp(inp.my || 0, -1, 1)) * frame * (m.speedK ?? 1);
    if (c.boostT > 0) { c.boostT -= dt; want = CRAFT.boostSpeed + want * 0.5; }
    const wet = c.y < 0;
    if (wet) want *= CRAFT.waterDrag;
    c.speed += (want - c.speed) * (1 - Math.exp(-(c.boostT > 0 ? 8 : CRAFT.accel) * dt));
    // the craft moves along its nose; near hover the lift thrusters help
    const hover = 1 - clamp01(c.speed / CRAFT.cruise);
    const hs = c.speed * Math.cos(c.pitch);
    c.vy = c.speed * Math.sin(c.pitch) + hover * pin * CRAFT.hoverLift * (wet ? 0.6 : 1);
    if (c.vy > 0) c.vy *= m.liftK ?? 1;
    // altitude hold: with no pitch input the craft keeps the height it had
    // once the nose came level (no sink, no drift); pushes move the hold
    if (hands || Math.abs(c.pitch) > 0.05 || Math.abs(c.py) > 0.8 || Math.abs(c.holdY - c.y) > 6) c.holdY = c.y + c.vy * dt;
    else c.vy = clamp((c.holdY - c.y) * 3, -4, 4);
    // a heavy craft (ice) sinks past the hold
    if (m.sink > 0) { c.vy -= m.sink; c.holdY = Math.min(c.holdY, c.y + c.vy * dt); }
    // pushes decay
    const pd = Math.exp(-1.6 * dt);
    c.px *= pd; c.py *= pd; c.pz *= pd;
    // the top of the sky: a gentle push down, no wall
    if (c.y > top) c.py -= ((c.y - top) * 3 + Math.max(0, c.y - top - 4) * 12) * dt;
    c.x += (fwdX(c.yaw) * hs + c.px) * dt;
    c.z += (fwdZ(c.yaw) * hs + c.pz) * dt;
    const vyAll = c.vy + c.py;
    c.y += vyAll * dt;
    c.high = opts.safe ? clamp01((c.y - opts.safe) / 25) : 0;
    c.safeT = Math.max(0, c.safeT - dt);
    // water: skimming is fine; hitting it steeply hurts or wrecks the craft
    if (wet !== (c.y < 0)) {
        const into = c.y < 0, down = -vyAll;
        ev.push(['splash', { x: c.x, z: c.z, into, hard: into && down > CRAFT.waterHurt }]);
        if (into && c.safeT <= 0) {
            if (down > CRAFT.waterCrash) ev.push(['crash', { x: c.x, y: 0, z: c.z, water: true }]);
            else if (down > CRAFT.waterHurt) { ev.push(['scrape', { x: c.x, y: 0, z: c.z, sev: (down - CRAFT.waterHurt) / (CRAFT.waterCrash - CRAFT.waterHurt), water: true }]); c.py += down * 0.5; }
        }
    }
    c.wet = c.y < 0;
    // terrain: the hull points against the heightfield
    const fx = fwdX(c.yaw), fz = fwdZ(c.yaw), sp = Math.sin(c.pitch);
    let pen = 0, hx = c.x, hz = c.z;
    for (const [f, r] of HULL) {
        const x = c.x + fx * f - fz * r, z = c.z + fz * f + fx * r;
        const y = c.y + sp * f + Math.sin(c.bank) * r * 0.5;
        const p = world.height(x, z) + CRAFT.clearance * (f === 0 && r === 0 ? 1 : 0.5) - y;
        if (p > pen) { pen = p; hx = x; hz = z; }
    }
    const pc = world.height(c.x, c.z) + CRAFT.clearance - c.y;
    if (pc > pen) { pen = pc; hx = c.x; hz = c.z; }
    if (pen > 0) {
        // the ground's normal under the contact
        const gx = (world.height(hx + 0.8, hz) - world.height(hx - 0.8, hz)) / 1.6;
        const gz = (world.height(hx, hz + 0.8) - world.height(hx, hz - 0.8)) / 1.6;
        const nl = Math.hypot(gx, 1, gz), nx = -gx / nl, ny = 1 / nl, nz = -gz / nl;
        const vx = fx * hs + c.px, vz = fz * hs + c.pz;
        const vn = -(vx * nx + vyAll * ny + vz * nz); // speed into the ground
        c.x += nx * pen; c.y += ny * pen; c.z += nz * pen;
        c.holdY = Math.max(c.holdY, c.y);
        if (vn > 0) {
            // bounce off and lose speed
            c.px += nx * vn * 1.3; c.py += ny * vn * 1.1; c.pz += nz * vn * 1.3;
            c.speed *= 1 - 0.5 * clamp01(vn / CRAFT.crashSpeed);
            if (c.pitch < 0.15 && ny > 0.4) c.pitch = 0.15;
        }
        c.scrapeCd -= dt;
        // head-on: nose into the rising ground at flying speed, not along it
        const nh = Math.hypot(nx, nz) || 1;
        const headOn = vn > CRAFT.bump && hs > 8 && -(fx * nx + fz * nz) / nh > 0.6;
        if (c.safeT <= 0 && (vn > CRAFT.crashSpeed || headOn)) ev.push(['crash', { x: hx, y: c.y, z: hz }]);
        else if (c.safeT <= 0 && vn > CRAFT.bump && c.scrapeCd <= 0) {
            c.scrapeCd = 0.6;
            ev.push(['scrape', { x: hx, y: c.y, z: hz, sev: clamp01((vn - CRAFT.bump) / (CRAFT.crashSpeed - CRAFT.bump)) }]);
        }
    } else c.scrapeCd = Math.max(0, c.scrapeCd - dt);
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

// a crash the hull survives: the craft is set back up, safe for a moment
export function recoverCraft(c, world) {
    // above the highest ground nearby, facing the lowest way out
    let hi = world.height(c.x, c.z), lo = Infinity, yaw = c.yaw;
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        for (const d of [12, 24, 36]) hi = Math.max(hi, world.height(c.x + Math.sin(a) * d, c.z - Math.cos(a) * d));
        const h = world.height(c.x + Math.sin(a) * 40, c.z - Math.cos(a) * 40);
        if (h < lo) { lo = h; yaw = a; }
    }
    c.yaw = wrapAngle(yaw);
    c.y = Math.max(hi + 10, 16);
    c.holdY = c.y;
    c.pitch = 0; c.speed = CRAFT.cruise * 0.5; c.px = c.py = c.pz = 0; c.yawRate = 0; c.vy = 0;
    c.framing = false; c.target = null; c.focus = 0; c.boostT = 0;
    c.safeT = 2.5;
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
export function updateFraming(c, inp, dt, subjects, searchPitch = -0.35) {
    const ev = [];
    c.shotCd = Math.max(0, c.shotCd - dt);
    // steadiness: low turn rate and low speed changes, smoothed
    const unsteady = Math.min(1, Math.abs(c.yawRate) / 0.9 + Math.abs(c.vy) / 9 * 0.5 + Math.abs(c.pitch) * 0.3 + Math.hypot(c.px, c.pz, c.py) / 10 + (c.boostT > 0 ? 1 : 0));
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
        const want = clamp(best ? bestV.pitch : searchPitch, CRAFT.gimbalMin, CRAFT.gimbalMax);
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
    // nose up or down toward the height wanted
    const climb = clamp((y - c.y) * 0.25, -1, 1);
    return { mx, my, climb, pitch: climb, d, dyaw };
}
