import * as THREE from 'three';
import { RADIUS, ROTATION, layoutParts, clamp } from './physics.mjs';
import { propellants } from './parts.mjs';
import { landmasses } from './earth-coast.mjs';

const ivory = 0xe6e0cd;
const dark = 0x303945;
const amber = 0xf5bc68;
// Orbit scene distances are measured in Earth radii.
const orbitMinDistance = 1.02;
const orbitMaxDistance = 48;
const orbitMaxElevation = Math.PI / 2 - 0.02;
const orbitInitialElevation = Math.atan(0.76);
const metal = (color, metalness = 0.28, roughness = 0.4) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).convertSRGBToLinear(), metalness, roughness });
const mesh = (geometry, material, parent, x = 0, y = 0, z = 0) => {
    const item = new THREE.Mesh(geometry, material);
    item.position.set(x, y, z);
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    return item;
};
const box = (parent, material, w, h, d, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, parent, x, y, z);
const lathe = (parent, material, profile, start = 0, arc = Math.PI * 2) =>
    mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 48, start, arc), material, parent);
function line(parent, points, color, opacity = 1) {
    const item = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
    parent.add(item);
    return item;
}

function dispose(object, includeTextures = false) {
    const geometries = new Set();
    const materials = new Set();
    object.traverse(child => {
        if (child.geometry) geometries.add(child.geometry);
        if (child.material) for (const material of [child.material].flat()) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) {
        if (includeTextures && material.map) material.map.dispose();
        material.dispose();
    }
}

function partShape(part, baseRadius, topRadius, selected) {
    const group = new THREE.Group();
    const { height: h, radius: r, kind } = part;
    const shell = metal(selected ? 0xffdaa3 : ivory);
    const trim = metal(part.prop ? propellants[part.prop].color : dark);
    const graphite = metal(dark, 0.52);
    const band = (y, radius, width, material) => lathe(group, material, [
        [radius * 0.98, y], [radius, y + width * 0.2], [radius, y + width * 0.8], [radius * 0.98, y + width],
    ]);
    if (kind === 'engine') {
        const bell = metal(0x495263, 0.65);
        lathe(group, bell, [[r * 0.89, 0], [r * 0.87, h * 0.12], [r * 0.64, h * 0.33],
            [r * 0.38, h * 0.56], [r * 0.35, h * 0.71], [r * 0.43, h * 0.79]]);
        lathe(group, metal(0x161721), [[0, h * 0.38], [r * 0.38, h * 0.38], [r * 0.72, h * 0.012], [r * 0.88, h * 0.012]]);
        lathe(group, trim, [[r * 0.42, h * 0.66], [r * 0.6, h * 0.77], [topRadius, h * 0.83], [topRadius, h]]);
        for (let i = 0; i < 6; i++) band(h * (0.08 + i * 0.064), r * (0.89 - i * 0.07), h * 0.026, graphite);
        for (let i = 0; i < 4; i++) {
            const pipe = new THREE.Group();
            pipe.rotation.y = i * Math.PI / 2;
            group.add(pipe);
            box(pipe, graphite, r * 0.12, h * 0.33, r * 0.13, 0, h * 0.72, r * 0.51).rotation.x = -0.54;
        }
    } else if (kind === 'fairing') {
        const profile = [[baseRadius, 0], [r, h * 0.13], [r, h * 0.58], [r * 0.98, h * 0.69], [r * 0.9, h * 0.78],
            [r * 0.73, h * 0.88], [r * 0.47, h * 0.96], [r * 0.18, h * 0.995], [0, h]];
        const glass = metal(0x889ca4, 0.45, 0.38);
        for (let i = 0; i < 2; i++) {
            const half = new THREE.Group();
            half.userData.side = i ? -1 : 1;
            group.add(half);
            lathe(half, shell, profile, i * Math.PI + 0.014, Math.PI - 0.028);
            lathe(half, graphite, profile.slice(0, 2).concat([[r * 1.012, h * 0.16]])
                .map(([radius, y]) => [radius * 1.014, y]), i * Math.PI + 0.014, Math.PI - 0.028);
            for (const z of [-r, r]) box(half, glass, r * 0.034, h * 0.42, r * 0.018, i ? -0.013 : 0.013, h * 0.37, z);
        }
    } else if (kind === 'fins') {
        const shape = new THREE.Shape();
        const root = baseRadius * 0.86;
        shape.moveTo(root, -h * 0.18);
        shape.lineTo(root + r * 0.85, -h * 0.17);
        shape.lineTo(root + r * 0.83, h * 0.09);
        shape.lineTo(root + r * 0.13, h * 0.94);
        shape.lineTo(root, h * 0.94);
        shape.closePath();
        for (let i = 0; i < 4; i++) {
            const fin = mesh(new THREE.ExtrudeGeometry(shape, { depth: r * 0.07, bevelEnabled: false }), metal(0xc17449), group);
            fin.rotation.y = Math.PI * i / 2 + Math.PI / 4;
        }
    } else if (kind === 'payload') {
        lathe(group, metal(0xc8954c, 0.58), [[0, 0], [r * 0.92, 0], [r, h * 0.1], [r, h * 0.79], [r * 0.82, h * 0.90], [0, h * 0.9]]);
        band(h * 0.16, r * 1.04, h * 0.12, graphite);
        band(h * 0.73, r * 1.04, h * 0.08, graphite);
        box(group, metal(0x99dadd), r * 0.7, h * 0.36, r * 0.04, 0, h * 0.51, r * 0.97);
        lathe(group, graphite, [[r * 0.06, h * 0.88], [r * 0.06, h], [0, h]]);
    } else if (kind === 'ring') {
        const width = Math.max(baseRadius, topRadius);
        lathe(group, graphite, [[baseRadius, 0], [width * 1.015, h * 0.25], [topRadius * 1.04, h * 0.72], [topRadius, h]]);
        for (let i = 0; i < 12; i++) {
            const a = i * Math.PI / 6;
            const rr = (baseRadius * 0.63 + topRadius * 0.37) * 1.014;
            box(group, metal(amber), 0.055, h * 0.34, 0.065, rr * Math.cos(a), h * 0.36, rr * Math.sin(a));
        }
    } else {
        const solid = kind === 'motor';
        const shoulder = Math.min(h * 0.19, r * 0.84);
        const bottom = solid ? h * 0.17 : 0;
        if (solid) lathe(group, graphite, [[r * 0.74, 0], [r * 0.37, bottom * 0.6], [r * 0.46, bottom], [r * 0.95, bottom]]);
        lathe(group, shell, [[solid ? r : baseRadius, bottom], [r * 0.987, bottom + shoulder], [r, bottom + shoulder * 1.05],
            [r, h - shoulder], [r * 0.987, h - shoulder * 0.92], [topRadius, h]]);
        const stripe = Math.min((h - bottom) * 0.13, r * 0.62);
        band(h * 0.63, r * 1.012, stripe, trim);
        band(h * 0.63 + stripe + 0.035, r * 1.009, Math.min(stripe * 0.27, 0.08), trim);
        for (const fraction of [0.3, 0.51, 0.81]) {
            if (h * fraction < bottom + shoulder || h * fraction > h - shoulder) continue;
            band(h * fraction, r * 1.005, 0.017, graphite);
        }
        for (let i = 0; i < 3; i++) {
            const panel = new THREE.Group();
            panel.rotation.y = i * Math.PI * 2 / 3;
            group.add(panel);
            box(panel, graphite, r * 0.1, h * 0.15, r * 0.035, 0, h * 0.42, r);
            box(panel, trim, r * 0.115, h * 0.024, r * 0.05, 0, h * 0.47, r);
        }
    }
    return group;
}

function rocket(parts, selected = -1, followingEngine = null) {
    const group = new THREE.Group();
    const { entries, height } = layoutParts(parts);
    const stackBody = part => !['fins', 'payload'].includes(part.kind);
    const shapes = entries.map(({ part, y }, i) => {
        const below = parts.slice(0, i).reverse().find(stackBody);
        const above = parts.slice(i + 1).find(stackBody);
        const baseRadius = below && below.kind !== 'ring' ? Math.min(below.radius, part.radius) : part.radius;
        let topRadius = above && above.kind !== 'ring' ? Math.min(above.radius, part.radius) : part.radius * 0.91;
        if (part.kind === 'engine' && above) topRadius = Math.min(part.radius * 1.22, above.radius);
        const shape = partShape(part, part.kind === 'fins' || part.kind === 'ring' ? below?.radius || part.radius : baseRadius,
            part.kind === 'ring' ? above?.radius || part.radius : topRadius, i === selected);
        if (part.kind === 'ring') {
            const upperEngine = above || followingEngine;
            if (upperEngine?.kind === 'engine') {
                const base = below?.radius || part.radius;
                const top = Math.max(upperEngine.radius * 1.08, base * 0.74);
                const collar = part.height;
                const edge = collar + upperEngine.height * 0.85;
                lathe(shape, metal(selected === i ? 0xc18a61 : 0x717e80, 0.51), [
                    [base, collar * 0.42], [base * 1.008, collar], [top, edge - 0.07], [top * 0.985, edge],
                ]);
                lathe(shape, metal(0x303b48), [
                    [base * 1.014, collar * 0.89], [base * 1.014, collar + 0.062], [base, collar + 0.09],
                ]);
            }
        }
        shape.position.y = y;
        group.add(shape);
        return shape;
    });
    return { group, height: Math.max(2, height), shapes };
}

function seededRandom(seed) {
    let s = seed;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function makePad(parent) {
    const pad = new THREE.Group();
    parent.add(pad);
    const concrete = metal(0x515a66, 0.08, 0.88);
    const tar = metal(0x252c37, 0.1, 0.88);
    const steel = metal(0x617785, 0.64);
    const painted = metal(0xb77750, 0.32);
    const yellow = metal(0xeab463, 0.22);
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffc477 });
    const deck = mesh(new THREE.CylinderGeometry(8.8, 9.5, 0.75, 8), concrete, pad, 0, -0.52);
    deck.rotation.y = Math.PI / 8;
    mesh(new THREE.CylinderGeometry(4, 4.4, 0.29, 40), tar, pad, 0, -0.12);
    const rim = mesh(new THREE.RingGeometry(3.91, 4.02, 64), yellow, pad, 0, 0.031);
    rim.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        box(pad, lamp, 0.15, 0.055, 0.15, Math.cos(a) * 5.4, -0.117, Math.sin(a) * 5.4);
    }
    for (const side of [-1, 1]) {
        box(pad, concrete, 1.65, 0.38, 24, side * 5.7, -0.67, 6);
        for (let i = 0; i < 10; i++) box(pad, yellow, 0.065, 0.018, 0.48, side * 5.7, -0.466, i * 1.45 + 3);
    }
    const tower = new THREE.Group();
    tower.position.set(-5.75, -0.15, -3.5);
    pad.add(tower);
    for (const x of [-0.86, 0.86]) {
        for (const z of [-0.86, 0.86]) box(tower, steel, 0.15, 22.9, 0.15, x, 11.44, z);
        for (let i = 0; i < 8; i++) {
            const y = i * 2.87;
            box(tower, painted, 2, 0.09, 2, 0, y, 0);
            for (const z of [-0.85, 0.85]) {
                box(tower, steel, 0.08, 3.35, 0.09, 0, y + 1.435, z).rotation.z = (i % 2 ? -1 : 1) * 0.54;
            }
            if (i % 2) box(tower, lamp, 0.24, 0.14, 0.24, x, y + 0.22, 0.96);
        }
    }
    for (let i = 0; i < 4; i++) {
        box(tower, painted, 3.5, 0.18, 0.65, 2.15, 4.4 + i * 4.8, 0);
        box(tower, steel, 2.6, 0.10, 0.10, 1.95, 4.4 + i * 4.8 - 0.64, 0).rotation.z = 0.52;
    }
    const clamps = new THREE.Group();
    pad.add(clamps);
    const arms = [];
    for (let i = 0; i < 3; i++) {
        const mount = new THREE.Group();
        mount.rotation.y = i * Math.PI * 2 / 3;
        clamps.add(mount);
        const base = new THREE.Group();
        mount.add(base);
        box(base, steel, 0.46, 0.36, 0.48, 0, 0.18, 0);
        const arm = new THREE.Group();
        arm.position.y = 0.34;
        base.add(arm);
        box(arm, yellow, 0.26, 0.19, 0.60, 0, 0, -0.23);
        arms.push({ base, arm });
    }
    return { pad, arms };
}

