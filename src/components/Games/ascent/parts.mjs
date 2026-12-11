// All catalogue quantities are SI. Costs are in fictional launch credits.
export const propellants = {
    kerolox: { name: 'Kerosene / LOX', fuel: 810, oxidizer: 1141, ratio: 2.6, color: 0xc96239 },
    hydrolox: { name: 'LH₂ / LOX', fuel: 70.8, oxidizer: 1141, ratio: 5.5, color: 0x58babb },
    hypergolic: { name: 'MMH / NTO', fuel: 880, oxidizer: 1440, ratio: 1.65, color: 0xa18bc4 },
    solid: { name: 'Composite solid', fuel: 1750, color: 0xddaa55 },
};

export function propellantDensity(type) {
    const prop = propellants[type];
    return prop.ratio ? (1 + prop.ratio) / (1 / prop.fuel + prop.ratio / prop.oxidizer) : prop.fuel;
}

function tank(id, name, prop, fuel, fraction, radius) {
    const volume = fuel / propellantDensity(prop);
    return { id, name, kind: 'tank', prop, fuel, volume, mass: fuel * fraction / (1 - fraction),
        radius, height: volume / (Math.PI * radius ** 2 * 0.87) + 0.5 * radius,
        qLimit: 62000, gLimit: prop === 'hydrolox' ? 5 : 6, cost: Math.round(12 + fuel * 0.011) };
}

function engine(id, name, prop, mass, radius, height, thrust, slIsp, vacIsp, min, restarts, nozzle) {
    return { id, name, kind: 'engine', prop, mass, radius, height, thrust,
        slThrust: thrust * slIsp / vacIsp, slIsp, vacIsp, min, restarts, nozzle,
        qLimit: 70000, cost: Math.round(48 + thrust / 2700) };
}

function motor(id, name, fuel, radius, thrust) {
    return { ...tank(id, name, 'solid', fuel, 0.14, radius), kind: 'motor',
        thrust, slThrust: thrust * 242 / 266, slIsp: 242, vacIsp: 266, min: 1,
        restarts: 0, nozzle: 'Ascent', qLimit: 74000, cost: Math.round(38 + fuel * 0.015) };
}

