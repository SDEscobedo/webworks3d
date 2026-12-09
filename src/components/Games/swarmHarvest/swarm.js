// Swarm Harvest: the swarm simulation. Pure functions, no three.js and no
// DOM, so the game and scripts/verify-swarm-levels.mjs run exactly the same
// code. Given a level, its seed and the same inputs at the same steps, a run
// is fully deterministic (fixed timestep, seeded PRNG, fixed update order).
//
// World units are voxels (1 u). Asteroids are voxel bodies: rock voxels are
// permanent, ore voxels are mined away. Drones are boids (separation,
// cohesion, alignment) with a goal on top: scouts wander over the surface and
// mine what they find; workers fly to markers the carrier has collected from
// returning drones, and pick markers up from neighbours in flight.

export const SIM_DT = 1 / 30; // fixed simulation step (s)

// drone states
export const HANGAR = 0; // not launched yet
export const DOCKED = 1; // in the bay, unloading / waiting
export const SEEK = 2; // flying out: wandering (scout) or to a marker (worker)
export const MINE = 3; // on an ore voxel
export const RETURN = 4; // flying home
export const LOST = 5; // destroyed or stranded
export const LOITER = 6; // worker with nothing to do, waiting near the carrier

export const DRONE = {
    maxSpeed: 8.5, // u/s
    maxAcc: 26, // u/s^2
    cap: 10, // ore units a worker carries
    scoutCap: 4, // scouts carry survey gear instead of a full hold
    scoutSpeed: 10, // and fly faster
    mineRate: 0.6, // ore units per second
    mineRange: 1.1, // u from the mining anchor
    senseR: 4.5, // u, ore detection radius
    neighbourR: 2.6, // u, boids neighbourhood
    maxNeighbours: 10,
    collideR: 0.32, // u, closer than this is a collision
    stun: 0.5, // s lost after a collision
    bumpSpeed: 2.5, // u/s closing speed that counts as a collision
    hp: 2, // debris hits a drone survives - 1
    turnaround: 0.8, // s in the bay between trips
    maxMiners: 2, // drones per ore voxel
    giveUp: 14, // s of fruitless search before a scout heads home
};

export const FUEL = {
    base: 1.0, // carrier station-keeping, per second
    drone: 0.01, // per active drone per second
    thrust: 0.0004, // extra per drone per u/s^2 of steering
    launch: 0.3, // per drone launched from the hangar
};

export const DEFAULT_RULES = { spread: 0.5, cohesion: 0.5, alignment: 0.5, returnAt: 0.5, scouts: 0.5, focus: -1 };
export const WAVE = 25; // drones per launch wave

// ---------- small helpers ----------
export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function randomUnit(rnd) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), r * Math.sin(a), z];
}

// ---------- asteroid ----------
// Shape: an ellipsoid with a few bumps and dents; radiusAt() is the surface
// radius in a direction (asteroid-local, unit vector).
function makeShape(def, rnd) {
    const lobes = [];
    const n = def.lobes ?? 7;
    for (let i = 0; i < n; i++) {
        const [x, y, z] = randomUnit(rnd);
        lobes.push({ x, y, z, amp: (rnd() * 2 - 1) * (def.rough ?? 0.22), k: 2 + rnd() * 6 });
    }
    const [ax, ay, az] = def.axes || [1, 1, 1];
    return function radiusAt(ux, uy, uz) {
        // ellipsoid radius along u
        const e = 1 / Math.sqrt((ux * ux) / (ax * ax) + (uy * uy) / (ay * ay) + (uz * uz) / (az * az));
        let f = 1;
        for (const l of lobes) {
            const d = ux * l.x + uy * l.y + uz * l.z;
            if (d > 0) f += l.amp * Math.pow(d, l.k);
        }
        return def.radius * e * f;
    };
}

const NB6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const BUCKET = 4; // voxels per ore-bucket cell edge