function makeCoast(parent) {
    const coast = new THREE.Group();
    parent.add(coast);
    const water = new THREE.ShaderMaterial({
        vertexShader: `varying vec3 surface; void main() {
            surface = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * viewMatrix * vec4(surface, 1.0);
        }`,
        fragmentShader: `varying vec3 surface;
            void main() {
                vec2 p = surface.xz;
                vec3 direction = normalize(surface - cameraPosition);
                float glint = pow(max(dot(direction, normalize(vec3(-0.58, 0.0, -0.81))), 0.0), 30.0);
                float wave = sin(p.x*0.51+p.y*1.55) * sin(p.x*0.16-p.y*0.43);
                float ripples = (0.5 + 0.5 * wave) * exp(-length(p-cameraPosition.xz)/680.0);
                float haze = smoothstep(250.0, 3500.0, length(p-cameraPosition.xz));
                vec3 color = mix(vec3(0.10,0.19,0.28) + ripples*0.054, vec3(0.40,0.47,0.53), haze);
                gl_FragColor = vec4(color + glint*(0.1 + ripples)*vec3(0.54,0.35,0.21),1.0);
            }`,
    });
    const ocean = mesh(new THREE.PlaneGeometry(9000, 9000), water, coast, 0, -5);
    ocean.rotation.x = -Math.PI / 2;
    ocean.castShadow = ocean.receiveShadow = false;

    const terrain = new THREE.PlaneGeometry(3700, 3500, 180, 170);
    terrain.rotateX(-Math.PI / 2);
    terrain.translate(-425, 0, -120);
    const position = terrain.attributes.position;
    const colors = [];
    const shale = new THREE.Color(0x3a4650);
    const dune = new THREE.Color(0x697270);
    const rock = new THREE.Color(0x4c5562);
    const sand = new THREE.Color(0xa69979);
    const rand = seededRandom(98);
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        const z = position.getZ(i);
        const coastline = 290 + 82 * Math.sin(x / 210) + 91 * Math.cos(x / 380) - x * 0.31;
        const inland = coastline - z;
        const noise = 0.5 + 0.2 * Math.sin(x / 97 + z / 112) + 0.18 * Math.sin(z / 56 - x / 69) + 0.12 * rand();
        const ridge = Math.exp(-(((z + 830 + 125 * Math.sin(x / 132)) / 475) ** 2));
        const hills = ridge * (19 + 112 * noise + 68 * Math.max(0, Math.sin(x / 275))) +
            11 * noise + 5 * Math.sin(x / 132 + z / 83);
        const level = clamp((Math.hypot(x, z) - 65) / 175, 0, 1);
        const elevation = Math.min((inland - 14) * 0.20, -0.82 + level * hills);
        position.setY(i, elevation);
        const color = shale.clone().lerp(dune, clamp((noise - 0.25) * 1.3, 0, 1));
        color.lerp(rock, clamp(ridge * 0.88, 0, 1));
        color.lerp(sand, 0.9 * (1 - clamp(inland / 116, 0, 1)));
        color.convertSRGBToLinear();
        colors.push(color.r, color.g, color.b);
    }
    terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    terrain.computeVertexNormals();
    const beach = mesh(terrain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), coast);
    beach.castShadow = false;
    // Nearby paving gives the pad a crisp edge against the coastal landscape.
    const apron = mesh(new THREE.PlaneGeometry(81, 108), metal(0x363e47, 0.04, 0.9), coast, 0, -0.8, 9);
    apron.rotation.x = -Math.PI / 2;
    for (const x of [-10, 10]) {
        for (let z = -10; z < 41; z += 7) box(coast, metal(0xa1845a), 0.065, 0.018, 2.8, x, -0.788, z);
    }
    return coast;
}

