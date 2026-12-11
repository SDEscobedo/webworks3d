import { defaultProgram, isEngine, partsById, payload } from './parts.mjs';

export const RADIUS = 6378137;
export const MU = 3.986e14;
export const ROTATION = 7.292115e-5;
export const G0 = 9.80665;
export const DT = 0.05;
export const COUNTDOWN = 5;
const IGNITION_LEAD = 1;
export const RAD = Math.PI / 180;
const SEA_PRESSURE = 101325;
const gasConstant = 287.05287;
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const mix = (a, b, t) => a + (b - a) * t;
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const thrustAt = (engine, pressure) => mix(engine.thrust, engine.slThrust, pressure);
const ispAt = (engine, pressure) => mix(engine.vacIsp, engine.slIsp, pressure);
const flowAt = (engine, pressure) => thrustAt(engine, pressure) / (G0 * ispAt(engine, pressure));

// US Standard Atmosphere 1976 lower layers, in geopotential meters.
const layers = [
    [0, 288.15, SEA_PRESSURE, -0.0065], [11000, 216.65, 22632.06, 0],
    [20000, 216.65, 5474.889, 0.001], [32000, 228.65, 868.0187, 0.0028],
    [47000, 270.65, 110.9063, 0], [51000, 270.65, 66.93887, -0.0028],
    [71000, 214.65, 3.95642, -0.002],
];
const upperEdge = 86000;
const geopotentialRadius = 6356766;

export function atmosphere(altitude) {
    const z = clamp(altitude, 0, upperEdge);
    const h = geopotentialRadius * z / (geopotentialRadius + z);
    let index = layers.length - 1;
    while (h < layers[index][0]) index--;
    const [base, temperature, pressure, lapse] = layers[index];
    const t = temperature + lapse * (h - base);
    const tail = Math.exp(-Math.max(0, altitude - upperEdge) / 5600);
    const p = tail * pressure * (lapse ? (t / temperature) ** (-G0 / (gasConstant * lapse))
        : Math.exp(-G0 * (h - base) / (gasConstant * temperature)));
    return { pressure: p, density: p / (gasConstant * t), sound: Math.sqrt(1.4 * gasConstant * t) };
}

export function orbitFromState(x, y, vx, vy) {
    const radius = Math.hypot(x, y);
    const velocity = Math.hypot(vx, vy);
    const h = x * vy - y * vx;
    const ex = vy * h / MU - x / radius;
    const ey = -vx * h / MU - y / radius;
    const eccentricity = Math.hypot(ex, ey);
    const energy = velocity ** 2 / 2 - MU / radius;
    const p = h ** 2 / MU;
    return { eccentricity, velocity, ex, ey, p, energy,
        periapsis: p / (1 + eccentricity) - RADIUS,
        apoapsis: energy < 0 ? -MU / (2 * energy) * (1 + eccentricity) - RADIUS : Infinity };
}

export const rocketEquation = (isp, full, empty) => isp * G0 * Math.log(full / empty);
const partFuel = part => part.fuel || 0;

export function layoutParts(parts) {
    const result = [];
    let height = 0;
    for (const part of parts) {
        // Fins collar the adjacent stack and the fairing encloses its payload.
        const previous = result[result.length - 1];
        const overlaysPayload = part.kind === 'fairing' && previous?.part.kind === 'payload';
        const y = overlaysPayload ? previous.y : height;
        result.push({ part, y });
        height = part.kind === 'fins' ? height : Math.max(height, y + part.height);
    }
    return { entries: result, height };
}