function buildAsteroid(def, index, seed) {
    const rnd = mulberry32(seed);
    const radiusAt = makeShape(def, rnd);
    const ext = Math.ceil(def.radius * Math.max(...(def.axes || [1, 1, 1])) * 1.5) + 1;
    const N = ext * 2 + 1;
    const N3 = N * N * N;
    const type = new Uint8Array(N3); // 0 empty, 1 rock, 2 ore
    const idx = (x, y, z) => (x * N + y) * N + z;
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
        const lx = x - ext, ly = y - ext, lz = z - ext;
        const r = Math.hypot(lx, ly, lz);
        if (r < 1e-6) { type[idx(x, y, z)] = 1; continue; }
        if (r < radiusAt(lx / r, ly / r, lz / r)) type[idx(x, y, z)] = 1;
    }
    const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < N && y < N && z < N;
    const solid = (x, y, z) => inside(x, y, z) && type[idx(x, y, z)] !== 0;
    const isSurface = (x, y, z) => NB6.some(([dx, dy, dz]) => !solid(x + dx, y + dy, z + dz));
    const surface = [];
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
        if (type[idx(x, y, z)] && isSurface(x, y, z)) surface.push(idx(x, y, z));
    }
    const coords = (i) => [Math.floor(i / (N * N)), Math.floor(i / N) % N, i % N];

    // veins: random walks that start on the surface and wander along and into
    // the body, so every ore voxel is reachable through ore
    const oreAmt = new Float32Array(N3);
    const ore = def.ore;
    const veins = ore.veins;
    for (let v = 0; v < veins; v++) {
        let [x, y, z] = coords(surface[Math.floor(rnd() * surface.length)]);
        if (ore.cap) {
            // keep the vein on one side (hemisphere) of the body
            let guard = 0;
            while (guard++ < 50) {
                const lx = x - ext, ly = y - ext, lz = z - ext;
                const r = Math.hypot(lx, ly, lz) || 1;
                if ((lx * ore.cap[0] + ly * ore.cap[1] + lz * ore.cap[2]) / r > ore.capMin) break;
                [x, y, z] = coords(surface[Math.floor(rnd() * surface.length)]);
            }
        }
        const len = Math.round(ore.len[0] + rnd() * (ore.len[1] - ore.len[0]));
        for (let s = 0; s < len; s++) {
            if (solid(x, y, z)) {
                const i = idx(x, y, z);
                const lx = x - ext, ly = y - ext, lz = z - ext;
                const r = Math.hypot(lx, ly, lz) || 1;
                const depth = radiusAt(lx / r, ly / r, lz / r) - r;
                if (depth < (ore.depth ?? 2.2)) {
                    type[i] = 2;
                    oreAmt[i] = ore.amount * (0.75 + rnd() * 0.5);
                }
            }
            // step to a solid neighbour, preferring ones near the surface
            let best = null, bestScore = -1e9;
            for (const [dx, dy, dz] of NB6) {
                const nx = x + dx, ny = y + dy, nz = z + dz;
                if (!solid(nx, ny, nz)) continue;
                const lx = nx - ext, ly = ny - ext, lz = nz - ext;
                const r = Math.hypot(lx, ly, lz) || 1;
                const depth = radiusAt(lx / r, ly / r, lz / r) - r;
                const score = rnd() - Math.abs(depth - 0.8) * 0.35;
                if (score > bestScore) { bestScore = score; best = [nx, ny, nz]; }
            }
            if (!best) break;
            [x, y, z] = best;
        }
    }

    // exposed ore voxels (with an empty neighbour) are mineable; they are
    // kept in coarse buckets for fast proximity search
    const NB = Math.ceil(N / BUCKET);
    const buckets = Array.from({ length: NB * NB * NB }, () => []);
    const slot = new Int32Array(N3).fill(-1); // position in its bucket
    const exposed = new Uint8Array(N3);
    const bucketOf = (i) => {
        const [x, y, z] = coords(i);
        return (Math.floor(x / BUCKET) * NB + Math.floor(y / BUCKET)) * NB + Math.floor(z / BUCKET);
    };
    const expose = (i) => {
        if (exposed[i] || type[i] !== 2) return;
        exposed[i] = 1;
        const b = buckets[bucketOf(i)];
        slot[i] = b.length;
        b.push(i);
    };
    const oreList = [];
    let total = 0;
    for (let i = 0; i < N3; i++) {
        if (type[i] !== 2) continue;
        oreList.push(i);
        total += oreAmt[i];
        const [x, y, z] = coords(i);
        if (isSurface(x, y, z)) expose(i);
    }
    // rock voxels worth drawing: any with a non-rock neighbour
    const rockList = [];
    for (let i = 0; i < N3; i++) {
        if (type[i] !== 1) continue;
        const [x, y, z] = coords(i);
        if (NB6.some(([dx, dy, dz]) => !inside(x + dx, y + dy, z + dz) || type[idx(x + dx, y + dy, z + dz)] !== 1)) rockList.push(i);
    }

    const axis = def.spin ? normalize(def.spin.axis) : [0, 1, 0];
    return {
        index,
        def,
        N, ext, type, oreAmt, exposed, buckets, slot, NB,
        radiusAt, coords, idx,
        oreList, rockList,
        oreTotal: total,
        oreLeft: total,
        miners: new Uint8Array(N3),
        cx: def.pos[0], cy: def.pos[1], cz: def.pos[2],
        axis,
        omega: def.spin ? def.spin.rate : 0,
        angle: def.spin ? def.spin.phase || 0 : 0,
        // rotation matrix, row-major: world = M * local + c
        m: [1, 0, 0, 0, 1, 0, 0, 0, 1],
        bound: def.radius * Math.max(...(def.axes || [1, 1, 1])) * 1.45 + 2,
        removed: [], // ore voxels mined since the renderer last looked
        _bucketOf: bucketOf,
        _expose: expose,
    };
}

function normalize(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

function updateRotation(a) {
    const [x, y, z] = a.axis;
    const c = Math.cos(a.angle), s = Math.sin(a.angle), t = 1 - c;
    const m = a.m;
    m[0] = t * x * x + c; m[1] = t * x * y - s * z; m[2] = t * x * z + s * y;
    m[3] = t * x * y + s * z; m[4] = t * y * y + c; m[5] = t * y * z - s * x;
    m[6] = t * x * z - s * y; m[7] = t * y * z + s * x; m[8] = t * z * z + c;
}

// asteroid-local voxel centre -> world
export function voxelWorld(a, i, out) {
    const [x, y, z] = a.coords(i);
    return localToWorld(a, x - a.ext, y - a.ext, z - a.ext, out);
}
export function localToWorld(a, lx, ly, lz, out) {
    const m = a.m;
    out[0] = a.cx + m[0] * lx + m[1] * ly + m[2] * lz;
    out[1] = a.cy + m[3] * lx + m[4] * ly + m[5] * lz;
    out[2] = a.cz + m[6] * lx + m[7] * ly + m[8] * lz;
    return out;
}
function worldToLocal(a, wx, wy, wz, out) {
    const m = a.m;
    const dx = wx - a.cx, dy = wy - a.cy, dz = wz - a.cz;
    out[0] = m[0] * dx + m[3] * dy + m[6] * dz;
    out[1] = m[1] * dx + m[4] * dy + m[7] * dz;
    out[2] = m[2] * dx + m[5] * dy + m[8] * dz;
    return out;
}

function mineOut(a, i) {
    a.type[i] = 0;
    a.oreAmt[i] = 0;
    if (a.exposed[i]) {
        const b = a.buckets[a._bucketOf(i)];
        const k = a.slot[i];
        const last = b.pop();
        if (last !== i) { b[k] = last; a.slot[last] = k; }
        a.exposed[i] = 0;
        a.slot[i] = -1;
    }
    a.removed.push(i);
    const [x, y, z] = a.coords(i);
    for (const [dx, dy, dz] of NB6) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (nx < 0 || ny < 0 || nz < 0 || nx >= a.N || ny >= a.N || nz >= a.N) continue;
        a._expose(a.idx(nx, ny, nz));
    }
}

