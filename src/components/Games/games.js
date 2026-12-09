// Games shown as arcade cards on the landing page.
// To add a game: add its route in src/router.js, put a 1200x750 cover in
// public/games/ (see scripts/render-game-cover.mjs) and add an entry here.
export default [
    {
        title: 'Asteroid Miner',
        route: '/g/AsteroidMiner',
        cover: '/games/asteroid-miner-cover.webp',
        alt: 'Asteroid Miner gameplay: an orange mining tug fires a pink laser at low-poly asteroids, with glowing ore crystals drifting nearby',
        tagline: 'Break the belt. Mine the ore.',
    },
    {
        title: 'Orbit Slinger',
        route: '/g/OrbitSlinger',
        cover: '/games/orbit-slinger-cover.webp',
        alt: 'Orbit Slinger gameplay: a probe trailing a glowing blue arc swings over a banded blue gas giant and its moons toward a green beacon ring',
        tagline: 'Bend gravity. Hit the beacon.',
    },
];