export function compile(ids, payloadMass) {
    const parts = ids.map(id => id === 'payload' ? payload(payloadMass) : partsById[id]).filter(Boolean);
    const warnings = [];
    const stages = [];
    let group = [];
    function finishStage() {
        const engines = group.filter(isEngine);
        const fuels = {};
        for (const part of group) {
            if (part.fuel) fuels[part.prop] = (fuels[part.prop] || 0) + part.fuel;
        }
        stages.push({ parts: group, engines, fuels });
        group = [];
    }
    for (const part of parts) {
        group.push(part);
        if (part.kind === 'ring') finishStage();
    }
    finishStage();
    const fullMass = parts.reduce((sum, part) => sum + part.mass + partFuel(part), 0);
    const fairing = parts.find(part => part.kind === 'fairing');
    const cargo = parts.find(part => part.kind === 'payload');
    if (!cargo) warnings.push('The mission payload is missing.');
    if (cargo && !fairing) warnings.push('Payload without fairing · exposed to aerodynamic loads.');
    if (cargo && fairing && (fairing.radius < cargo.radius || fairing.height * 0.84 < cargo.height)) warnings.push('Fairing is too small to enclose the payload.');
    if (fairing && parts.at(-2)?.kind !== 'payload') warnings.push('Snap the fairing directly above the payload.');
    if (cargo && parts.slice(parts.indexOf(cargo) + 1).some(part => part.kind !== 'fairing')) warnings.push('Mount the payload above all propulsion stages.');
    let upperMass = fullMass;
    for (const [i, stage] of stages.entries()) {
        const label = `Stage ${i + 1}`;
        stage.mass = stage.parts.reduce((sum, part) => sum + part.mass + partFuel(part), 0);
        stage.cost = stage.parts.reduce((sum, part) => sum + part.cost, 0);
        stage.active = stage.engines.filter(engine => stage.fuels[engine.prop]);
        if (!stage.engines.length) warnings.push(`${label} · no engine.`);
        if (stage.engines.length > 1) warnings.push(`${label} · multiple inline engines. Separate stages with a ring.`);
        if (stage.engines.length && !isEngine(stage.parts[0])) warnings.push(`${label} · mount its engine at the bottom.`);
        if (stage.engines.some(engine => !stage.fuels[engine.prop]) || Object.keys(stage.fuels).some(prop => !stage.active.some(engine => engine.prop === prop))) {
            warnings.push(`${label} · engine / propellant mismatch.`);
        }
        if (i === 0 && stage.active.some(engine => engine.nozzle === 'Vacuum')) warnings.push('Vacuum nozzle on the pad · reduced sea-level performance.');
        const performance = pressure => {
            const flows = {};
            for (const engine of stage.active) flows[engine.prop] = (flows[engine.prop] || 0) + flowAt(engine, pressure);
            const burnouts = Object.keys(flows).map(prop => [prop, stage.fuels[prop] / flows[prop]]).sort((a, b) => a[1] - b[1]);
            let remaining = upperMass;
            let duration = 0;
            let dv = 0;
            let active = stage.active.slice();
            for (const [prop, end] of burnouts) {
                const flow = active.reduce((sum, engine) => sum + flowAt(engine, pressure), 0);
                const thrust = active.reduce((sum, engine) => sum + thrustAt(engine, pressure), 0);
                const after = remaining - flow * (end - duration);
                dv += rocketEquation(thrust / (G0 * flow), remaining, after);
                remaining = after;
                duration = end;
                active = active.filter(engine => engine.prop !== prop);
            }
            return { dv, duration };
        };
        stage.vac = performance(0);
        stage.sea = performance(1);
        stage.twr = upperMass ? stage.active.reduce((sum, engine) => sum + engine.slThrust, 0) / (upperMass * G0) : 0;
        upperMass -= stage.mass;
    }
    const twr = stages[0].twr;
    if (twr < 1) warnings.unshift('Liftoff TWR below 1 · vehicle cannot leave the pad.');
    const geometry = layoutParts(parts);
    return { parts, stages, warnings, fullMass, twr, fairing, cargo, ...geometry,
        vac: stages.reduce((sum, stage) => sum + stage.vac.dv, 0),
        sea: stages.reduce((sum, stage) => sum + stage.sea.dv, 0),
        cost: stages.reduce((sum, stage) => sum + stage.cost, 0) };
}