// nearest exposed, uncrowded ore voxel within r of a local point; -1 if none
function nearestOre(a, lx, ly, lz, r, maxMiners) {
    const gx = lx + a.ext, gy = ly + a.ext, gz = lz + a.ext;
    const b0x = Math.floor((gx - r) / BUCKET), b1x = Math.floor((gx + r) / BUCKET);
    const b0y = Math.floor((gy - r) / BUCKET), b1y = Math.floor((gy + r) / BUCKET);
    const b0z = Math.floor((gz - r) / BUCKET), b1z = Math.floor((gz + r) / BUCKET);
    let best = -1, bestD = r * r, count = 0;
    const NB = a.NB, N = a.N;
    for (let bx = Math.max(0, b0x); bx <= Math.min(NB - 1, b1x); bx++)
        for (let by = Math.max(0, b0y); by <= Math.min(NB - 1, b1y); by++)
            for (let bz = Math.max(0, b0z); bz <= Math.min(NB - 1, b1z); bz++) {
                const list = a.buckets[(bx * NB + by) * NB + bz];
                for (let k = 0; k < list.length; k++) {
                    const i = list[k];
                    const x = Math.floor(i / (N * N)), y = Math.floor(i / N) % N, z = i % N;
                    const d = (x - gx) ** 2 + (y - gy) ** 2 + (z - gz) ** 2;
                    if (d < r * r) count++;
                    if (d < bestD && a.miners[i] < maxMiners) { bestD = d; best = i; }
                }
            }
    nearestOre.count = count;
    return best;
}
nearestOre.count = 0;

// ---------- debris ----------
function buildDebris(def, rnd, asteroids) {
    const out = [];
    if (!def) return out;
    for (let i = 0; i < def.count; i++) {
        const a = asteroids[def.around ?? 0];
        const [nx, ny, nz] = randomUnit(rnd);
        // orbit plane basis
        let ux = -ny, uy = nx, uz = 0;
        let l = Math.hypot(ux, uy, uz);
        if (l < 1e-3) { ux = 1; uy = 0; uz = 0; l = 1; }
        ux /= l; uy /= l; uz /= l;
        const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
        const R = def.radius[0] + rnd() * (def.radius[1] - def.radius[0]);
        out.push({
            cx: a.cx, cy: a.cy, cz: a.cz,
            ux, uy, uz, vx, vy, vz, R,
            w: (def.speed[0] + rnd() * (def.speed[1] - def.speed[0])) / R * (rnd() < 0.5 ? -1 : 1),
            ph: rnd() * Math.PI * 2,
            size: def.size[0] + rnd() * (def.size[1] - def.size[0]),
            x: 0, y: 0, z: 0,
        });
    }
    return out;
}
function placeDebris(debris, t) {
    for (const d of debris) {
        const c = Math.cos(d.w * t + d.ph) * d.R, s = Math.sin(d.w * t + d.ph) * d.R;
        d.x = d.cx + d.ux * c + d.vx * s;
        d.y = d.cy + d.uy * c + d.vy * s;
        d.z = d.cz + d.uz * c + d.vz * s;
    }
}

// ---------- simulation ----------
const HASH = 4096;

