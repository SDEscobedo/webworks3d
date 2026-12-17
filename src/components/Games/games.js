// Games shown as arcade cards on the landing page.
// To add a game: add its route in src/router.js, put a 1200x750 cover in
// public/games/ (see scripts/render-game-cover.mjs), add an entry here and
// run scripts/make-og-images.py for its share image (public/og/).
// The description is the page's search and share text (about 160 characters).
export default [
    {
        title: 'Peer Review',
        route: '/g/PeerReview',
        cover: '/games/peer-review-cover.webp',
        alt: 'Peer Review pixel art: a goggled scientist jumps past flying manuscripts and a foil-hatted reviewer on a university campus',
        tagline: 'The journal is waiting for your paper.',
        description: 'A pixel-art platformer: run across campus, jump past flying manuscripts and difficult reviewers, and get your paper accepted. Free to play in your browser.',
    },
    {
        title: 'Asteroid Miner',
        route: '/g/AsteroidMiner',
        cover: '/games/asteroid-miner-cover.webp',
        alt: 'Asteroid Miner gameplay: an orange mining tug fires a pink laser at low-poly asteroids, with glowing ore crystals drifting nearby',
        tagline: 'Break the belt. Mine the ore.',
        description: 'Pilot a mining tug, break up the asteroid belt with your laser and scoop the glowing ore. A free 3D arcade game in your browser.',
    },
    {
        title: 'Orbit Slinger',
        route: '/g/OrbitSlinger',
        cover: '/games/orbit-slinger-cover.webp',
        alt: 'Orbit Slinger gameplay: a probe trailing a glowing blue arc swings over a banded blue gas giant and its moons toward a green beacon ring',
        tagline: 'Bend gravity. Hit the beacon.',
        description: 'Launch a probe and sling it round moons and planets to reach the beacon. A free 3D gravity puzzle in your browser.',
    },
    {
        title: 'Light Clock',
        route: '/g/LightClock',
        cover: '/games/light-clock-cover.webp',
        alt: 'Light Clock at 0.88c: stars crowd and turn blue toward the heading inside a glowing ring, above two light clocks, one still and one tracing a zig-zag, and a contracted space station',
        tagline: 'Ride near light speed. Watch time stretch.',
        description: 'Fly near the speed of light and watch time dilation and length contraction happen around you. A free special relativity game in your browser.',
    },
    {
        title: 'Swarm Harvest',
        route: '/g/SwarmHarvest',
        cover: '/games/swarm-harvest-cover.webp',
        alt: 'Swarm Harvest gameplay: hundreds of glowing mining drones stream between a grey carrier and a voxel asteroid veined with green ore, inside a ring of tumbling rubble',
        tagline: 'Set the swarm\'s rules. Strip the rock.',
        description: 'Release mining drones, set the swarm\'s rules and strip the asteroid before the carrier\'s fuel runs out. A free 3D strategy game in your browser.',
    },
    {
        title: 'Six Days',
        route: '/g/SixDays',
        cover: '/games/six-days-cover.webp',
        alt: 'Six Days, day 5: the time craft skims a turquoise Jurassic lagoon toward a pale limestone island with conifers, as long-tailed pterosaurs hunt low over the water',
        tagline: 'Grow, then survive each day\'s crisis.',
        description: 'Pilot a time craft through six days of Earth\'s history, fill the Field Journal and survive each day\'s crisis. A free 3D game in your browser.',
    },
    {
        title: 'Linux Castle',
        route: '/g/LinuxCastle',
        cover: '/games/linux-castle-cover.webp',
        alt: 'Warm stone towers and rust-red banners frame the main gate of Linux Castle',
        tagline: 'Cross the gate. Explore the Linux kernel.',
        description: 'Cross from user space into the Linux kernel: explore a 3D castle whose halls, towers and inhabitants show how Linux works. Free in your browser.',
    },
    {
        title: 'Ascent',
        route: '/g/Ascent',
        cover: '/games/ascent-cover.webp',
        alt: 'Ascent gameplay: a copper and ivory rocket rises over a coastal launch pad in a bright column of exhaust',
        tagline: 'Build the stack. Fly it to orbit.',
        description: 'Build a rocket stage by stage, then fly it from the launch pad to orbit. A free 3D rocket game in your browser.',
    },
];