export function createFlight(vehicle, mission, program = defaultProgram) {
    const flight = {
        vehicle, mission, program: { ...program }, stage: 0, time: 0, x: RADIUS + 0.1, y: 0,
        vx: 0, vy: ROTATION * (RADIUS + 0.1), pitch: 0, angularRate: 0, command: 0, throttle: 1,
        fuel: vehicle.stages.map(stage => ({ ...stage.fuels })),
        ignition: vehicle.stages.map(stage => stage.engines.map(() => ({ on: false, starts: 0 }))),
        fairing: !!vehicle.fairing, status: 'waiting', phase: 'Ready for launch', thrust: 0,
        countdown: 0, released: false, cleared: false,
        maxQ: 0, peakG: 0, instability: 0, events: [],
    };
    refreshStack(flight);
    flight.telemetry = telemetry(flight);
    return flight;
}

export function startLaunch(flight) {
    if (flight.status !== 'waiting') return false;
    flight.status = 'countdown';
    flight.countdown = COUNTDOWN;
    flight.phase = 'Clamps engaged · engines off';
    return true;
}

function returnToPad(flight, reason) {
    flight.status = 'waiting';
    flight.countdown = 0;
    flight.phase = reason;
    flight.thrust = 0;
    // The ground crew rearms the starter for another attempt. Burned fuel stays spent.
    for (const ignition of flight.ignition[0]) Object.assign(ignition, { on: false, starts: 0 });
    flight.telemetry = telemetry(flight);
}

export function abortLaunch(flight) {
    if (flight.status !== 'countdown') return false;
    returnToPad(flight, 'Launch aborted · engines off');
    return true;
}

function stepCountdown(flight) {
    flight.countdown = Math.max(0, Math.round((flight.countdown - DT) / DT) * DT);
    const stages = flight.vehicle.stages;
    const fault = stages.some(stage => stage.engines.length > 1) ? 'Inline engines require separation rings'
        : stages.some(stage => stage.engines.length && !isEngine(stage.parts[0])) ? 'Each stage needs its engine at the base' : '';
    if (fault) {
        if (!flight.countdown) returnToPad(flight, `Abort: ${fault}`);
        return;
    }
    if (flight.countdown >= IGNITION_LEAD) return;

    const ramp = (IGNITION_LEAD - flight.countdown) / IGNITION_LEAD;
    const liquids = availableEngines(flight, false);
    const fuel = flight.fuel[0];
    for (const { engine, fraction } of liquids) {
        fuel[engine.prop] = Math.max(0, fuel[engine.prop] - flowAt(engine, 1) * fraction * ramp * DT);
    }
    const engines = availableEngines(flight, flight.countdown === 0);
    flight.thrust = engines.reduce((sum, { engine, fraction }) => sum + engine.slThrust * fraction * ramp, 0);
    flight.telemetry = telemetry(flight);

    if (flight.countdown) {
        setIgnitions(flight, engines);
        if (flight.thrust) flight.phase = 'Ignition · clamps engaged';
        return;
    }
    const { twr } = flight.telemetry;
    if (!(twr > 1)) {
        returnToPad(flight, `Abort: TWR ${twr < 1 ? '<' : '='} 1 · ${twr.toFixed(3)} at T-0`);
        return;
    }
    setIgnitions(flight, engines);
    flight.released = true;
    flight.status = 'flying';
    flight.phase = 'Liftoff';
}