export function createSim(level, opts = {}) {
    const seed = opts.seed ?? level.seed;
    const rnd = mulberry32(seed ^ 0x9e3779b9);
    const asteroids = level.asteroids.map((def, k) => buildAsteroid(def, k, (seed + k * 7919) >>> 0));
    asteroids.forEach(updateRotation);
    const debris = buildDebris(level.debris, rnd, asteroids);
    placeDebris(debris, 0);
    const n = level.drones;
    const carrier = { x: level.carrier[0], y: level.carrier[1], z: level.carrier[2] };
    // the bay opens toward the first asteroid
    const a0 = asteroids[0];
    const bd = normalize([a0.cx - carrier.x, a0.cy - carrier.y, a0.cz - carrier.z]);
    carrier.dir = bd;
    carrier.bay = [carrier.x + bd[0] * 2.4, carrier.y + bd[1] * 2.4, carrier.z + bd[2] * 2.4];

    const sim = {
        level, seed, asteroids, debris, carrier,
        n,
        t: 0, step: 0,
        fuel: level.fuel, fuelMax: level.fuel,
        delivered: 0,
        oreTotal: asteroids.reduce((s, a) => s + a.oreTotal, 0),
        launched: 0,
        lost: 0,
        collisions: 0,
        debrisHits: 0,
        recall: false,
        over: false,
        reason: '',
        rules: { ...DEFAULT_RULES, ...(opts.rules || {}) },
        rnd,
        // drones (struct of arrays)
        px: new Float64Array(n), py: new Float64Array(n), pz: new Float64Array(n),
        vx: new Float64Array(n), vy: new Float64Array(n), vz: new Float64Array(n),
        ax: new Float64Array(n), ay: new Float64Array(n), az: new Float64Array(n),
        state: new Uint8Array(n),
        scout: new Uint8Array(n),
        cargo: new Float32Array(n),
        hp: new Uint8Array(n),
        stun: new Float32Array(n),
        timer: new Float32Array(n),
        idle: new Float32Array(n), // time since last ore
        trips: new Uint16Array(n),
        tAst: new Int16Array(n).fill(-1), // target ore voxel (asteroid, voxel)
        tVox: new Int32Array(n).fill(-1),
        // goal point in asteroid-local coords (wander point or marker)
        gAst: new Int16Array(n).fill(-1),
        gx: new Float64Array(n), gy: new Float64Array(n), gz: new Float64Array(n),
        mark: new Int32Array(n).fill(-1), // marker this drone is following
        // marker to post at the carrier on docking (asteroid, local pos)
        pAst: new Int16Array(n).fill(-1),
        plx: new Float64Array(n), ply: new Float64Array(n), plz: new Float64Array(n),
        markers: [], // { id, ast, x, y, z, strength, alive }
        markerSeq: 0,
        events: [], // for sound and effects: { type, i, x, y, z }
        hashHead: new Int32Array(HASH),
        hashNext: new Int32Array(n),
        docked: 0, out: 0, inHangar: n,
    };
    for (let i = 0; i < n; i++) {
        sim.px[i] = carrier.bay[0]; sim.py[i] = carrier.bay[1]; sim.pz[i] = carrier.bay[2];
        sim.hp[i] = DRONE.hp;
    }
    // the carrier's survey: one marker on the ore nearest the bay
    if (level.survey !== false) {
        let best = null, bestD = Infinity;
        const w = [0, 0, 0];
        for (const a of asteroids) for (const list of a.buckets) for (const i of list) {
            voxelWorld(a, i, w);
            const d = (w[0] - carrier.x) ** 2 + (w[1] - carrier.y) ** 2 + (w[2] - carrier.z) ** 2;
            if (d < bestD) { bestD = d; best = { a, i }; }
        }
        if (best) {
            const [x, y, z] = best.a.coords(best.i);
            addMarker(sim, best.a.index, x - best.a.ext, y - best.a.ext, z - best.a.ext, 1);
        }
    }
    return sim;
}

function addMarker(sim, ast, x, y, z, strength) {
    for (const m of sim.markers) {
        if (m.alive && m.ast === ast && (m.x - x) ** 2 + (m.y - y) ** 2 + (m.z - z) ** 2 < 9) {
            m.strength = Math.min(3, m.strength + strength);
            return m;
        }
    }
    const m = { id: sim.markerSeq++, ast, x, y, z, strength, alive: true };
    sim.markers.push(m);
    return m;
}

function pickMarker(sim) {
    const focus = sim.rules.focus;
    let total = 0;
    for (const m of sim.markers) if (m.alive && (focus < 0 || m.ast === focus)) total += m.strength;
    if (total <= 0) return null;
    let r = sim.rnd() * total;
    for (const m of sim.markers) {
        if (!m.alive || (focus >= 0 && m.ast !== focus)) continue;
        r -= m.strength;
        if (r <= 0) return m;
    }
    return null;
}

// role for this trip: a fixed per-drone hash, so the scout share applies to
// a stable subset and changes with the slider without any randomness
function isScout(sim, i) {
    const h = ((i * 0x9e3779b1 + sim.trips[i] * 0x85ebca6b) >>> 0) / 4294967296;
    return h < sim.rules.scouts;
}

function pickWander(sim, i) {
    const focus = sim.rules.focus;
    const k = focus >= 0 && focus < sim.asteroids.length ? focus : Math.floor(sim.rnd() * sim.asteroids.length);
    const a = sim.asteroids[k];
    const [ux, uy, uz] = randomUnit(sim.rnd);
    const r = a.radiusAt(ux, uy, uz) + 1.6;
    sim.gAst[i] = k;
    sim.gx[i] = ux * r; sim.gy[i] = uy * r; sim.gz[i] = uz * r;
}

function setGoalFromMarker(sim, i, m) {
    sim.mark[i] = m.id;
    sim.gAst[i] = m.ast;
    const a = sim.asteroids[m.ast];
    const r = Math.hypot(m.x, m.y, m.z) || 1;
    const s = a.radiusAt(m.x / r, m.y / r, m.z / r) + 1.4;
    sim.gx[i] = (m.x / r) * s; sim.gy[i] = (m.y / r) * s; sim.gz[i] = (m.z / r) * s;
}

function depart(sim, i) {
    sim.trips[i]++;
    sim.scout[i] = isScout(sim, i) ? 1 : 0;
    sim.idle[i] = 0;
    sim.mark[i] = -1;
    sim.tAst[i] = -1; sim.tVox[i] = -1;
    if (sim.scout[i]) {
        sim.state[i] = SEEK;
        pickWander(sim, i);
    } else {
        const m = pickMarker(sim);
        if (m) { sim.state[i] = SEEK; setGoalFromMarker(sim, i, m); } else { sim.state[i] = LOITER; sim.gAst[i] = -1; }
    }
    // leave the bay along its axis
    const d = sim.carrier.dir;
    sim.vx[i] = d[0] * 4; sim.vy[i] = d[1] * 4; sim.vz[i] = d[2] * 4;
}

