// Swarm Harvest: geometries, materials and scene pieces.
// Shared resources live in createAssets() and are disposed with it; per-level
// pieces (asteroid voxel meshes, debris) take a tracker so they can be freed
// when the level changes.
import * as THREE from 'three';

const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

export const COLORS = {
    worker: lin(0x6fe6ff),
    scout: lin(0xc59bff),
    cargo: lin(0xffb347),
    stunned: lin(0xff4d5e),
    ore: lin(0x3df2b6),
    oreHot: lin(0xd8fff0),
    marker: lin(0x5dffb0),
};

export function createAssets() {
    const geometries = [];
    const materials = [];
    const textures = [];
    const g = (x) => (geometries.push(x), x);
    const m = (x) => (materials.push(x), x);

    // soft round dot for point sprites (sparks, markers)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const cx = cv.getContext('2d');
    const grad = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, 64, 64);
    const dotTex = new THREE.CanvasTexture(cv);
    textures.push(dotTex);

    // drone: a small dart pointing along +z
    const droneGeo = g(new THREE.ConeGeometry(0.17, 0.55, 5));
    droneGeo.rotateX(Math.PI / 2);

    const assets = {
        dotTex,
        droneGeo,
        droneMat: m(new THREE.MeshBasicMaterial({ color: 0xffffff })),
        voxelGeo: g(new THREE.BoxGeometry(1, 1, 1)),
        rockMat: m(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.05, flatShading: true })),
        oreMat: m(new THREE.MeshStandardMaterial({
            color: 0xffffff, emissive: lin(0x0c8a64), emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.2, flatShading: true,
        })),
        debrisGeo: g(new THREE.DodecahedronGeometry(1, 0)),
        debrisMat: m(new THREE.MeshStandardMaterial({ color: lin(0x8a5a48), roughness: 0.9, metalness: 0.1, flatShading: true, emissive: lin(0x2a0c06) })),
        // carrier
        hullGeo: g(new THREE.BoxGeometry(3.2, 1.6, 7.5)),
        spineGeo: g(new THREE.BoxGeometry(1.0, 0.8, 10)),
        bridgeGeo: g(new THREE.BoxGeometry(1.1, 0.6, 1.3)),
        podGeo: g(new THREE.CylinderGeometry(0.55, 0.7, 2.6, 8)),
        bayFrameGeo: g(new THREE.TorusGeometry(1.25, 0.16, 6, 4)),
        bayGlowGeo: g(new THREE.PlaneGeometry(2.2, 2.2)),
        engineGeo: g(new THREE.CircleGeometry(0.55, 16)),
        hullMat: m(new THREE.MeshStandardMaterial({ color: lin(0xb8c0cc), roughness: 0.55, metalness: 0.55, flatShading: true })),
        darkMat: m(new THREE.MeshStandardMaterial({ color: lin(0x3a4352), roughness: 0.6, metalness: 0.5, flatShading: true })),
        stripeMat: m(new THREE.MeshStandardMaterial({ color: lin(0xe0902e), roughness: 0.5, metalness: 0.3, flatShading: true })),
        windowMat: m(new THREE.MeshStandardMaterial({ color: lin(0x23384f), emissive: lin(0x3aa8e0), emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.4 })),
        bayFrameMat: m(new THREE.MeshBasicMaterial({ color: lin(0xffd27a) })),
        bayGlowMat: m(new THREE.MeshBasicMaterial({ color: lin(0x58d8ff), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
        engineMat: m(new THREE.MeshBasicMaterial({ color: lin(0x7fd0ff), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
        // focus ring around an asteroid
        ringGeo: g(new THREE.RingGeometry(0.96, 1, 64)),
        ringMat: m(new THREE.MeshBasicMaterial({ color: lin(0x5dffb0), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })),
        track: g,
        trackMaterial: m,
        dispose() {
            geometries.forEach((x) => x.dispose());
            materials.forEach((x) => x.dispose());
            textures.forEach((x) => x.dispose());
            geometries.length = 0;
            materials.length = 0;
            textures.length = 0;
        },
    };
    return assets;
}

// Stars on a big sphere round the scene (the camera orbits, so a flat
// backdrop would not do).
export function createStarSphere(a, count = 1600, radius = 320) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
        const z = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
        positions[i * 3] = r * Math.cos(t) * radius;
        positions[i * 3 + 1] = z * radius;
        positions[i * 3 + 2] = r * Math.sin(t) * radius;
        const b = 0.3 + rnd() * 0.7, tint = rnd();
        colors[i * 3] = b * (tint > 0.8 ? 1 : 0.85);
        colors[i * 3 + 1] = b * 0.9;
        colors[i * 3 + 2] = b * (tint < 0.3 ? 1 : 0.95);
    }
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = a.trackMaterial(new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, depthWrite: false }));
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
}