function refreshStack(flight) {
    const activeParts = flight.vehicle.stages.slice(flight.stage).flatMap(stage => stage.parts)
        .filter(part => part.kind !== 'fairing' || flight.fairing);
    const { entries, height } = layoutParts(activeParts);
    const exposed = flight.vehicle.cargo && (!flight.fairing || flight.vehicle.fairing.radius < flight.vehicle.cargo.radius
        || flight.vehicle.fairing.height * 0.84 < flight.vehicle.cargo.height);
    const area = Math.PI * Math.max(0.2, ...activeParts.filter(part => part.kind !== 'fins').map(part => part.radius)) ** 2;
    let pressureMoment = 0;
    let pressureWeight = 0;
    for (const { part, y } of entries) {
        if (part.kind === 'payload' && !exposed) continue;
        // Approximate normal-force locations. Fins put a large restoring contribution at the tail.
        const weight = part.kind === 'fins' ? 3.9 * part.radius ** 2 : part.radius ** 2 *
            (part.kind === 'fairing' || part.kind === 'payload' ? 1.7 : part.kind === 'tank' ? 0.42 : 0.3);
        pressureWeight += weight;
        pressureMoment += weight * (y + part.height * (part.kind === 'fins' ? 0.28 : 0.53));
    }
    const failureParts = activeParts.filter(part => part.kind !== 'payload' && part.kind !== 'fairing');
    flight.stack = { entries, height, area, exposed, cp: pressureWeight ? pressureMoment / pressureWeight : 0,
        dry: activeParts.reduce((sum, part) => sum + part.mass, 0),
        qLimit: Math.min(Infinity, ...failureParts.map(part => part.qLimit)),
        gLimit: Math.min(9, ...activeParts.map(part => part.gLimit || 9)) };
}

function wetMass(flight) {
    return flight.stack.dry + flight.fuel.slice(flight.stage).reduce((sum, stage) =>
        sum + Object.values(stage).reduce((a, b) => a + b, 0), 0);
}

function centerOfMass(flight) {
    let stage = flight.stage;
    let moment = 0;
    let mass = 0;
    for (const { part, y } of flight.stack.entries) {
        const capacity = flight.vehicle.stages[stage].fuels[part.prop];
        const fuelFraction = capacity ? flight.fuel[stage][part.prop] / capacity : 0;
        const wet = part.mass + partFuel(part) * fuelFraction;
        moment += wet * (y + part.height * 0.5);
        mass += wet;
        if (part.kind === 'ring') stage++;
    }
    return mass ? moment / mass : 0;
}

function airState(x, y, vx, vy) {
    const r = Math.hypot(x, y);
    const altitude = r - RADIUS;
    const air = atmosphere(altitude);
    const avx = vx + ROTATION * y;
    const avy = vy - ROTATION * x;
    const speed = Math.hypot(avx, avy);
    const radial = (x * vx + y * vy) / r;
    const east = (x * vy - y * vx) / r;
    const mach = speed / air.sound;
    const q = 0.5 * air.density * speed ** 2;
    return { ...air, altitude, avx, avy, speed, radial, east, mach, q, r,
        airPitch: Math.atan2(east - ROTATION * r, radial) };
}

function dragCoefficient(mach, aoa, exposed) {
    const transonic = 0.31 * Math.exp(-((mach - 1.12) ** 2) / 0.16);
    return (exposed ? 0.43 : 0.24) + transonic + 0.075 * mach / (1 + mach) + 1.15 * Math.sin(aoa) ** 2;
}

export function telemetry(flight) {
    const { x, y, vx, vy, stack } = flight;
    const air = airState(x, y, vx, vy);
    const mass = wetMass(flight);
    const thrust = flight.thrust || 0;
    const aoa = air.speed > 3 ? angleDifference(flight.pitch, air.airPitch) : 0;
    const drag = air.q * stack.area * dragCoefficient(air.mach, aoa, stack.exposed);
    const axialG = (thrust - drag * Math.cos(aoa)) / (mass * G0);
    const g = Math.hypot(axialG, drag * Math.sin(aoa) / (mass * G0));
    const capacity = flight.vehicle.stages[flight.stage].fuels;
    return { ...air, ...orbitFromState(x, y, vx, vy), mass, thrust, g, axialG, aoa,
        twr: thrust / (mass * MU / air.r ** 2), stability: centerOfMass(flight) - stack.cp,
        fuel: Object.values(flight.fuel[flight.stage]).reduce((a, b) => a + b, 0),
        capacity: Object.values(capacity).reduce((a, b) => a + b, 0) };
}

function fail(flight, reason) {
    flight.status = 'failed';
    flight.phase = reason;
    flight.thrust = 0;
    flight.events.push({ type: 'failure', time: flight.time, reason });
}