// ---------- inputs ----------
export function launchWave(sim, count = WAVE) {
    if (sim.over || sim.recall) return 0;
    let k = 0;
    for (let i = 0; i < sim.n && k < count; i++) {
        if (sim.state[i] !== HANGAR) continue;
        if (sim.fuel < FUEL.launch) break;
        sim.fuel -= FUEL.launch;
        const c = sim.carrier;
        // spread the release a little around the bay, deterministically
        const a = (sim.launched * 2.399963) % (Math.PI * 2);
        sim.px[i] = c.bay[0] + Math.cos(a) * 0.5;
        sim.py[i] = c.bay[1] + Math.sin(a) * 0.5;
        sim.pz[i] = c.bay[2] + ((k % 5) - 2) * 0.2;
        sim.launched++;
        depart(sim, i);
        k++;
    }
    if (k) sim.events.push({ type: 'launch', n: k });
    return k;
}

export function setRecall(sim, on) {
    sim.recall = !!on;
    if (!on) return;
    for (let i = 0; i < sim.n; i++) {
        const st = sim.state[i];
        if (st === SEEK || st === MINE || st === LOITER) goHome(sim, i);
    }
}

export function setRules(sim, rules) {
    Object.assign(sim.rules, rules);
}

function goHome(sim, i) {
    releaseTarget(sim, i);
    sim.state[i] = RETURN;
}

function releaseTarget(sim, i) {
    if (sim.tVox[i] >= 0) {
        const a = sim.asteroids[sim.tAst[i]];
        if (a.miners[sim.tVox[i]] > 0) a.miners[sim.tVox[i]]--;
    }
    sim.tAst[i] = -1;
    sim.tVox[i] = -1;
}

function killMarker(sim, id) {
    for (const m of sim.markers) if (m.id === id) m.alive = false;
}

// ---------- step ----------
const tmpL = [0, 0, 0];
const tmpW = [0, 0, 0];