function makeHangar(parent) {
    const floor = mesh(new THREE.PlaneGeometry(250, 250), metal(0x242c38, 0.24, 0.75), parent, 0, -0.36);
    floor.rotation.x = -Math.PI / 2;
    const platform = mesh(new THREE.CylinderGeometry(5.15, 5.45, 0.37, 64), metal(0x465362, 0.5), parent, 0, -0.19);
    platform.receiveShadow = true;
    const grid = new THREE.GridHelper(230, 92, 0x3a525d, 0x283b49);
    grid.position.y = -0.348;
    parent.add(grid);
    for (const radius of [5.12, 5.65, 7.75]) {
        const points = Array.from({ length: 129 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 64) * radius,
            radius === 5.12 ? 0.006 : -0.343, Math.sin(i * Math.PI / 64) * radius));
        line(parent, points, radius === 5.12 ? amber : 0xc58859, 0.58);
    }
    const architecture = metal(0x3b4758, 0.35, 0.73);
    const tube = new THREE.MeshBasicMaterial({ color: 0xf6be7c });
    for (const z of [-37, 37]) {
        for (let i = -4; i <= 4; i++) {
            box(parent, architecture, 0.7, 38, 0.87, i * 10, 18.7, z);
            box(parent, tube, 0.072, 15, 0.076, i * 10 + 0.38, 7.5, z + (z < 0 ? 0.46 : -0.46));
        }
        box(parent, architecture, 90, 0.78, 0.9, 0, 22.7, z);
        box(parent, architecture, 90, 0.78, 0.9, 0, 33.7, z);
    }
    for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16;
        const dash = box(parent, tube, i % 4 ? 0.03 : 0.07, 0.015, i % 4 ? 0.28 : 0.64, Math.sin(a) * 6.3, -0.34, Math.cos(a) * 6.3);
        dash.rotation.y = a;
    }
}