export function stageFlight(flight) {
    const stage = flight.vehicle.stages[flight.stage];
    if (flight.status !== 'flying' || hasLitSolid(flight) || flight.stage >= flight.vehicle.stages.length - 1
        || stage.parts.at(-1)?.kind !== 'ring' || stage.parts.some(part => part.kind === 'payload')) return false;
    flight.events.push({ type: 'stage', time: flight.time, stage: flight.stage });
    flight.stage++;
    flight.thrust = 0;
    refreshStack(flight);
    return true;
}

export function jettison(flight, torn = false) {
    if (flight.status !== 'flying' || !flight.fairing) return false;
    flight.fairing = false;
    flight.events.push({ type: 'fairing', time: flight.time, torn });
    refreshStack(flight);
    return true;
}

function hasLitSolid(flight) {
    return flight.vehicle.stages[flight.stage].engines.some((engine, i) =>
        engine.kind === 'motor' && flight.ignition[flight.stage][i].on && flight.fuel[flight.stage].solid > 1e-6);
}

function availableEngines(flight, allowSolids = true) {
    const stage = flight.vehicle.stages[flight.stage];
    return stage.engines.flatMap((engine, i) => {
        const ignition = flight.ignition[flight.stage][i];
        const hasFuel = flight.fuel[flight.stage][engine.prop] > 1e-6;
        const solid = engine.kind === 'motor';
        if (!hasFuel || (solid ? !allowSolids || (!ignition.on && flight.released && !flight.throttle) : !flight.throttle)
            || (!ignition.on && ignition.starts > engine.restarts)) return [];
        return [{ engine, i, fraction: solid ? 1 : clamp(flight.throttle, engine.min, 1) }];
    });
}

function setIgnitions(flight, engines) {
    flight.ignition[flight.stage].forEach((ignition, i) => {
        const on = engines.some(engine => engine.i === i);
        if (on && !ignition.on) ignition.starts++;
        ignition.on = on;
    });
}