export function stepSim(sim) {
    if (sim.over) return;
    const dt = SIM_DT;
    const R = sim.rules;
    const n = sim.n;
    const { px, py, pz, vx, vy, vz, ax, ay, az, state } = sim;
    sim.t += dt;
    sim.step++;

    for (const a of sim.asteroids) {
        if (a.omega) { a.angle += a.omega * dt; updateRotation(a); }
    }
    if (sim.debris.length) placeDebris(sim.debris, sim.t);

    // markers evaporate
    for (const m of sim.markers) {
        if (!m.alive) continue;
        m.strength *= 1 - dt / 45;
        if (m.strength < 0.05) m.alive = false;
    }
    if (sim.step % 300 === 0) sim.markers = sim.markers.filter((m) => m.alive);

    // spatial hash of flying drones
    const cell = DRONE.neighbourR;
    const head = sim.hashHead, next = sim.hashNext;
    head.fill(-1);
    const hashOf = (x, y, z) => (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0) & (HASH - 1);
    for (let i = 0; i < n; i++) {
        const st = state[i];
        if (st === HANGAR || st === DOCKED || st === LOST) continue;
        const h = hashOf(Math.floor(px[i] / cell), Math.floor(py[i] / cell), Math.floor(pz[i] / cell));
        next[i] = head[h];
        head[h] = i;
    }

    const wSep = R.spread * 9;
    const wCoh = R.cohesion * 2.2;
    const wAli = R.alignment * 2.4;
    const nr2 = DRONE.neighbourR * DRONE.neighbourR;
    const cr2 = DRONE.collideR * DRONE.collideR;
    let active = 0;
    let thrust = 0;
    const c = sim.carrier;

    // pass 1: decide and steer
    for (let i = 0; i < n; i++) {
        const st = state[i];
        ax[i] = ay[i] = az[i] = 0;
        if (st === HANGAR || st === LOST) continue;
        if (st === DOCKED) {
            sim.timer[i] -= dt;
            if (sim.timer[i] <= 0 && !sim.recall) depart(sim, i);
            continue;
        }
        active++;
        const x = px[i], y = py[i], z = pz[i];

        // ---- neighbours ----
        let sx = 0, sy = 0, sz = 0, cx = 0, cy = 0, cz = 0, avx = 0, avy = 0, avz = 0, cnt = 0;
        let share = -1;
        const gx0 = Math.floor(x / cell), gy0 = Math.floor(y / cell), gz0 = Math.floor(z / cell);
        for (let dx = -1; dx <= 1 && cnt < DRONE.maxNeighbours; dx++)
            for (let dy = -1; dy <= 1 && cnt < DRONE.maxNeighbours; dy++)
                for (let dz = -1; dz <= 1 && cnt < DRONE.maxNeighbours; dz++) {
                    let j = head[hashOf(gx0 + dx, gy0 + dy, gz0 + dz)];
                    while (j >= 0 && cnt < DRONE.maxNeighbours) {
                        if (j !== i) {
                            const ex = x - px[j], ey = y - py[j], ez = z - pz[j];
                            const d2 = ex * ex + ey * ey + ez * ez;
                            if (d2 < nr2 && d2 > 1e-9) {
                                cnt++;
                                const inv = 1 / d2;
                                sx += ex * inv; sy += ey * inv; sz += ez * inv;
                                cx += px[j]; cy += py[j]; cz += pz[j];
                                avx += vx[j]; avy += vy[j]; avz += vz[j];
                                if (share < 0 && sim.mark[j] >= 0) share = j;
                                if (share < 0 && sim.pAst[j] >= 0 && state[j] === RETURN) share = j;
                                if (d2 < cr2 && j > i && sim.stun[i] <= 0 && sim.stun[j] <= 0
                                    && (vx[i] - vx[j]) * ex + (vy[i] - vy[j]) * ey + (vz[i] - vz[j]) * ez < -DRONE.bumpSpeed * Math.sqrt(d2)) {
                                    // collision (closing fast): both lose time
                                    sim.stun[i] = sim.stun[j] = DRONE.stun;
                                    sim.collisions++;
                                    if (sim.collisions % 8 === 1) sim.events.push({ type: 'bump', x, y, z });
                                }
                            }
                        }
                        j = next[j];
                    }
                }

        // ---- neighbour sharing: idle or lost workers pick up a lead ----
        if (share >= 0 && !sim.scout[i] && (st === LOITER || (st === SEEK && sim.mark[i] < 0 && sim.tVox[i] < 0))) {
            if (sim.mark[share] >= 0) {
                const m = sim.markers.find((q) => q.id === sim.mark[share] && q.alive);
                if (m && (R.focus < 0 || m.ast === R.focus)) { setGoalFromMarker(sim, i, m); state[i] = SEEK; }
            } else {
                const m = addMarker(sim, sim.pAst[share], sim.plx[share], sim.ply[share], sim.plz[share], 0.3);
                if (R.focus < 0 || m.ast === R.focus) { setGoalFromMarker(sim, i, m); state[i] = SEEK; }
            }
        }

        // ---- goal ----
        let tx = x, ty = y, tz = z, arrive = 2.5, seekW = 1;
        const st2 = state[i];
        if (st2 === RETURN) {
            tx = c.bay[0]; ty = c.bay[1]; tz = c.bay[2];
            arrive = 3;
        } else if (st2 === LOITER) {
            // hold station off the carrier, waiting for a lead
            const k = (i * 2.399963) % (Math.PI * 2);
            tx = c.bay[0] + c.dir[0] * 5 + Math.cos(k) * 3;
            ty = c.bay[1] + c.dir[1] * 5 + Math.sin(k) * 3;
            tz = c.bay[2] + c.dir[2] * 5 + Math.sin(k * 1.7) * 2;
            seekW = 0.5;
            sim.idle[i] += dt;
            if (sim.step % 15 === i % 15) {
                const m = pickMarker(sim);
                if (m) { setGoalFromMarker(sim, i, m); state[i] = SEEK; }
            }
        } else if (sim.tVox[i] >= 0) {
            // to (or on) an ore voxel: hover just outside it
            const a = sim.asteroids[sim.tAst[i]];
            const [vxl, vyl, vzl] = a.coords(sim.tVox[i]);
            const lx = vxl - a.ext, ly = vyl - a.ext, lz = vzl - a.ext;
            const r = Math.hypot(lx, ly, lz) || 1;
            const s = Math.max(r + 0.9, a.radiusAt(lx / r, ly / r, lz / r) + 0.7);
            localToWorld(a, (lx / r) * s, (ly / r) * s, (lz / r) * s, tmpW);
            tx = tmpW[0]; ty = tmpW[1]; tz = tmpW[2];
            arrive = 1.8;
            seekW = st2 === MINE ? 1.6 : 1.2;
        } else if (sim.gAst[i] >= 0) {
            const a = sim.asteroids[sim.gAst[i]];
            localToWorld(a, sim.gx[i], sim.gy[i], sim.gz[i], tmpW);
            tx = tmpW[0]; ty = tmpW[1]; tz = tmpW[2];
            arrive = 1.5;
        }

        // ---- steering ----
        let dx = tx - x, dy = ty - y, dz = tz - z;
        const dist = Math.hypot(dx, dy, dz);
        let fx = 0, fy = 0, fz = 0;
        if (sim.stun[i] > 0) {
            sim.stun[i] -= dt;
            fx = -vx[i] * 3; fy = -vy[i] * 3; fz = -vz[i] * 3;
        } else {
            if (dist > 1e-6) {
                const sp = (sim.scout[i] ? DRONE.scoutSpeed : DRONE.maxSpeed) * Math.min(1, dist / arrive);
                fx = ((dx / dist) * sp - vx[i]) * 4 * seekW;
                fy = ((dy / dist) * sp - vy[i]) * 4 * seekW;
                fz = ((dz / dist) * sp - vz[i]) * 4 * seekW;
            }
            if (cnt > 0) {
                fx += sx * wSep; fy += sy * wSep; fz += sz * wSep;
                const ic = 1 / cnt;
                fx += (cx * ic - x) * wCoh; fy += (cy * ic - y) * wCoh; fz += (cz * ic - z) * wCoh;
                fx += (avx * ic - vx[i]) * wAli; fy += (avy * ic - vy[i]) * wAli; fz += (avz * ic - vz[i]) * wAli;
            }
        }
        // debris avoidance
        if (sim.debris.length) {
            for (const d of sim.debris) {
                const ex = x - d.x, ey = y - d.y, ez = z - d.z;
                const d2 = ex * ex + ey * ey + ez * ez;
                const rr = d.size + 2.2;
                if (d2 < rr * rr) {
                    const dd = Math.sqrt(d2) || 1e-3;
                    if (dd < d.size + 0.35 && sim.stun[i] <= 0) {
                        sim.hp[i]--;
                        sim.debrisHits++;
                        sim.stun[i] = 1.0;
                        vx[i] = (ex / dd) * 6; vy[i] = (ey / dd) * 6; vz[i] = (ez / dd) * 6;
                        if (sim.hp[i] <= 0) {
                            sim.events.push({ type: 'lost', x, y, z });
                            destroy(sim, i);
                            break;
                        }
                        sim.events.push({ type: 'hit', x, y, z });
                    }
                    const k = 26 * (1 - dd / rr);
                    fx += (ex / dd) * k; fy += (ey / dd) * k; fz += (ez / dd) * k;
                }
            }
            if (state[i] === LOST) { active--; continue; }
        }
        const fl = Math.hypot(fx, fy, fz);
        if (fl > DRONE.maxAcc) { const k = DRONE.maxAcc / fl; fx *= k; fy *= k; fz *= k; }
        ax[i] = fx; ay[i] = fy; az[i] = fz;
        thrust += Math.min(fl, DRONE.maxAcc);

        // ---- state logic ----
        const stNow = state[i];
        if (stNow === RETURN) {
            if (dist < 1.3) dock(sim, i);
            continue;
        }
        if (stNow === LOITER) continue;
        if (sim.tVox[i] >= 0) {
            const a = sim.asteroids[sim.tAst[i]];
            const v = sim.tVox[i];
            if (a.type[v] !== 2) {
                // somebody else finished it
                releaseTarget(sim, i);
                state[i] = SEEK;
                retarget(sim, i);
            } else if (dist < DRONE.mineRange) {
                state[i] = MINE;
                const cap = sim.scout[i] ? DRONE.scoutCap : DRONE.cap;
                const capFull = R.returnAt * cap;
                const take = Math.min(DRONE.mineRate * dt, a.oreAmt[v], cap - sim.cargo[i]);
                sim.cargo[i] += take;
                a.oreAmt[v] -= take;
                a.oreLeft -= take;
                sim.idle[i] = 0;
                if (a.oreAmt[v] <= 1e-6) {
                    a.miners[v] = 0;
                    mineOut(a, v);
                    voxelWorld(a, v, tmpW);
                    sim.events.push({ type: 'mined', x: tmpW[0], y: tmpW[1], z: tmpW[2] });
                    sim.tAst[i] = -1; sim.tVox[i] = -1;
                    if (sim.cargo[i] >= capFull - 1e-6) leaveSite(sim, i, a);
                    else { state[i] = SEEK; retarget(sim, i); }
                } else if (sim.cargo[i] >= capFull - 1e-6) {
                    releaseTarget(sim, i);
                    leaveSite(sim, i, a);
                }
            } else if (stNow === MINE) {
                state[i] = SEEK; // pushed off the anchor
            }
            continue;
        }
        // SEEK without an ore target: sense, and walk the goal
        sim.idle[i] += dt;
        if ((sim.step + i) % 4 === 0) {
            if (retarget(sim, i)) continue;
        }
        if (sim.gAst[i] >= 0 && dist < 1.6) {
            if (sim.mark[i] >= 0) {
                // reached a marker and found nothing to mine: erase it
                killMarker(sim, sim.mark[i]);
                sim.mark[i] = -1;
            }
            if (sim.idle[i] > DRONE.giveUp || (!sim.scout[i] && sim.cargo[i] > 0)) {
                goHome(sim, i);
            } else if (sim.scout[i] || sim.cargo[i] === 0) {
                // workers whose lead ran dry start searching around it
                if (sim.scout[i]) pickWander(sim, i);
                else {
                    const m = pickMarker(sim);
                    if (m && sim.idle[i] < DRONE.giveUp * 0.5) setGoalFromMarker(sim, i, m);
                    else goHome(sim, i);
                }
            }
        } else if (sim.idle[i] > DRONE.giveUp * 1.6) {
            goHome(sim, i);
        }
    }

    // pass 2: integrate, keep out of rock
    for (let i = 0; i < n; i++) {
        const st = state[i];
        if (st === HANGAR || st === DOCKED || st === LOST) continue;
        vx[i] += ax[i] * dt; vy[i] += ay[i] * dt; vz[i] += az[i] * dt;
        const sp = Math.hypot(vx[i], vy[i], vz[i]);
        const vmax = sim.scout[i] ? DRONE.scoutSpeed : DRONE.maxSpeed;
        if (sp > vmax) { const k = vmax / sp; vx[i] *= k; vy[i] *= k; vz[i] *= k; }
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        for (const a of sim.asteroids) {
            const dx = px[i] - a.cx, dy = py[i] - a.cy, dz = pz[i] - a.cz;
            if (Math.abs(dx) > a.bound || Math.abs(dy) > a.bound || Math.abs(dz) > a.bound) continue;
            worldToLocal(a, px[i], py[i], pz[i], tmpL);
            const r = Math.hypot(tmpL[0], tmpL[1], tmpL[2]) || 1e-6;
            const s = a.radiusAt(tmpL[0] / r, tmpL[1] / r, tmpL[2] / r) + 0.45;
            if (r < s) {
                localToWorld(a, (tmpL[0] / r) * s, (tmpL[1] / r) * s, (tmpL[2] / r) * s, tmpW);
                const nx = (tmpW[0] - a.cx) / s, ny = (tmpW[1] - a.cy) / s, nz = (tmpW[2] - a.cz) / s;
                px[i] = tmpW[0]; py[i] = tmpW[1]; pz[i] = tmpW[2];
                const vn = vx[i] * nx + vy[i] * ny + vz[i] * nz;
                if (vn < 0) { vx[i] -= vn * nx; vy[i] -= vn * ny; vz[i] -= vn * nz; }
            }
        }
    }

    // fuel: the clock
    // optional tuning aid: set sim.stats = new Float64Array(8) for time per state (index 7: stunned)
    if (sim.stats) for (let i = 0; i < n; i++) { const st = state[i]; if (st !== HANGAR && st !== LOST) sim.stats[sim.stun[i] > 0 ? 7 : st] += dt; }
    sim.fuel -= dt * (FUEL.base + active * FUEL.drone + thrust * FUEL.thrust);
    sim.active = active;
    if (sim.fuel <= 0) {
        sim.fuel = 0;
        finish(sim, 'fuel');
        return;
    }
    // everything mined: call the swarm home, and finish once it is docked
    if (sim.asteroids.every((a) => a.oreLeft < 0.5)) {
        if (!sim.recall) { setRecall(sim, true); sim.events.push({ type: 'cleared' }); }
        if (active === 0) finish(sim, 'cleared');
    }
}