function makeSky(parent) {
    const material = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: { altitude: { value: 0 } },
        vertexShader: `varying vec3 direction; void main() { direction = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
            varying vec3 direction; uniform float altitude;
            float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
            float grain(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                vec2 u = f*f*(3.0-2.0*f);
                return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),
                           mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);
            }
            void main() {
                vec3 d = normalize(direction);
                float y = max(d.y, 0.0);
                float sun = pow(max(dot(d, normalize(vec3(-0.66, 0.17, -0.72))), 0.0), 7.0);
                vec3 sky = mix(vec3(0.42, 0.48, 0.58), vec3(0.058, 0.13, 0.24), smoothstep(0.0, 0.64, y));
                sky += vec3(0.45, 0.26, 0.15) * sun;
                float darken = exp(-altitude / 21000.0);
                vec3 color = mix(vec3(0.018, 0.029, 0.053), sky, darken);
                if (altitude > 6800.0) {
                    float r = 6378137.0 / (6378137.0 + altitude);
                    float edge = -sqrt(1.0-r*r);
                    float distance = d.y - edge;
                    float feather = exp(-abs(distance)*115.0);
                    float depth = smoothstep(0.0, 0.25, -distance);
                    vec2 q = vec2(atan(d.x,d.z),d.y)*vec2(31.0,67.0);
                    float cloud = 0.56*grain(q*0.5) + 0.29*grain(q*1.16) + 0.15*grain(q*2.3);
                    vec3 ocean = mix(vec3(0.12,0.27,0.44), vec3(0.055,0.14,0.25),depth);
                    ocean += vec3(0.22,0.26,0.28)*smoothstep(0.49,0.74,cloud)*depth*0.58;
                    color = mix(ocean, color, smoothstep(-0.003,0.005,distance));
                    color += vec3(0.15,0.36,0.55)*feather*0.76;
                }
                gl_FragColor = vec4(color, 1.0);
            }`,
    });
    const dome = mesh(new THREE.SphereGeometry(3500, 32, 20), material, parent);
    dome.castShadow = dome.receiveShadow = false;
    return dome;
}

function makeStars(parent, radius, count) {
    const rand = seededRandom(135);
    const positions = [];
    const colors = [];
    for (let i = 0; i < count; i++) {
        const a = rand() * Math.PI * 2;
        const y = 2 * rand() - 1;
        const r = Math.sqrt(1 - y * y) * radius;
        positions.push(r * Math.cos(a), y * radius, r * Math.sin(a));
        const strength = 0.24 + rand() ** 3 * 0.64;
        colors.push(strength * 0.83, strength * 0.91, strength);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, size: 1.65, sizeAttenuation: false, transparent: true, opacity: 0.66 }));
    parent.add(stars);
    return stars;
}

function globeTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, '#273f61');
    ocean.addColorStop(0.35, '#163e68');
    ocean.addColorStop(0.55, '#184d76');
    ocean.addColorStop(1, '#293e60');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);
    const land = ctx.createLinearGradient(0, 0, 0, h);
    for (const [p, color] of [[0, '#bbcbd0'], [0.15, '#a9bdbe'], [0.24, '#598481'], [0.36, '#8c9d77'],
        [0.42, '#b2a075'], [0.51, '#488d7d'], [0.69, '#8b9e7d'], [0.85, '#8caaa7'], [1, '#dce6dd']]) land.addColorStop(p, color);
    ctx.beginPath();
    for (const polygon of landmasses) {
        polygon.forEach(([lon, lat], i) => ctx[i ? 'lineTo' : 'moveTo']((lon + 180) / 360 * w, (90 - lat) / 180 * h));
        ctx.closePath();
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#499eae';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = land;
    ctx.fill();
    const rand = seededRandom(143);
    for (let i = 0; i < 24000; i++) {
        ctx.fillStyle = rand() > 0.45 ? '#e4faff0c' : '#09263f15';
        ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand());
    }
    for (let belt = 0; belt < 18; belt++) {
        const x = rand() * w;
        const y = 50 + rand() * (h - 100);
        const span = 25 + rand() * 130;
        for (let j = 0; j < 115; j++) {
            const u = rand() * 2 - 1;
            const cx = (x + u * span + w) % w;
            const cy = y + 18 * Math.sin(u * 2.4 + belt) + (rand() - 0.5) * 17;
            const r = 8 + rand() * 17;
            const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            haze.addColorStop(0, '#edf7ff13');
            haze.addColorStop(1, '#d7efff00');
            ctx.fillStyle = haze;
            // Translucent broken cloud ribbons.
            ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 8;
    return texture;
}

function makeOrbitScene() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x081120);
    makeStars(scene, 100, 2200);
    const globe = mesh(new THREE.SphereGeometry(1, 96, 64),
        new THREE.MeshStandardMaterial({ map: globeTexture(), roughness: 1, metalness: 0 }), scene);
    globe.rotation.x = Math.PI / 2;
    const glow = new THREE.ShaderMaterial({
        transparent: true, side: THREE.FrontSide, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `varying vec3 n; varying vec3 v; void main() { float a = pow(1.0 - max(dot(normalize(n),normalize(v)), 0.0), 3.4); gl_FragColor = vec4(0.16, 0.57, 1.0, a * 0.70); }`,
    });
    mesh(new THREE.SphereGeometry(1.035, 72, 48), glow, scene);
    for (const radius of [1.16, 1.49, 2, 2.75, 4, 6.6]) {
        const points = Array.from({ length: 181 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 90) * radius,
            Math.sin(i * Math.PI / 90) * radius, -0.012));
        line(scene, points, 0x587890, 0.23);
    }
    for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        line(scene, [new THREE.Vector3(Math.cos(a) * 1.035, Math.sin(a) * 1.035, 0),
            new THREE.Vector3(Math.cos(a) * 7, Math.sin(a) * 7, 0)], 0x587890, 0.14);
    }
    const sun = new THREE.DirectionalLight(0xffebd0, 1.3);
    sun.position.set(-4, 3, 5);
    scene.add(sun, new THREE.HemisphereLight(0x8eb9ff, 0x586186, 0.24));
    const pathGeometry = new THREE.BufferGeometry();
    const pathPoints = new Float32Array(361 * 3);
    pathGeometry.setAttribute('position', new THREE.BufferAttribute(pathPoints, 3));
    const path = new THREE.Line(pathGeometry, new THREE.LineBasicMaterial({ color: 0xf8c16e }));
    path.frustumCulled = false;
    scene.add(path);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xffe6a6 });
    const marker = mesh(new THREE.SphereGeometry(0.024, 14, 10), markerMaterial, scene);
    const ape = mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf1b45f }), scene);
    const pee = mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: 0x75dee0 }), scene);
    return { scene, globe, path, pathPoints, marker, ape, pee };
}

function drawOrbit(orbit, flight, distance) {
    const { globe, path, pathPoints, marker, ape, pee } = orbit;
    const t = flight.telemetry;
    const facing = Math.atan2(t.ey, t.ex);
    const apoRadius = (t.apoapsis + RADIUS) / RADIUS;
    const periRadius = (t.periapsis + RADIUS) / RADIUS;
    globe.rotation.order = 'ZXY';
    globe.rotation.z = flight.time * ROTATION - 0.35;
    marker.position.set(flight.x / RADIUS, flight.y / RADIUS, 0);
    let count = 0;
    const samples = t.p > 1e-3 ? 361 : 0;
    path.geometry.setDrawRange(0, samples);
    for (let i = 0; i < samples; i++) {
        const limit = t.eccentricity >= 1 ? Math.acos(-1 / t.eccentricity) - 0.001 : Math.PI;
        const theta = (i / 180 - 1) * limit;
        const rr = Math.min(15, t.p / (1 + t.eccentricity * Math.cos(theta)) / RADIUS);
        pathPoints[count++] = Math.cos(facing + theta) * rr;
        pathPoints[count++] = Math.sin(facing + theta) * rr;
        pathPoints[count++] = 0.003;
    }
    path.geometry.attributes.position.needsUpdate = true;
    ape.visible = Number.isFinite(apoRadius) && apoRadius > 1 && apoRadius < 15;
    pee.visible = periRadius > 1;
    if (ape.visible) ape.position.set(-Math.cos(facing) * apoRadius, -Math.sin(facing) * apoRadius, 0.005);
    if (pee.visible) pee.position.set(Math.cos(facing) * periRadius, Math.sin(facing) * periRadius, 0.005);
    for (const body of [marker, ape, pee]) body.scale.setScalar(Math.min(4, distance / 4.12));
}