// Pooled additive 3D sparks (ore chips, debris hits, launches).
export function createSparks(a, max = 1200) {
    const positions = new Float32Array(max * 3);
    const colors = new Float32Array(max * 3);
    const base = new Float32Array(max * 3);
    const vel = new Float32Array(max * 3);
    const life = new Float32Array(max);
    const maxLife = new Float32Array(max);
    let cursor = 0;
    let liveCount = 0;
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = a.trackMaterial(new THREE.PointsMaterial({
        size: 5, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: a.dotTex,
    }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    const tmp = new THREE.Color();
    return {
        points,
        burst(x, y, z, count, color, speed = 4, ttl = 0.7) {
            tmp.copy(color.isColor ? color : lin(color));
            for (let n = 0; n < count; n++) {
                const i = cursor;
                cursor = (cursor + 1) % max;
                const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
                const s = speed * (0.25 + Math.random() * 0.75);
                positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
                vel[i * 3] = r * Math.cos(t) * s; vel[i * 3 + 1] = u * s; vel[i * 3 + 2] = r * Math.sin(t) * s;
                const j = 0.75 + Math.random() * 0.25;
                base[i * 3] = tmp.r * j; base[i * 3 + 1] = tmp.g * j; base[i * 3 + 2] = tmp.b * j;
                maxLife[i] = life[i] = ttl * (0.5 + Math.random() * 0.5);
            }
            liveCount = max;
        },
        update(dt) {
            if (!liveCount) return;
            let alive = 0;
            for (let i = 0; i < max; i++) {
                if (life[i] <= 0) continue;
                life[i] -= dt;
                const k = Math.max(life[i], 0) / maxLife[i];
                if (k > 0) alive++;
                positions[i * 3] += vel[i * 3] * dt;
                positions[i * 3 + 1] += vel[i * 3 + 1] * dt;
                positions[i * 3 + 2] += vel[i * 3 + 2] * dt;
                colors[i * 3] = base[i * 3] * k; colors[i * 3 + 1] = base[i * 3 + 1] * k; colors[i * 3 + 2] = base[i * 3 + 2] * k;
            }
            liveCount = alive;
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
        },
        clear() {
            life.fill(0);
            colors.fill(0);
            liveCount = 0;
            geo.attributes.color.needsUpdate = true;
        },
    };
}

// Carrier: a long hull with a lit docking bay on its +z face (the game turns
// it so the bay faces the asteroid).
export function createCarrier(a) {
    const root = new THREE.Group();
    const ship = new THREE.Group();
    root.add(ship);
    const hull = new THREE.Mesh(a.hullGeo, a.hullMat);
    ship.add(hull);
    const spine = new THREE.Mesh(a.spineGeo, a.darkMat);
    spine.position.set(0, 1.1, -0.8);
    ship.add(spine);
    const bridge = new THREE.Mesh(a.bridgeGeo, a.windowMat);
    bridge.position.set(0, 1.75, -2.6);
    ship.add(bridge);
    for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(a.podGeo, a.darkMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * 2.1, -0.2, -2.6);
        ship.add(pod);
        const flame = new THREE.Mesh(a.engineGeo, a.engineMat);
        flame.position.set(side * 2.1, -0.2, -3.95);
        flame.rotation.y = Math.PI;
        ship.add(flame);
        const stripe = new THREE.Mesh(a.voxelGeo, a.stripeMat);
        stripe.scale.set(0.08, 0.5, 5.5);
        stripe.position.set(side * 1.62, 0.2, 0);
        ship.add(stripe);
    }
    // docking bay at the bow
    const bay = new THREE.Group();
    bay.position.set(0, 0, 3.8);
    const frame = new THREE.Mesh(a.bayFrameGeo, a.bayFrameMat);
    frame.rotation.z = Math.PI / 4;
    bay.add(frame);
    const glow = new THREE.Mesh(a.bayGlowGeo, a.bayGlowMat);
    glow.position.z = -0.05;
    bay.add(glow);
    ship.add(bay);
    const light = new THREE.PointLight(0x7fd8ff, 1.2, 14, 2);
    light.position.set(0, 0, 5);
    ship.add(light);
    root.userData = { ship, bay, glow, light };
    return root;
}

// Voxel asteroid: instanced rock and ore cubes in a group whose matrix the
// game sets from the simulation each frame.
export function createAsteroidMesh(a, ast, lt) {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const mtx = new THREE.Matrix4();
    const col = new THREE.Color();
    const base = lin(0x7d6f63);
    const dark = lin(0x4f4842);
    const warm = lin(0x9a7a5e);
    const hash = (i) => {
        let h = Math.imul(i ^ 0x5bd1e995, 0x27d4eb2d);
        h ^= h >>> 15;
        return ((h >>> 0) % 1000) / 1000;
    };

    const rock = new THREE.InstancedMesh(a.voxelGeo, a.rockMat, ast.rockList.length);
    ast.rockList.forEach((v, k) => {
        const [x, y, z] = ast.coords(v);
        mtx.makeScale(0.99, 0.99, 0.99).setPosition(x - ast.ext, y - ast.ext, z - ast.ext);
        rock.setMatrixAt(k, mtx);
        const h = hash(v);
        col.copy(base).lerp(h < 0.5 ? dark : warm, Math.abs(h - 0.5) * 1.6);
        rock.setColorAt(k, col);
    });
    rock.instanceMatrix.needsUpdate = true;
    if (rock.instanceColor) rock.instanceColor.needsUpdate = true;
    group.add(rock);

    const oreMat = lt.material(a.oreMat.clone());
    const ore = new THREE.InstancedMesh(a.voxelGeo, oreMat, ast.oreList.length);
    ore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const slot = new Map();
    const phase = new Float32Array(ast.oreList.length);
    const initial = new Float32Array(ast.oreList.length);
    ast.oreList.forEach((v, k) => {
        slot.set(v, k);
        const [x, y, z] = ast.coords(v);
        mtx.makeScale(0.94, 0.94, 0.94).setPosition(x - ast.ext, y - ast.ext, z - ast.ext);
        ore.setMatrixAt(k, mtx);
        ore.setColorAt(k, COLORS.ore);
        phase[k] = hash(v * 7 + 3) * Math.PI * 2;
        initial[k] = ast.oreAmt[v];
    });
    ore.instanceMatrix.needsUpdate = true;
    ore.instanceColor.setUsage(THREE.DynamicDrawUsage);
    ore.instanceColor.needsUpdate = true;
    group.add(ore);

    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    group.userData = {
        rock, ore,
        // hide mined voxels; shrink voxels as they are mined
        sync(list) {
            for (const v of ast.removed) {
                const k = slot.get(v);
                if (k !== undefined) ore.setMatrixAt(k, hidden);
            }
            if (ast.removed.length) { ast.removed.length = 0; ore.instanceMatrix.needsUpdate = true; }
            if (list) {
                for (const v of list) {
                    const k = slot.get(v);
                    if (k === undefined || ast.type[v] !== 2) continue;
                    const [x, y, z] = ast.coords(v);
                    const s = 0.45 + 0.49 * Math.max(0, ast.oreAmt[v] / (initial[k] || 1));
                    mtx.makeScale(s, s, s).setPosition(x - ast.ext, y - ast.ext, z - ast.ext);
                    ore.setMatrixAt(k, mtx);
                }
                if (list.length) ore.instanceMatrix.needsUpdate = true;
            }
        },
        // ore glints: a slow shimmer with the odd bright sparkle
        shimmer(t) {
            const n = ast.oreList.length;
            for (let k = 0; k < n; k++) {
                const w = Math.sin(t * 1.7 + phase[k]);
                const spark = Math.max(0, Math.sin(t * 0.9 + phase[k] * 3.1)) ** 24;
                col.copy(COLORS.ore).multiplyScalar(0.75 + 0.25 * w).lerp(COLORS.oreHot, spark);
                ore.setColorAt(k, col);
            }
            ore.instanceColor.needsUpdate = true;
        },
        setMatrixFrom(sim) {
            const m = sim.m;
            group.matrix.set(
                m[0], m[1], m[2], sim.cx,
                m[3], m[4], m[5], sim.cy,
                m[6], m[7], m[8], sim.cz,
                0, 0, 0, 1,
            );
            group.matrixWorldNeedsUpdate = true;
        },
        dispose() {
            rock.dispose();
            ore.dispose();
        },
    };
    return group;
}

// Drone swarm: one instanced mesh plus short additive trails.
export function createSwarm(a, max) {
    const mesh = new THREE.InstancedMesh(a.droneGeo, a.droneMat, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, COLORS.worker);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;

    const trailPos = new Float32Array(max * 6);
    const trailCol = new Float32Array(max * 6);
    const trailGeo = a.track(new THREE.BufferGeometry());
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setDrawRange(0, 0);
    const trails = new THREE.LineSegments(trailGeo, a.trackMaterial(new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    })));
    trails.frustumCulled = false;
    return { mesh, trails, trailPos, trailCol, trailGeo, dispose() { mesh.dispose(); } };
}

export function createDebrisField(a, debris) {
    const mesh = new THREE.InstancedMesh(a.debrisGeo, a.debrisMat, Math.max(debris.length, 1));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = debris.length;
    mesh.frustumCulled = false;
    return mesh;
}

// Pulsing points where the carrier knows of ore (the swarm's shared map).
export function createMarkerPoints(a, max = 96) {
    const pos = new Float32Array(max * 3);
    const col = new Float32Array(max * 3);
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const pts = new THREE.Points(geo, a.trackMaterial(new THREE.PointsMaterial({
        size: 2.2, sizeAttenuation: true, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: a.dotTex,
    })));
    pts.frustumCulled = false;
    return { points: pts, pos, col, geo, max };
}
