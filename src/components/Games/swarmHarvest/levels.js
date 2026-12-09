// Swarm Harvest levels. Pure data, shared by the game and
// scripts/verify-swarm-levels.mjs.
//
// Each level: one or more asteroids (voxel bodies built from `seed`), a carrier
// position, a hangar of drones, carrier fuel (the clock) and star thresholds
// in ore delivered. Asteroid fields:
//   pos        centre (world units)
//   radius     mean radius in voxels; axes stretch it into an ellipsoid
//   rough      bump size; lobes how many bumps
//   spin       { axis, rate (rad/s), phase } for tumbling rocks
//   ore        { veins, len: [min, max] voxels per vein, amount per voxel,
//                depth (how deep veins reach), cap/capMin (keep veins on one side) }
// debris: { count, around (asteroid index), radius: [min, max] orbit radius,
//           speed: [min, max] u/s, size: [min, max] } rocks that damage drones
export default [
    {
        id: 'nugget',
        name: 'Nugget',
        hint: 'A small, rich rock. Launch a few waves and watch the swarm work; open Rules to tune it.',
        seed: 1101,
        asteroids: [
            { pos: [0, 0, 0], radius: 6.5, axes: [1.15, 0.9, 1], rough: 0.18, ore: { veins: 40, len: [16, 26], amount: 12, depth: 2.4 } },
        ],
        carrier: [2, 4, 21],
        drones: 150,
        fuel: 300,
        stars: [2000, 3100, 4250],
    },
    {
        id: 'seams',
        name: 'Long Seams',
        hint: 'A few long veins. Workers follow the leads scouts bring home; balance scouts and workers.',
        seed: 2207,
        asteroids: [
            { pos: [0, 0, 0], radius: 7.5, axes: [1.45, 0.8, 0.95], rough: 0.2, ore: { veins: 14, len: [40, 60], amount: 14, depth: 2.2 } },
        ],
        carrier: [-4, 6, 24],
        drones: 200,
        fuel: 340,
        stars: [2300, 3400, 4150],
    },
    {
        id: 'scatter',
        name: 'Scatter',
        hint: 'Small pockets all over the rock. Send more scouts and come home before the tank is dry.',
        seed: 3301,
        asteroids: [
            { pos: [0, 0, 0], radius: 9, axes: [1, 0.95, 1.1], rough: 0.25, ore: { veins: 70, len: [3, 7], amount: 14, depth: 1.6 } },
        ],
        carrier: [3, -3, 26],
        drones: 250,
        fuel: 360,
        stars: [2000, 2900, 3400],
    },
    {
        id: 'tumbler',
        name: 'Tumbler',
        hint: 'This one tumbles: the ore you found swings away. Markers ride with the rock.',
        seed: 4409,
        asteroids: [
            {
                pos: [0, 0, 0], radius: 7, axes: [1.7, 0.8, 0.9], rough: 0.2,
                spin: { axis: [0.35, 1, 0.45], rate: 0.22 },
                ore: { veins: 30, len: [14, 24], amount: 14, depth: 2.2 },
            },
        ],
        carrier: [0, 5, 27],
        drones: 300,
        fuel: 380,
        stars: [2300, 3400, 3900],
    },
    {
        id: 'halo',
        name: 'Debris Halo',
        hint: 'A ring of rubble circles the rock and wrecks drones. Spread out and avoid crowding the lanes.',
        seed: 5501,
        asteroids: [
            {
                pos: [0, 0, 0], radius: 7.5, axes: [1.1, 1, 0.9], rough: 0.22,
                spin: { axis: [0, 1, 0.2], rate: 0.08 },
                ore: { veins: 32, len: [16, 26], amount: 14, depth: 2.2 },
            },
        ],
        debris: { count: 70, around: 0, radius: [10.5, 15], speed: [2.5, 5], size: [0.45, 1.0] },
        carrier: [-3, 4, 27],
        drones: 400,
        fuel: 420,
        stars: [2500, 3600, 4250],
    },
    {
        id: 'twins',
        name: 'Twin Rocks',
        hint: 'A poor rock close by and a rich one far off behind rubble. Use Focus to choose where the swarm goes.',
        seed: 6607,
        asteroids: [
            { pos: [0, 0, 0], radius: 6, axes: [1, 0.9, 1.1], rough: 0.2, ore: { veins: 14, len: [6, 12], amount: 10, depth: 1.8 } },
            {
                pos: [34, 6, -16], radius: 8, axes: [1.2, 0.9, 1], rough: 0.22,
                spin: { axis: [0.2, 1, 0], rate: 0.1 },
                ore: { veins: 40, len: [18, 28], amount: 16, depth: 2.4 },
            },
        ],
        debris: { count: 45, around: 1, radius: [10.5, 14], speed: [2.5, 4.5], size: [0.45, 0.95] },
        carrier: [8, 5, 22],
        drones: 500,
        fuel: 460,
        stars: [2200, 3400, 4300],
    },
];