function makeExhaust() {
    const root = new THREE.Group();
    const gradient = (hot, opacity) => new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { time: { value: 0 }, hot: { value: hot }, opacity: { value: opacity } },
        vertexShader: `varying vec2 uv0; void main() { uv0 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 uv0; uniform float time; uniform float hot; uniform float opacity;
        void main() {
            float top = uv0.y;
            float diamonds = 0.69 + 0.31 * pow(abs(sin(top * 29.0 + time * 33.0)), 3.0);
            vec3 yellow = mix(vec3(1.0, 0.29, 0.09), vec3(1.0, 0.89, 0.60), pow(top, 2.1));
            vec3 blue = mix(vec3(0.22, 0.20, 1.0), vec3(0.74, 0.83, 1.0), pow(top, 2.1));
            gl_FragColor = vec4(mix(blue, yellow, hot), pow(top, 1.1) * diamonds * opacity);
        }`,
    });
    lathe(root, gradient(0.66, 0.44), [[0, -6.5], [0.53, -5], [0.82, -3.4], [0.69, -2.1], [0.42, -0.45], [0.38, 0.04]]);
    lathe(root, gradient(0.94, 0.67), [[0, -4.55], [0.27, -3.7], [0.37, -2.2], [0.32, -1.2], [0.31, 0.04]]);
    lathe(root, gradient(0.56, 0.52), [[0, -2.35], [0.21, -1.15], [0.32, 0.04]]);
    for (const child of root.children) child.castShadow = child.receiveShadow = false;
    const light = new THREE.PointLight(0xf79755, 2.6, 16, 2);
    light.position.y = -1.4;
    root.add(light);
    return root;
}

function makeSmoke(parent) {
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = spriteCanvas.height = 64;
    const ctx = spriteCanvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, '#ffffffae');
    g.addColorStop(0.48, '#f5e3d26e');
    g.addColorStop(1, '#80766200');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(spriteCanvas);
    const rand = seededRandom(52);
    return Array.from({ length: 66 }, () => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xb7acac, depthWrite: false, transparent: true }));
        parent.add(sprite);
        const angle = rand() * Math.PI * 2;
        return { sprite, a: angle, offset: rand(), spread: 3 + rand() * 13, rise: rand() * 4.9 };
    });
}