// look for ore near the drone; true if it found a target
function retarget(sim, i) {
    const R = sim.rules;
    for (const a of sim.asteroids) {
        if (R.focus >= 0 && a.index !== R.focus && sim.scout[i]) continue;
        const dx = sim.px[i] - a.cx, dy = sim.py[i] - a.cy, dz = sim.pz[i] - a.cz;
        if (Math.abs(dx) > a.bound + DRONE.senseR || Math.abs(dy) > a.bound + DRONE.senseR || Math.abs(dz) > a.bound + DRONE.senseR) continue;
        worldToLocal(a, sim.px[i], sim.py[i], sim.pz[i], tmpL);
        const v = nearestOre(a, tmpL[0], tmpL[1], tmpL[2], DRONE.senseR, DRONE.maxMiners);
        if (v >= 0) {
            sim.tAst[i] = a.index;
            sim.tVox[i] = v;
            a.miners[v]++;
            sim.state[i] = SEEK;
            return true;
        }
    }
    return false;
}

function leaveSite(sim, i, a) {
    // remember the site if ore is left around it; posted on docking
    worldToLocal(a, sim.px[i], sim.py[i], sim.pz[i], tmpL);
    nearestOre(a, tmpL[0], tmpL[1], tmpL[2], DRONE.senseR + 1, 255);
    if (nearestOre.count >= 2) {
        sim.pAst[i] = a.index;
        sim.plx[i] = tmpL[0]; sim.ply[i] = tmpL[1]; sim.plz[i] = tmpL[2];
    } else {
        sim.pAst[i] = -1;
        if (sim.mark[i] >= 0) killMarker(sim, sim.mark[i]);
    }
    sim.mark[i] = -1;
    sim.state[i] = RETURN;
}

