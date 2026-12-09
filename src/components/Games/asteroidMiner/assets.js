// Shared geometries and materials for Asteroid Miner.
// Everything created here is tracked so the game can dispose it on teardown.
import * as THREE from 'three';

export const ROCK_SIZES = {
    large: { radius: 3.2, score: 20, speed: [2, 4], next: 'medium' },
    medium: { radius: 1.8, score: 50, speed: [3.5, 6], next: 'small' },
    small: { radius: 1.0, score: 100, speed: [5, 8.5], next: null },
};

const ROCK_COLORS = [0x8a7a6a, 0x6f6a66, 0x9a8063, 0x7d6b5a, 0x75706a];

// Hex colours are authored in sRGB; the renderer outputs sRGB, so convert
// material colours to linear to keep them from washing out.
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// Unit-radius icosahedron with vertices pushed in/out. PolyhedronGeometry is
// non-indexed, so the same displacement is applied to every copy of a corner
// (keyed by its rounded position) to keep the surface closed.
function makeRockGeometry() {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    const factors = new Map();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
        let f = factors.get(key);
        if (f === undefined) {
            f = 0.72 + Math.random() * 0.45;
            factors.set(key, f);
        }
        v.multiplyScalar(f);
        pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
}

export function createAssets() {
    const geometries = [];
    const materials = [];
    const g = (x) => (geometries.push(x), x);
    const m = (x) => (materials.push(x), x);

    const rockGeometries = [];
    for (let i = 0; i < 8; i++) rockGeometries.push(g(makeRockGeometry()));
    const rockMaterials = ROCK_COLORS.map((c) =>
        m(new THREE.MeshStandardMaterial({ color: lin(c), roughness: 0.95, metalness: 0.05, flatShading: true }))
    );

    const assets = {
        rockGeometries,
        rockMaterials,
        // ship parts
        hullGeo: g(new THREE.BoxGeometry(1.0, 1.4, 0.55)),
        noseGeo: g(new THREE.ConeGeometry(0.5, 0.75, 6)),
        podGeo: g(new THREE.BoxGeometry(0.34, 1.05, 0.42)),
        cabinGeo: g(new THREE.BoxGeometry(0.5, 0.4, 0.25)),
        flameGeo: g(new THREE.ConeGeometry(0.28, 1, 10)),
        hullMat: m(new THREE.MeshStandardMaterial({ color: lin(0xe0902e), roughness: 0.55, metalness: 0.35, flatShading: true })),
        podMat: m(new THREE.MeshStandardMaterial({ color: lin(0x4a5560), roughness: 0.6, metalness: 0.5, flatShading: true })),
        noseMat: m(new THREE.MeshStandardMaterial({ color: lin(0xd8dde2), roughness: 0.4, metalness: 0.4, flatShading: true })),
        cabinMat: m(new THREE.MeshStandardMaterial({ color: lin(0x2a6f9a), emissive: lin(0x0d3550), roughness: 0.2, metalness: 0.2 })),
        flameMat: m(new THREE.MeshBasicMaterial({ color: lin(0x6fd3ff), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })),
        // mining laser bolt
        boltGeo: g(new THREE.BoxGeometry(0.16, 0.8, 0.16)),
        boltMat: m(new THREE.MeshBasicMaterial({ color: lin(0xff5ad1) })),
        // ore crystal
        oreGeo: g(new THREE.OctahedronGeometry(0.45, 0)),
        oreMat: m(new THREE.MeshStandardMaterial({ color: lin(0x46f0c8), emissive: lin(0x1bb894), emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.1, flatShading: true })),
        oreHaloGeo: g(new THREE.CircleGeometry(0.9, 20)),
        oreHaloMat: m(new THREE.MeshBasicMaterial({ color: lin(0x1f8f78), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })),
        track: g,
        trackMaterial: m,
        dispose() {
            geometries.forEach((x) => x.dispose());
            materials.forEach((x) => x.dispose());
            geometries.length = 0;
            materials.length = 0;
        },
    };
    return assets;
}

export function createShip(a) {
    const ship = new THREE.Group();
    const body = new THREE.Group(); // rolls when turning
    ship.add(body);

    const hull = new THREE.Mesh(a.hullGeo, a.hullMat);
    body.add(hull);
    const nose = new THREE.Mesh(a.noseGeo, a.noseMat);
    nose.position.y = 1.07;
    body.add(nose);
    const cabin = new THREE.Mesh(a.cabinGeo, a.cabinMat);
    cabin.position.set(0, 0.25, 0.36);
    body.add(cabin);
    for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(a.podGeo, a.podMat);
        pod.position.set(side * 0.68, -0.15, 0);
        body.add(pod);
    }
    const flame = new THREE.Mesh(a.flameGeo, a.flameMat);
    flame.rotation.z = Math.PI; // point backwards (-y)
    flame.position.y = -1.2;
    flame.visible = false;
    body.add(flame);

    ship.userData = { body, flame };
    return ship;
}

// Starfield: points scattered on a wide plane behind the play field.
export function createStarfield(a, count = 700) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 260;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 130;
        positions[i * 3 + 2] = -30;
        const b = 0.35 + Math.random() * 0.65;
        const tint = Math.random();
        colors[i * 3] = b * (tint > 0.8 ? 1.0 : 0.85);
        colors[i * 3 + 1] = b * 0.9;
        colors[i * 3 + 2] = b * (tint < 0.3 ? 1.0 : 0.95);
    }
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = a.trackMaterial(new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true }));
    return new THREE.Points(geo, mat);
}

// Pooled additive particles for rock bursts and ship explosions.
export function createParticles(a, max = 700) {
    const positions = new Float32Array(max * 3);
    const colors = new Float32Array(max * 3);
    const base = new Float32Array(max * 3);
    const vel = new Float32Array(max * 2);
    const life = new Float32Array(max);
    const maxLife = new Float32Array(max);
    let cursor = 0;

    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = a.trackMaterial(new THREE.PointsMaterial({
        size: 3, sizeAttenuation: false, vertexColors: true,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;

    const tmp = new THREE.Color();
    return {
        points,
        burst(x, y, count, color, speed = 8, ttl = 0.8) {
            tmp.set(color);
            for (let n = 0; n < count; n++) {
                const i = cursor;
                cursor = (cursor + 1) % max;
                const ang = Math.random() * Math.PI * 2;
                const s = speed * (0.25 + Math.random() * 0.75);
                positions[i * 3] = x;
                positions[i * 3 + 1] = y;
                positions[i * 3 + 2] = 1;
                vel[i * 2] = Math.cos(ang) * s;
                vel[i * 2 + 1] = Math.sin(ang) * s;
                const jitter = 0.75 + Math.random() * 0.25;
                base[i * 3] = tmp.r * jitter;
                base[i * 3 + 1] = tmp.g * jitter;
                base[i * 3 + 2] = tmp.b * jitter;
                maxLife[i] = life[i] = ttl * (0.5 + Math.random() * 0.5);
            }
        },
        update(dt) {
            for (let i = 0; i < max; i++) {
                if (life[i] <= 0) continue;
                life[i] -= dt;
                const k = Math.max(life[i], 0) / maxLife[i];
                positions[i * 3] += vel[i * 2] * dt;
                positions[i * 3 + 1] += vel[i * 2 + 1] * dt;
                colors[i * 3] = base[i * 3] * k;
                colors[i * 3 + 1] = base[i * 3 + 1] * k;
                colors[i * 3 + 2] = base[i * 3 + 2] * k;
            }
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
        },
        clear() {
            life.fill(0);
            colors.fill(0);
            geo.attributes.color.needsUpdate = true;
        },
    };
}
