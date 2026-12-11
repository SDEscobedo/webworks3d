// Games shown as arcade cards on the landing page.
// To add a game: add its route in src/router.js, put a 1200x750 cover in
// public/games/ (see scripts/render-game-cover.mjs) and add an entry here.
export default [
    {
        title: 'Ascent',
        route: '/g/Ascent',
        cover: '/games/ascent-cover.webp',
        alt: 'Ascent gameplay: a copper and ivory rocket rises over a coastal launch pad in a bright column of exhaust',
        tagline: 'Build the stack. Fly it to orbit.',
    },
    {
        title: 'Peer Review',
        route: '/g/PeerReview',
        cover: '/games/peer-review-cover.webp',
        alt: 'Peer Review pixel art: a goggled scientist jumps past flying manuscripts and a foil-hatted reviewer on a university campus',
        tagline: 'The journal is waiting for your paper.',
    },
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
    {
        title: 'Light Clock',
        route: '/g/LightClock',
        cover: '/games/light-clock-cover.webp',
        alt: 'Light Clock at 0.88c: stars crowd and turn blue toward the heading inside a glowing ring, above two light clocks, one still and one tracing a zig-zag, and a contracted space station',
        tagline: 'Ride near light speed. Watch time stretch.',
    },
    {
        title: 'Swarm Harvest',
        route: '/g/SwarmHarvest',
        cover: '/games/swarm-harvest-cover.webp',
        alt: 'Swarm Harvest gameplay: hundreds of glowing mining drones stream between a grey carrier and a voxel asteroid veined with green ore, inside a ring of tumbling rubble',
        tagline: 'Set the swarm\'s rules. Strip the rock.',
    },
    {
        title: 'Six Days',
        route: '/g/SixDays',
        cover: '/games/six-days-cover.webp',
        alt: 'Six Days, day 5: a pterosaur glides over a Mesozoic sea toward pale cliffs topped with conifers, a dark overhang and circling birds on the left, fish glinting below',
        tagline: 'Grow, then survive each day\'s crisis.',
    },
    {
        title: 'Entry',
        route: '/g/Entry',
        cover: '/games/entry-cover.webp',
        alt: 'Entry gameplay: an ivory delta-wing spaceplane above the blue atmospheric limb of a rocky planet',
        tagline: 'Deorbit. Ride the plasma. Land the spaceplane.',
    },
];
