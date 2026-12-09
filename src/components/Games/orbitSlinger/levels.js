// Orbit Slinger levels. Each level is a small solar system.
//
// Units are world units (the play field is about 64 x 38) and seconds.
// bounds: [halfWidth, halfHeight] of the level; leaving it (plus a margin)
//   loses the probe.
// home: id of the static body the probe launches from.
// bodies: { id, x, y | orbit: { around, radius, period, phase }, radius, gm, look, color, glow }
//   gm is the gravitational parameter (G * mass). Orbits are circular rails;
//   a negative period orbits clockwise; phase is the angle in degrees at
//   launch. The orbit clock starts at launch, so the system is frozen while
//   aiming and every shot is repeatable. Parents must come before children.
// target: { x, y | orbit, radius } - the zone to reach.
// fuel: seconds of prograde burn available in flight (0 = none).
// maxPower: launch power cap in % (default 100).
// stars: [attempts for 3 stars, attempts for 2 stars]; fuelStars: share of
//   the tank that may be used for full marks (fuel levels only).
// aim: the angle (deg) and power (%) the probe starts aimed at.
//
// Every level is checked for solutions by scripts/verify-orbit-levels.mjs.
export default [
    {
        id: 'first-light',
        name: 'First Light',
        hint: 'Aim at the beacon and launch. Straight and simple.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -22, y: -5, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'pebble', x: 6, y: -13, radius: 1.6, gm: 25, look: 'rock', color: 0x9a8b7a, color2: 0x6d6258, glow: 0xb0a090 },
        ],
        target: { x: 21, y: 5, radius: 2.4 },
        stars: [1, 3],
        aim: { angle: 40, power: 45 },
    },
    {
        id: 'over-the-hill',
        name: 'Over the Hill',
        hint: 'A giant sits in the way. Let its pull bend you round it.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -24, y: -7, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'giant', x: 0, y: -5, radius: 5.5, gm: 380, look: 'gas', color: 0xd99a4e, color2: 0xf3d6a2, glow: 0xffc27a },
        ],
        target: { x: 24, y: -7, radius: 2.4 },
        stars: [2, 4],
        aim: { angle: 0, power: 45 },
    },
    {
        id: 'hairpin',
        name: 'Hairpin',
        hint: 'The way down is blocked. Swing round a giant and come back.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -24, y: 12, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'wall', x: -20, y: -1, radius: 5, gm: 90, look: 'rock', color: 0x8f7d6c, color2: 0x5e544b, glow: 0xb09a86 },
            { id: 'giant', x: 2, y: 2, radius: 4.6, gm: 520, look: 'gas', color: 0xb46fd1, color2: 0xe6c2f2, glow: 0xd59cff },
        ],
        target: { x: -17, y: -14, radius: 2.6 },
        stars: [2, 4],
        aim: { angle: 0, power: 50 },
    },
    {
        id: 'moon-gate',
        name: 'Moon Gate',
        hint: 'The moon starts moving when you launch. Time your pass.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -26, y: -11, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'world', x: 0, y: 0, radius: 4.2, gm: 320, look: 'ice', color: 0x8fd3e8, color2: 0xe8f7ff, glow: 0xa8ecff },
            { id: 'moon', orbit: { around: 'world', radius: 11, period: 9, phase: 200 }, radius: 1.7, gm: 45, look: 'rock', color: 0xa39484, color2: 0x6f655b, glow: 0xc0b0a0 },
        ],
        target: { x: 25, y: 11, radius: 2.4 },
        stars: [2, 4],
        aim: { angle: 20, power: 50 },
    },
    {
        id: 'twin-moons',
        name: 'Twin Moons',
        hint: 'Two moons, two directions. Thread between them.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -27, y: 0, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'giant', x: 3, y: 0, radius: 5, gm: 420, look: 'gas', color: 0x5f86d9, color2: 0xbcd0ff, glow: 0x8fb0ff },
            { id: 'inner', orbit: { around: 'giant', radius: 9.5, period: 7, phase: 150 }, radius: 1.5, gm: 40, look: 'lava', color: 0xd9542c, color2: 0xffb347, glow: 0xff7a40 },
            { id: 'outer', orbit: { around: 'giant', radius: 15, period: -12, phase: 30 }, radius: 1.9, gm: 60, look: 'ice', color: 0xbfe3f0, color2: 0xf4fbff, glow: 0xc8f0ff },
        ],
        target: { x: 28, y: 2, radius: 2.2 },
        stars: [3, 6],
        aim: { angle: 0, power: 50 },
    },
    {
        id: 'binary',
        name: 'Binary',
        hint: 'Two heavy worlds pull against each other. Use both.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -27, y: -12, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'red', x: -8, y: -3.5, radius: 3.8, gm: 300, look: 'lava', color: 0xc8432a, color2: 0xffa040, glow: 0xff6a3a },
            { id: 'teal', x: 10, y: 5, radius: 3.8, gm: 300, look: 'ice', color: 0x3fb8a8, color2: 0xc8fff2, glow: 0x6ff0d8 },
            { id: 'pip', orbit: { around: 'teal', radius: 7, period: 6, phase: 90 }, radius: 1.2, gm: 20, look: 'rock', color: 0xa39484, color2: 0x6f655b, glow: 0xc0b0a0 },
        ],
        target: { x: 26, y: 12, radius: 2.2 },
        stars: [3, 6],
        aim: { angle: 30, power: 50 },
    },
    {
        id: 'last-burn',
        name: 'Last Burn',
        hint: 'Your launcher is weak here. Hold BURN in flight to push on.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -25, y: 6, radius: 3.4, gm: 160, look: 'terran', color: 0x2f7bc4, color2: 0x3f9a58, glow: 0x7cc8ff },
            { id: 'giant', x: 4, y: -4, radius: 5, gm: 360, look: 'gas', color: 0xd99a4e, color2: 0xf3d6a2, glow: 0xffc27a },
        ],
        target: { x: 26, y: 8, radius: 2.4 },
        fuel: 2,
        maxPower: 45,
        stars: [2, 4],
        fuelStars: 0.6,
        aim: { angle: 10, power: 45 },
    },
    {
        id: 'grand-tour',
        name: 'Grand Tour',
        hint: 'A whole system in motion. The beacon circles its world; meet it there.',
        bounds: [32, 19],
        home: 'home',
        bodies: [
            { id: 'home', x: -27, y: -13, radius: 3, gm: 60, look: 'terran', color: 0x3f8fd6, color2: 0x4fb06a, glow: 0x7cc8ff },
            { id: 'sun', x: -1, y: -3, radius: 4.5, gm: 520, look: 'star', color: 0xffd27a, color2: 0xffffff, glow: 0xffb340 },
            { id: 'rover', orbit: { around: 'sun', radius: 12, period: 11, phase: 250 }, radius: 2, gm: 70, look: 'ice', color: 0x6fb7e0, color2: 0xe0f4ff, glow: 0x9fd8ff },
            { id: 'cinder', orbit: { around: 'rover', radius: 4, period: -3.5, phase: 0 }, radius: 0.9, gm: 10, look: 'lava', color: 0xd9542c, color2: 0xffb347, glow: 0xff7a40 },
            { id: 'outpost', x: 22, y: 9, radius: 2.8, gm: 110, look: 'rock', color: 0x8b6fd1, color2: 0xd0c2f2, glow: 0xb89cff },
        ],
        target: { orbit: { around: 'outpost', radius: 6, period: 8, phase: 200 }, radius: 2 },
        fuel: 1.2,
        stars: [3, 6],
        fuelStars: 0.5,
        aim: { angle: 20, power: 50 },
    },
];