function integrate(flight, engines, dt, mass, flow) {
    const { stack, pitch } = flight;
    function derivative([x, y, vx, vy], elapsed) {
        const air = airState(x, y, vx, vy);
        const pressure = air.pressure / SEA_PRESSURE;
        const currentMass = mass - flow * elapsed;
        const thrust = engines.reduce((sum, { engine, fraction }) => sum + fraction * thrustAt(engine, pressure), 0);
        const cd = dragCoefficient(air.mach, air.speed > 3 ? angleDifference(pitch, air.airPitch) : 0, stack.exposed);
        const drag = air.speed ? air.q * cd * stack.area / (currentMass * air.speed) : 0;
        const gravity = MU / air.r ** 3;
        const heading = pitch + Math.atan2(y, x);
        return [vx, vy, Math.cos(heading) * thrust / currentMass - gravity * x - drag * air.avx,
            Math.sin(heading) * thrust / currentMass - gravity * y - drag * air.avy];
    }
    const s = [flight.x, flight.y, flight.vx, flight.vy];
    const add = (v, k, h) => v.map((n, i) => n + k[i] * h);
    const a = derivative(s, 0);
    const b = derivative(add(s, a, dt / 2), dt / 2);
    const c = derivative(add(s, b, dt / 2), dt / 2);
    const d = derivative(add(s, c, dt), dt);
    [flight.x, flight.y, flight.vx, flight.vy] = s.map((n, i) => n + dt / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
}

function guide(flight, t) {
    const { mission, program } = flight;
    const stage = flight.vehicle.stages[flight.stage];
    if (t.fuel < 0.01) stageFlight(flight);
    if (flight.fairing && t.altitude > 78000 && t.q < 350) jettison(flight);

    const fullThrust = stage.active.reduce((sum, engine) => sum + thrustAt(engine, t.pressure / SEA_PRESSURE), 0);
    const qLimit = Math.min(flight.stack.qLimit, flight.fairing ? flight.vehicle.fairing.qLimit : Infinity);
    const qThrottle = 1 - 0.7 * clamp((t.q / qLimit - 0.59) / 0.34, 0, 1);
    flight.throttle = Math.min(qThrottle, fullThrust ? 0.86 * flight.stack.gLimit * G0 * t.mass / fullThrust : 1);
    if (mission.altitude) {
        flight.phase = 'Sounding ascent';
        flight.command = 0;
        return;
    }
    if (t.speed < program.speed && t.altitude < 2000) {
        flight.phase = 'Vertical climb';
        flight.command = 0;
        return;
    }
    if (t.altitude < 55000) {
        flight.phase = 'Gravity turn';
        const desired = (program.angle + Math.max(0, t.speed - program.speed) * 0.052) * RAD;
        const clearance = mix(3.6, 14, clamp((t.altitude - 13500) / 34000, 0, 1)) * RAD;
        flight.command = clamp(desired, t.airPitch - clearance, t.airPitch + clearance);
        return;
    }

    const target = Math.max(mission.periapsis || 140000, 140000) + 26000;
    if (t.periapsis >= (mission.periapsis || 140000) + 2000 && mission.apoapsis) {
        flight.transfer = true;
    }
    if (flight.transfer) {
        flight.phase = 'Transfer burn';
        flight.command = Math.PI / 2;
        if (t.apoapsis > mission.apoapsis - 250000) flight.throttle = Math.min(flight.throttle, 0.3);
        if (t.apoapsis >= mission.apoapsis) flight.throttle = 0;
        return;
    }

    const circularSpeed = Math.sqrt(MU / t.r);
    // Drive altitude and radial velocity toward the insertion altitude as horizontal speed builds.
    const desiredRadial = clamp((target - t.altitude) / 64, -420, 1150);
    const radialGravity = MU / t.r ** 2 - t.east ** 2 / t.r;
    const radialAcceleration = radialGravity + (desiredRadial - t.radial) / 19;
    const available = Math.max(0.05, fullThrust * flight.throttle / t.mass);
    const radialFraction = clamp(radialAcceleration / available, -0.84, 0.91);
    flight.phase = t.east > circularSpeed * 0.9 ? 'Orbital insertion' : 'Upper ascent';
    flight.command = Math.acos(radialFraction);
    if (t.periapsis > (mission.periapsis || 140000) - 12000 && !mission.apoapsis) {
        flight.throttle = Math.min(flight.throttle, 0.36);
    }
}

function finishMission(flight, t) {
    const { mission } = flight;
    if (!flight.vehicle.cargo || mission.id === 'sandbox') return;
    const reached = mission.altitude ? t.altitude >= mission.altitude :
        Number.isFinite(t.apoapsis) && t.periapsis > mission.periapsis &&
        (!mission.apoapsis || Math.abs(t.apoapsis - mission.apoapsis) <= mission.tolerance);
    if (!reached) return;
    const now = compileRemaining(flight);
    flight.margin = now;
    flight.stars = 1 + Number(flight.vehicle.cost <= mission.budget) + Number(now >= mission.margin);
    flight.status = 'success';
    flight.phase = mission.altitude ? 'Altitude reached' : 'Payload in orbit';
    flight.thrust = 0;
    flight.events.push({ type: 'success', time: flight.time });
}

function compileRemaining(flight) {
    let mass = wetMass(flight);
    let dv = 0;
    for (let i = flight.stage; i < flight.vehicle.stages.length; i++) {
        const stage = flight.vehicle.stages[i];
        const engines = stage.active.filter(engine => {
            const ignition = flight.ignition[i][stage.engines.indexOf(engine)];
            return ignition.on || ignition.starts <= engine.restarts;
        });
        const times = Object.entries(flight.fuel[i]).flatMap(([prop, fuel]) => {
            const flow = engines.filter(engine => engine.prop === prop).reduce((sum, engine) => sum + flowAt(engine, 0), 0);
            return flow && fuel ? [[prop, fuel / flow]] : [];
        }).sort((a, b) => a[1] - b[1]);
        let active = engines.filter(engine => flight.fuel[i][engine.prop] > 0);
        let previous = 0;
        for (const [prop, end] of times) {
            const flow = active.reduce((sum, engine) => sum + flowAt(engine, 0), 0);
            const thrust = active.reduce((sum, engine) => sum + engine.thrust, 0);
            const after = mass - flow * (end - previous);
            dv += rocketEquation(thrust / (G0 * flow), mass, after);
            mass = after;
            previous = end;
            active = active.filter(engine => engine.prop !== prop);
        }
        mass -= stage.parts.reduce((sum, part) => sum + ((part.kind === 'fairing' && !flight.fairing) ? 0 : part.mass), 0);
        mass -= Object.entries(flight.fuel[i]).reduce((sum, [prop, fuel]) => sum + (times.some(([type]) => type === prop) ? 0 : fuel), 0);
    }
    return dv;
}

export function stepFlight(flight) {
    if (flight.status === 'countdown') {
        stepCountdown(flight);
        return;
    }
    if (flight.status !== 'flying') return;
    const t = flight.telemetry;
    if (flight.program.enabled) guide(flight, t);
    const stability = t.stability / Math.max(flight.stack.height, 1);
    const aerodynamicTorque = t.speed > 20 ? -clamp(t.q / 6000, 0, 15) * stability * Math.sin(t.aoa) * 8 : 0;
    const controlTorque = clamp(angleDifference(flight.command, flight.pitch) * 9 - 4 * flight.angularRate, -2.2, 2.2);
    flight.angularRate += (controlTorque + aerodynamicTorque) * DT;
    flight.pitch += clamp(flight.angularRate, -2.2, 2.2) * DT;

    let remaining = DT;
    while (remaining > 1e-8) {
        const engines = availableEngines(flight);
        setIgnitions(flight, engines);
        const rates = {};
        const pressure = t.pressure / SEA_PRESSURE;
        for (const { engine, fraction } of engines) rates[engine.prop] = (rates[engine.prop] || 0) + fraction * flowAt(engine, pressure);
        const fuel = flight.fuel[flight.stage];
        const duration = Math.min(remaining, ...Object.entries(rates).map(([prop, flow]) => fuel[prop] / flow));
        const flow = Object.values(rates).reduce((a, b) => a + b, 0);
        integrate(flight, engines, duration, wetMass(flight), flow);
        for (const [prop, rate] of Object.entries(rates)) fuel[prop] = Math.max(0, fuel[prop] - rate * duration);
        flight.thrust = engines.reduce((sum, { engine, fraction }) => sum + fraction * thrustAt(engine, pressure), 0);
        remaining -= duration;
    }
    flight.time += DT;
    const next = telemetry(flight);
    flight.telemetry = next;
    flight.maxQ = Math.max(flight.maxQ, next.q);
    flight.peakG = Math.max(flight.peakG, next.g);
    if (next.altitude > 3) flight.cleared = true;
    if (next.altitude < 0 && (flight.cleared || flight.time > 0.5)) fail(flight, flight.cleared ? 'Surface impact' : 'Insufficient liftoff thrust');
    else if (next.q > flight.stack.qLimit) fail(flight, 'Airframe breakup at max-Q');
    else if (flight.fairing && next.q > flight.vehicle.fairing.qLimit) {
        jettison(flight, true);
        fail(flight, 'Fairing torn away at max-Q');
    } else if (flight.stack.exposed && next.q > flight.vehicle.cargo.qLimit) fail(flight, 'Exposed payload lost to aerodynamic loads');
    else if (Math.abs(next.axialG) > flight.stack.gLimit) fail(flight, 'Axial overload · tank buckling');
    else {
        const unstable = next.q > 3500 && next.stability < 0 && Math.abs(next.aoa) > 19 * RAD;
        flight.instability = unstable ? flight.instability + DT : Math.max(0, flight.instability - DT);
        if (flight.instability > 0.45) fail(flight, 'Aerodynamic instability · tumble');
        else finishMission(flight, next);
    }
}