export const catalog = [
    engine('k90', 'K-90 Rift', 'kerolox', 240, 0.69, 1.5, 325000, 286, 324, 0.28, 0, 'Ascent'),
    engine('k280', 'K-280 Basalt', 'kerolox', 940, 1.36, 2.7, 1830000, 288, 332, 0.32, 0, 'Ascent'),
    engine('k650', 'K-650 Foundry', 'kerolox', 2380, 1.9, 3.25, 4050000, 286, 330, 0.3, 0, 'Ascent'),
    engine('kv', 'K-48 Cinder', 'kerolox', 158, 0.68, 1.6, 85000, 199, 341, 0.27, 1, 'Vacuum'),
    engine('h25', 'H-25 Cirrus', 'hydrolox', 140, 0.65, 1.6, 70000, 255, 452, 0.15, 3, 'Vacuum'),
    engine('h115', 'H-115 Nacre', 'hydrolox', 530, 1.12, 2.1, 350000, 252, 453, 0.16, 3, 'Vacuum'),
    engine('h300', 'H-300 Serein', 'hydrolox', 1250, 1.7, 2.6, 830000, 360, 447, 0.3, 1, 'Ascent'),
    engine('x7', 'X-7 Relay', 'hypergolic', 50, 0.45, 0.85, 18500, 203, 312, 0.18, 12, 'Vacuum'),
    engine('x45', 'X-45 Meridian', 'hypergolic', 168, 0.63, 1.25, 92000, 202, 316, 0.23, 8, 'Vacuum'),
    tank('k8', 'Kerosene tank · 8 t', 'kerolox', 8000, 0.065, 0.8),
    tank('k18', 'Kerosene tank · 18 t', 'kerolox', 18000, 0.054, 0.89),
    tank('k95', 'Kerosene tank · 95 t', 'kerolox', 95000, 0.05, 1.48),
    tank('k210', 'Kerosene tank · 210 t', 'kerolox', 210000, 0.05, 1.98),
    tank('h2', 'Hydrogen tank · 2 t', 'hydrolox', 2000, 0.092, 0.81),
    tank('h4', 'Hydrogen tank · 4 t', 'hydrolox', 4000, 0.086, 0.98),
    tank('h7', 'Hydrogen tank · 7 t', 'hydrolox', 7000, 0.081, 1.12),
    tank('h28', 'Hydrogen tank · 28 t', 'hydrolox', 28000, 0.079, 1.76),
    tank('h48', 'Hydrogen tank · 48 t', 'hydrolox', 48000, 0.082, 1.95),
    tank('x1', 'Hypergolic tank · 1 t', 'hypergolic', 1000, 0.091, 0.52),
    tank('x4', 'Hypergolic tank · 4 t', 'hypergolic', 4000, 0.08, 0.7),
    tank('x9', 'Hypergolic tank · 9 t', 'hypergolic', 9000, 0.077, 0.95),
    motor('s4', 'S-4 Torrent', 4000, 0.68, 216000),
    motor('s14', 'S-14 Torrent', 14000, 0.94, 540000),
    motor('s42', 'S-42 Torrent', 42000, 1.28, 1375000),
    { id: 'ring', name: 'Separation ring', kind: 'ring', mass: 58, radius: 0.84, height: 0.34, qLimit: 66000, cost: 27 },
    { id: 'fins', name: 'Stabilizer fins', kind: 'fins', mass: 69, radius: 0.83, height: 0.95, qLimit: 65000, cost: 24 },
    { id: 'light', name: 'Light fairing', kind: 'fairing', mass: 78, radius: 0.85, height: 2.75, qLimit: 34500, cost: 24 },
    { id: 'shield', name: 'Reinforced fairing', kind: 'fairing', mass: 152, radius: 1.03, height: 3.15, qLimit: 58000, cost: 61 },
    { id: 'heavy', name: 'Cargo fairing', kind: 'fairing', mass: 390, radius: 1.53, height: 4.45, qLimit: 56000, cost: 110 },
];

export const partsById = Object.fromEntries(catalog.map(part => [part.id, part]));
export const payload = mass => ({
    id: 'payload', name: 'Mission payload', kind: 'payload', mass, height: 0.72 + 0.16 * Math.cbrt(mass),
    radius: 0.3 + 0.045 * Math.cbrt(mass), qLimit: 7000, cost: 0,
});

const lightStack = ['k90', 'fins', 'k18', 'ring', 'h25', 'h4', 'payload', 'shield'];
const cargoStack = ['k280', 'fins', 'k95', 'ring', 'h115', 'h28', 'payload', 'heavy'];
export const missions = [
    { id: 'hop', name: 'Sounding flight', goal: 'Climb past 100 km with a 25 kg experiment.', mass: 25, altitude: 100000,
        budget: 360, margin: 150, stack: ['k90', 'fins', 'k8', 'payload', 'shield'] },
    { id: 'leo', name: 'First satellite', goal: 'Carry 100 kg to a bound orbit with periapsis above 140 km.', mass: 100,
        periapsis: 140000, budget: 870, margin: 350, stack: lightStack },
    { id: 'cargo', name: 'Orbital freight', goal: 'Carry 5 t to a bound orbit with periapsis above 160 km.', mass: 5000,
        periapsis: 160000, budget: 2900, margin: 250, stack: cargoStack },
    { id: 'gto', name: 'Transfer window', goal: 'Carry 2 t to a transfer orbit with periapsis above 160 km and apoapsis near 35,786 km.',
        mass: 2000, periapsis: 160000, apoapsis: 35786000, tolerance: 150000, budget: 5600, margin: 200,
        stack: ['k650', 'fins', 'k210', 'ring', 'h300', 'h48', 'payload', 'heavy'] },
    { id: 'sandbox', name: 'Sandbox', goal: 'Build freely and fly a 250 kg instrument package.', mass: 250, stack: lightStack },
];

export const defaultProgram = { enabled: true, speed: 95, angle: 7 };
export const isEngine = part => part.kind === 'engine' || part.kind === 'motor';