export function createScene(host) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.91;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x101724);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.09, 14000);
    const orbitCamera = new THREE.PerspectiveCamera(37, 1, 0.005, 240);
    const cameraTarget = new THREE.Vector3();
    const local = new THREE.Scene();
    const hangar = new THREE.Group();
    const range = new THREE.Group();
    const objects = new THREE.Group();
    const debris = new THREE.Group();
    local.add(hangar, range, objects, debris);
    makeHangar(hangar);
    const coast = makeCoast(range);
    const { pad, arms } = makePad(range);
    const sky = makeSky(range);
    const stars = makeStars(range, 2900, 1300);
    const smoke = makeSmoke(range);
    const plume = makeExhaust();
    const orbit = makeOrbitScene();
    const ambient = new THREE.HemisphereLight(0xadc6ed, 0x777185, 0.79);
    const key = new THREE.DirectionalLight(0xffe5c8, 1.76);
    key.position.set(13, 29, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, far: 100 });
    key.shadow.bias = -0.00055;
    key.shadow.normalBias = 0.04;
    const rim = new THREE.DirectionalLight(0x80beff, 0.86);
    rim.position.set(-19, 9, -7);
    local.add(ambient, key, key.target, rim);
    const fog = new THREE.FogExp2(0x192333, 0.024);
    local.fog = fog;

    let model = null;
    let modelKey = '';
    let seenFlight = null;
    let eventIndex = 0;
    const pose = { yaw: 0, tilt: 0, logDistance: 0 };
    const goal = { ...pose };
    let orbitFit = 1;
    let resetPending = false;
    let dimensions = [1, 1];
    const pointers = new Map();
    let renderedMode = '';
    let lastFrame = '';
    const chunks = [];

    function clearModel() {
        if (model) {
            model.group.remove(plume);
            objects.remove(model.group);
            dispose(model.group);
            model = null;
        }
    }

    function windDownDebris() {
        for (const chunk of chunks) {
            debris.remove(chunk.group);
            dispose(chunk.group);
        }
        chunks.length = 0;
    }

    function updateEvents(flight) {
        while (eventIndex < flight.events.length) {
            const event = flight.events[eventIndex++];
            if (flight.time - event.time > 12) continue;
            let fragments = [];
            if (event.type === 'stage') {
                const stages = flight.vehicle.stages;
                const body = rocket(stages[event.stage].parts.filter(part => part.kind !== 'fairing'),
                    -1, stages[event.stage + 1].engines[0]);
                fragments = [{ group: body.group, dx: -1.6, dy: -2.8, spin: -0.38, at: -body.height, spent: true }];
            } else if (event.type === 'fairing') {
                const fairing = flight.vehicle.fairing;
                if (fairing) {
                    const oldShape = model?.shapes.find((shape, i) => model.parts[i] === fairing);
                    const at = oldShape?.position.y ?? flight.stack.height;
                    const level = partShape(fairing, fairing.radius * 0.79, 0, false);
                    fragments = level.children.slice().map(group => ({
                        group, dx: group.userData.side * 2.4, dy: 1, spin: -0.65 * group.userData.side, at,
                    }));
                }
            }
            for (const fragment of fragments) {
                debris.add(fragment.group);
                chunks.push({ ...fragment, time: event.time });
            }
        }
    }

    function clearPointers() {
        for (const id of pointers.keys()) {
            if (host.hasPointerCapture(id)) host.releasePointerCapture(id);
        }
        pointers.clear();
    }

    function draw({ mode, design, selected, flight, cover = false, elapsed }) {
        const width = host.clientWidth;
        const height = host.clientHeight;
        if (!width || !height) return;
        if (width !== dimensions[0] || height !== dimensions[1]) {
            dimensions = [width, height];
            renderer.setSize(width, height, false);
            for (const cam of [camera, orbitCamera]) {
                cam.aspect = width / height;
                cam.updateProjectionMatrix();
            }
        }
        if (mode !== renderedMode || resetPending) {
            if (mode !== renderedMode) clearPointers();
            renderedMode = mode;
            resetPending = false;
            goal.yaw = goal.logDistance = 0;
            goal.tilt = mode === 'orbit' ? orbitInitialElevation : 0;
            Object.assign(pose, goal);
            if (mode === 'orbit' && flight) {
                // Fit the current orbit on entry/reset. Telemetry must not move the camera during a gesture.
                const apoRadius = 1 + flight.telemetry.apoapsis / RADIUS;
                const scale = Number.isFinite(apoRadius) ? Math.min(8, apoRadius) * 1.07 : 3.36;
                orbitFit = Math.min(orbitMaxDistance, Math.max(1.3, scale) * Math.max(1, height / width) * 3.52);
            }
        }
        if (seenFlight !== flight) {
            seenFlight = flight;
            eventIndex = 0;
            lastFrame = '';
            windDownDebris();
        }
        const blend = 1 - Math.exp(-elapsed * 18);
        for (const axis of Object.keys(pose)) {
            const remaining = goal[axis] - pose[axis];
            pose[axis] = Math.abs(remaining) < 0.0001 ? goal[axis] : pose[axis] + remaining * blend;
        }
        const { yaw: angle, tilt, logDistance } = pose;
        const stillKey = [mode, width, height, angle, tilt, logDistance, orbitFit, cover, selected,
            flight?.time, flight?.stage, flight?.fairing, flight?.status, design.parts.map(part => part.id + part.mass).join(',')].join('|');
        if (stillKey === lastFrame) return;
        lastFrame = stillKey;
        if (mode === 'orbit' && flight) {
            const distance = clamp(orbitFit * Math.exp(logDistance), orbitMinDistance, orbitMaxDistance);
            const horizontal = distance * Math.cos(tilt);
            orbitCamera.position.set(horizontal * Math.sin(angle), distance * Math.sin(tilt), horizontal * Math.cos(angle));
            cameraTarget.set(0, 0, 0);
            orbitCamera.lookAt(cameraTarget);
            drawOrbit(orbit, flight, distance);
            renderer.render(orbit.scene, orbitCamera);
            return;
        }
        const builder = mode === 'builder' || !flight;
        const parts = builder ? design.parts : flight.stack.entries.map(entry => entry.part);
        if (!builder) updateEvents(flight);
        const signature = parts.map(part => part.id + ':' + part.mass).join('/') + (builder ? 'builder' + selected : 'flight');
        if (modelKey !== signature) {
            clearModel();
            modelKey = signature;
            model = rocket(parts, builder ? selected : -1);
            model.parts = parts;
            model.group.add(plume);
            objects.add(model.group);
        }
        hangar.visible = builder;
        range.visible = !builder;
        local.background = new THREE.Color(builder ? 0x111929 : 0x223b56);
        sky.visible = !builder;
        local.fog = builder ? fog : null;
        const altitude = builder ? 0 : flight.telemetry.altitude;
        const heightOnPad = Math.max(0, Math.min(1250, altitude));
        coast.visible = altitude < 6800;
        pad.visible = altitude < 2100;
        if (!builder && pad.visible) {
            for (const { base, arm } of arms) {
                if (!flight.released) base.position.z = (parts[0]?.radius || 1) + 0.42;
                arm.rotation.x = flight.released ? Math.PI / 2 : 0;
            }
        }
        const sideTravel = builder ? 0 : clamp(altitude * Math.sin(flight.pitch) * 0.21, -230, 230);
        const yaw = (builder ? 0.61 : 0.76) + angle;
        const spent = !builder && chunks.find(chunk => chunk.spent && flight.time - chunk.time < 5.8);
        const subjectHeight = spent ? model.height + Math.abs(spent.at) * 0.94 : model.height;
        const targetY = spent ? (model.height + spent.at) * 0.45 - (flight.time - spent.time) * 1.22
            : model.height * (builder ? 0.49 : cover ? 0.35 : 0.40);
        const fit = Math.max(builder ? 10 : 14, subjectHeight * (builder ? 1.61 : 1.84)) *
            Math.max(1, 0.83 * height / width) * Math.exp(logDistance);
        const departure = builder ? 0 : Math.min(0.82, Math.abs(flight.pitch) * 0.63);
        const distance = fit * (cover ? 1.28 : !builder && altitude < 50 ? 1.12 : 1);
        const altitudePitch = !builder ? 0.15 * clamp(altitude / 120, 0, 1) : 0;
        const cameraY = (builder ? 0.31 : cover ? 0.30 : 0.21) + tilt + altitudePitch;
        camera.position.set(sideTravel + Math.sin(yaw) * distance, heightOnPad + (targetY * 0.61) + distance * cameraY, Math.cos(yaw) * distance);
        cameraTarget.set(sideTravel + departure * model.height * 0.33, heightOnPad + targetY * Math.cos(departure), 0);
        camera.lookAt(cameraTarget);
        objects.position.set(sideTravel, heightOnPad, 0);
        model.group.rotation.set(0, builder ? 0.24 : 0, builder ? 0 : -flight.pitch);
        model.group.visible = builder || flight.status !== 'failed' || !/impact|breakup|tumble|buckling/i.test(flight.phase);
        const thrust = builder ? 0 : flight.thrust;
        plume.visible = thrust > 0 && (flight.status === 'flying' || flight.status === 'countdown');
        if (plume.visible) {
            const expansion = 1 + 1.76 * (1 - Math.exp(-altitude / 18500));
            const strength = flight.status === 'countdown' ? clamp(1 - flight.countdown, 0.05, 1) : clamp(flight.throttle, 0.24, 1);
            const radius = parts[0]?.radius || 1;
            const plumeTime = flight.time - flight.countdown;
            const pulse = 1 + Math.sin(plumeTime * 82) * 0.067;
            const length = flight.status === 'countdown' ? 1.6 * strength : 0.9 + 0.7 * strength;
            plume.scale.set(radius * expansion * pulse, radius * length * pulse, radius * expansion * pulse);
            for (const child of plume.children) if (child.material) child.material.uniforms.time.value = plumeTime;
        }
        key.position.set(sideTravel + 13, heightOnPad + 29, 14);
        key.target.position.set(sideTravel, heightOnPad + targetY * 0.3, 0);
        key.castShadow = builder || altitude < 220;
        rim.intensity = builder ? 1.22 : 0.68;
        ambient.intensity = builder ? 0.80 : 0.68;
        sky.material.uniforms.altitude.value = altitude;
        sky.position.copy(camera.position);
        stars.position.copy(camera.position);
        stars.visible = !builder && altitude > 22000;
        stars.material.opacity = 0.75 * clamp((altitude - 22000) / 64000, 0, 1);
        if (!builder) {
            for (const entry of smoke) {
                const { sprite, a, offset, spread, rise } = entry;
                const t = flight.time;
                const age = t * 0.52 - offset;
                const u = age - Math.floor(age);
                sprite.visible = altitude < 520 && age > 0 && flight.cleared;
                if (!sprite.visible) continue;
                const source = u * spread;
                sprite.position.set(Math.cos(a) * source + u * 4, Math.max(0.42, u * rise), Math.sin(a) * source);
                sprite.scale.setScalar(1.2 + u * 6.2);
                sprite.material.opacity = (1 - u) * clamp((480 - altitude) / 200, 0, 1) * 0.51;
            }
            debris.position.copy(objects.position);
            for (const chunk of chunks) {
                const age = flight.time - chunk.time;
                chunk.group.visible = age < 12;
                chunk.group.position.set((chunk.at || 0) * Math.sin(flight.pitch) + chunk.dx * age,
                    (chunk.at || 0) * Math.cos(flight.pitch) + chunk.dy * age - 0.62 * age ** 2, chunk.dx * age * 0.58);
                chunk.group.rotation.set(age * chunk.spin * 0.35, age * 0.12, -flight.pitch + age * chunk.spin);
            }
        }
        renderer.render(local, camera);
    }

    function down(event) {
        if (pointers.size && (pointers.size >= 2 || event.pointerType !== 'touch' ||
            pointers.values().next().value.type !== 'touch')) return;
        event.preventDefault();
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
        host.setPointerCapture(event.pointerId);
    }
    function move(event) {
        const pointer = pointers.get(event.pointerId);
        if (!pointer) return;
        const x = event.clientX;
        const y = event.clientY;
        if (pointers.size === 2) {
            const other = [...pointers.values()].find(point => point !== pointer);
            const before = Math.hypot(pointer.x - other.x, pointer.y - other.y);
            const after = Math.hypot(x - other.x, y - other.y);
            if (before > 0 && after > 0) zoomBy(Math.log(before / after));
        } else {
            goal.yaw -= (x - pointer.x) * 0.009;
            const tilt = goal.tilt + (y - pointer.y) * 0.005;
            goal.tilt = renderedMode === 'orbit' ? clamp(tilt, -orbitMaxElevation, orbitMaxElevation) : clamp(tilt, -0.62, 0.73);
        }
        pointer.x = x;
        pointer.y = y;
    }
    const end = event => pointers.delete(event.pointerId);
    const preventMenu = event => event.preventDefault();
    function zoomBy(amount) {
        const orbitView = renderedMode === 'orbit';
        const min = orbitView ? orbitMinDistance / orbitFit : 1 / 2.6;
        const max = orbitView ? orbitMaxDistance / orbitFit : 1 / 0.61;
        goal.logDistance = clamp(goal.logDistance + amount, Math.log(min), Math.log(max));
    }
    function wheel(event) {
        event.preventDefault();
        const pixels = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1;
        zoomBy(event.deltaY * pixels * 0.0011);
    }
    host.addEventListener('pointerdown', down);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    host.addEventListener('lostpointercapture', end);
    host.addEventListener('contextmenu', preventMenu);
    host.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('blur', clearPointers);

    return { draw, resetView() { resetPending = true; }, cameraState() {
        const active = renderedMode === 'orbit' ? orbitCamera : camera;
        const offset = active.position.clone().sub(cameraTarget);
        return {
            mode: renderedMode,
            yaw: Math.atan2(offset.x, offset.z),
            elevation: Math.atan2(offset.y, Math.hypot(offset.x, offset.z)),
            distance: offset.length(),
            target: cameraTarget.toArray(),
        };
    }, dispose() {
        clearPointers();
        window.removeEventListener('blur', clearPointers);
        host.removeEventListener('pointerdown', down);
        host.removeEventListener('pointermove', move);
        host.removeEventListener('pointerup', end);
        host.removeEventListener('pointercancel', end);
        host.removeEventListener('lostpointercapture', end);
        host.removeEventListener('contextmenu', preventMenu);
        host.removeEventListener('wheel', wheel);
        clearModel();
        windDownDebris();
        dispose(plume);
        dispose(local, true);
        dispose(orbit.scene, true);
        key.shadow.map?.dispose();
        renderer.dispose();
        renderer.domElement.remove();
    } };
}