function dock(sim, i) {
    releaseTarget(sim, i);
    if (sim.cargo[i] > 0) {
        sim.delivered += sim.cargo[i];
        sim.events.push({ type: 'deliver', amount: sim.cargo[i] });
    }
    sim.cargo[i] = 0;
    if (sim.pAst[i] >= 0) {
        addMarker(sim, sim.pAst[i], sim.plx[i], sim.ply[i], sim.plz[i], 1);
        sim.pAst[i] = -1;
    }
    sim.mark[i] = -1;
    sim.gAst[i] = -1;
    sim.state[i] = DOCKED;
    sim.timer[i] = DRONE.turnaround;
    sim.vx[i] = sim.vy[i] = sim.vz[i] = 0;
    sim.px[i] = sim.carrier.bay[0]; sim.py[i] = sim.carrier.bay[1]; sim.pz[i] = sim.carrier.bay[2];
    sim.hp[i] = DRONE.hp; // repaired in the bay
}

function destroy(sim, i) {
    releaseTarget(sim, i);
    sim.state[i] = LOST;
    sim.cargo[i] = 0;
    sim.pAst[i] = -1;
    sim.mark[i] = -1;
    sim.lost++;
}

function finish(sim, reason) {
    sim.over = true;
    sim.reason = reason;
    // drones still out are stranded with their cargo
    for (let i = 0; i < sim.n; i++) {
        const st = sim.state[i];
        if (st === SEEK || st === MINE || st === RETURN || st === LOITER) { destroy(sim, i); sim.lost--; sim.stranded = (sim.stranded || 0) + 1; }
    }
    sim.events.push({ type: 'over', reason });
}

// end the run early (everything docked)
export function departNow(sim) {
    if (sim.over) return;
    finish(sim, 'departed');
}

export function counts(sim) {
    let docked = 0, out = 0, hangar = 0, lost = 0;
    for (let i = 0; i < sim.n; i++) {
        const st = sim.state[i];
        if (st === HANGAR) hangar++;
        else if (st === DOCKED) docked++;
        else if (st === LOST) lost++;
        else out++;
    }
    return { docked, out, hangar, lost };
}

export function starsFor(level, ore) {
    const [a, b, c] = level.stars;
    return ore >= c ? 3 : ore >= b ? 2 : ore >= a ? 1 : 0;
}

// A simple scripted player for tests and tuning: launches a wave every
// `every` seconds until the hangar is empty, recalls at `recallAt` of the
// fuel, then departs once everything is docked.
export function autoPlay(level, rules, plan = {}) {
    const sim = createSim(level, { rules });
    const every = plan.every ?? 2;
    const waves = plan.waves ?? Infinity;
    const recallAt = plan.recallAt ?? 0.1;
    let sent = 0;
    let nextWave = 0;
    const maxSteps = Math.ceil(3600 / SIM_DT);
    while (!sim.over && sim.step < maxSteps) {
        if (!sim.recall && sim.t >= nextWave && sent < waves) {
            if (launchWave(sim, plan.wave ?? WAVE) > 0) sent++;
            nextWave = sim.t + every;
        }
        if (!sim.recall && sim.fuel < sim.fuelMax * recallAt) setRecall(sim, true);
        if (sim.recall && counts(sim).out === 0) departNow(sim);
        stepSim(sim);
        sim.events.length = 0;
    }
    return sim;
}
