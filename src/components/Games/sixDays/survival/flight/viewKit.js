// Six Days, days 3 to 6: the shared parts of their views (three.js).
//   Geometry: small builders (tubes, leaves, rocks) merged into one
//   geometry with vertex colours, so a tree or an animal is one draw.
//   Plants: tree and shrub geometries for each era, drawn as instanced
//   forests that sway in the wind (landMaterial).
//   Animals: a body lofted along a spine with fins, flippers, wings or legs
//   and its parts (bodyGeometry); one instanced mesh per species with a
//   per-animal phase, so bodies undulate, wings flap and legs swing in the
//   vertex shader (createSpecies).
//   Rivers: water ribbons along the logic's rivers, with a flood surge.
//   Looks: a full look from a few colours (landLook), a live blend between
//   the looks of a day's acts (lookDirector).
//   Ocean: plumes, blooms and dead water as patches on the sea (landOcean).
// Everything here is lit by the scene's lights and environment (standard
// materials), fogged, and darkened by the water column under the sea.
import * as THREE from 'three';
import { lin, NOISE_GLSL } from './gfx.js';
import { mixLook } from './view1.js';
import { riverPoint } from './landWorld.js';

export const raw = (hex) => new THREE.Color(hex);
export const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ---------- geometry helpers ----------
const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E3 = new THREE.Euler(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3();
// a non-indexed geometry with position, normal, color and the animal
// attributes (sp: place along the spine, lw: limb weight, lp: limb phase)
function prep(g, color, extra = {}) {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    const cnt = n.attributes.position.count;
    if (!n.attributes.normal) n.computeVertexNormals();
    if (!n.attributes.color) {
        const c = new Float32Array(cnt * 3), col = color instanceof THREE.Color ? color : new THREE.Color(color ?? 0xffffff);
        for (let i = 0; i < cnt; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
        n.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    for (const k of ['sp', 'lw', 'lp']) if (!n.attributes[k]) n.setAttribute(k, new THREE.BufferAttribute(new Float32Array(cnt).fill(extra[k] ?? 0), 1));
    n.deleteAttribute('uv');
    return n;
}
// move a geometry: { p: [x, y, z], r: [rx, ry, rz] (XYZ euler), s: number | [sx, sy, sz] }
export function xf(g, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
    E3.set(r[0], r[1], r[2], 'YXZ');
    Q4.setFromEuler(E3);
    M4.compose(V3.set(p[0], p[1], p[2]), Q4, typeof s === 'number' ? S3.set(s, s, s) : S3.set(s[0], s[1], s[2]));
    g.applyMatrix4(M4);
    return g;
}
export function merge(list) {
    // every part gets the full attribute set first, so a plain three.js
    // geometry (a ring, a plane) can be merged with the built parts
    const parts = list.filter(Boolean).map((g) => prep(g));
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const out = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) {
        const arr = new Float32Array(n * 3);
        let o = 0;
        for (const g of parts) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
        out.setAttribute(k, new THREE.BufferAttribute(arr, 3));
    }
    for (const k of ['sp', 'lw', 'lp']) {
        const arr = new Float32Array(n);
        let o = 0;
        for (const g of parts) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
        out.setAttribute(k, new THREE.BufferAttribute(arr, 1));
    }
    parts.forEach((g) => g.dispose());
    out.computeBoundingSphere();
    return out;
}
// the vertex colours are written as sRGB hex; the renderer works in linear
// light, so each finished geometry is converted once before drawing
export function linearize(g) {
    if (g.userData.linear) return g;
    const c = g.attributes.color, col = new THREE.Color();
    for (let i = 0; i < c.count; i++) { col.setRGB(c.getX(i), c.getY(i), c.getZ(i)).convertSRGBToLinear(); c.setXYZ(i, col.r, col.g, col.b); }
    g.userData.linear = true;
    return g;
}
// shade a geometry's vertex colours: fn(color, x, y, z, nx, ny, nz)
export function shade(g, fn) {
    const p = g.attributes.position, nr = g.attributes.normal, c = g.attributes.color, col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        col.setRGB(c.getX(i), c.getY(i), c.getZ(i));
        fn(col, p.getX(i), p.getY(i), p.getZ(i), nr.getX(i), nr.getY(i), nr.getZ(i));
        c.setXYZ(i, col.r, col.g, col.b);
    }
    return g;
}
// a tapered tube through points [[x, y, z], ...] with radii [r, ...]
export function tube(pts, radii, seg = 6, color = 0xffffff, attrs = null) {
    const rings = pts.length;
    const pos = [], col = [], idx = [];
    const t = new THREE.Vector3(), nA = new THREE.Vector3(), bA = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < rings; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(rings - 1, i + 1)];
        t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const ref = Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up;
        nA.crossVectors(t, ref).normalize(); bA.crossVectors(t, nA).normalize();
        for (let k = 0; k < seg; k++) {
            const an = (k / seg) * Math.PI * 2, r = radii[i];
            pos.push(pts[i][0] + (nA.x * Math.cos(an) + bA.x * Math.sin(an)) * r, pts[i][1] + (nA.y * Math.cos(an) + bA.y * Math.sin(an)) * r, pts[i][2] + (nA.z * Math.cos(an) + bA.z * Math.sin(an)) * r);
        }
    }
    for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) {
        const a = i * seg + k, b = i * seg + (k + 1) % seg, c = a + seg, d = b + seg;
        idx.push(a, c, b, b, c, d);
    }
    // a cap at the tip
    const tip = pos.length / 3;
    const L = pts[rings - 1];
    pos.push(L[0], L[1], L[2]);
    for (let k = 0; k < seg; k++) idx.push((rings - 1) * seg + k, tip, (rings - 1) * seg + (k + 1) % seg);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const out = prep(g, color);
    if (attrs) setAttrs(out, attrs);
    return out;
}
// per-vertex animal attributes from a function of the vertex
function setAttrs(g, fn) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const v = fn(p.getX(i), p.getY(i), p.getZ(i));
        if (v.sp != null) g.attributes.sp.setX(i, v.sp);
        if (v.lw != null) g.attributes.lw.setX(i, v.lw);
        if (v.lp != null) g.attributes.lp.setX(i, v.lp);
    }
    return g;
}
// a leaf or frond: a strip along +x, width profile w(t), bent down by droop
export function leaf(len, wid, color, { segs = 4, droop = 0.25, shape = (t) => Math.sin(Math.PI * Math.min(1, t * 1.15)), curl = 0 } = {}) {
    const pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
        const t = i / segs, x = t * len, y = -droop * len * t * t, w = wid * shape(t) * 0.5;
        pos.push(x, y + curl * w, -w, x, y + curl * w, w);
        if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return prep(g, color);
}
export function blob(r, color, detail = 1, jitter = 0.15, seed = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + jitter * Math.sin(x * 7.1 + seed) * Math.sin(y * 6.3 + seed * 2) * Math.sin(z * 5.7 + seed * 3) * 2;
        p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return prep(g, color);
}
export function cone(r, h, seg, color, open = false) {
    const g = new THREE.ConeGeometry(r, h, seg, 1, open);
    g.translate(0, h / 2, 0);
    return prep(g, color);
}
// a vertical gradient and some noise on the colours
function tint(g, lo, hi, noise = 0.12, seed = 1) {
    const L = new THREE.Color(lo), H = new THREE.Color(hi);
    let y0 = Infinity, y1 = -Infinity;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
    return shade(g, (c, x, y, z) => {
        const t = (y - y0) / Math.max(1e-3, y1 - y0);
        c.multiply(new THREE.Color().copy(L).lerp(H, t));
        const n = 1 + noise * Math.sin(x * 13.1 + seed) * Math.cos(z * 11.7 - seed) ;
        c.multiplyScalar(n);
    });
}

// ---------- plants (height about 1, base at the origin) ----------
export const PLANTS = {
    // Archaeopteris: a straight woody trunk, tiers of flat fern-like branches
    archaeopteris(rng) {
        const parts = [tube([[0, 0, 0], [0, 0.5, 0], [0, 1, 0]], [0.034, 0.022, 0.008], 6, 0x5b4632)];
        const tiers = 6;
        for (let k = 0; k < tiers; k++) {
            const y = 0.3 + (k / (tiers - 1)) * 0.68, L = 0.07 + 0.34 * (1 - k / tiers);
            for (let b = 0; b < 4; b++) {
                const an = b * 1.5708 + k * 0.7 + rng() * 0.4;
                const f = leaf(L, 0.11 * (0.7 + 0.3 * (1 - k / tiers)), k % 2 ? 0x2f5a26 : 0x3a6a2c, { segs: 4, droop: 0.3 });
                parts.push(xf(f, { p: [0, y, 0], r: [0, an, 0.12] }));
            }
        }
        return tint(merge(parts), 0xb8c0a8, 0xffffff, 0.1, rng() * 9);
    },
    // a cladoxylopsid (Wattieza): a pole of a trunk, a crown of branchlets
    wattieza(rng) {
        const parts = [
            tube([[0, 0, 0], [0, 0.04, 0], [0, 0.5, 0], [0, 0.86, 0]], [0.07, 0.048, 0.04, 0.034], 7, 0x6a5a40),
        ];
        for (let b = 0; b < 11; b++) {
            const an = (b / 11) * 6.283 + rng() * 0.3, up = 0.55 + rng() * 0.5;
            const f = leaf(0.26 + rng() * 0.08, 0.035, 0x6d7d3a, { segs: 4, droop: -0.2 + 0.7 * rng(), shape: (t) => 1 - t * 0.7 });
            parts.push(xf(f, { p: [0, 0.84, 0], r: [0, an, up] }));
        }
        return tint(merge(parts), 0xa8a890, 0xffffff, 0.12, rng() * 9);
    },
    // an early seed plant (seed fern, Elkinsia): low fronds with seed cupules
    seedFern(rng) {
        const parts = [];
        for (let b = 0; b < 7; b++) {
            const an = (b / 7) * 6.283 + rng() * 0.5;
            parts.push(xf(leaf(0.55, 0.18, 0x4f7a32, { segs: 4, droop: 0.4 }), { p: [0, 0.05, 0], r: [0, an, 0.9 + rng() * 0.3] }));
        }
        for (let s = 0; s < 6; s++) {
            const an = rng() * 6.283, d = 0.12 + rng() * 0.2;
            parts.push(xf(blob(0.04, 0xd8c050, 0, 0.1), { p: [Math.cos(an) * d, 0.45 + rng() * 0.2, Math.sin(an) * d] }));
        }
        return tint(merge(parts), 0xa0b090, 0xffffff, 0.1, rng() * 9);
    },
    // Lepidodendron (scale tree): a tall diamond-barked trunk, forked crown, grassy leaves
    lepidodendron(rng) {
        const parts = [tube([[0, 0, 0], [0, 0.05, 0], [0, 0.6, 0], [0, 0.8, 0]], [0.06, 0.04, 0.034, 0.03], 7, 0x4e5a3a)];
        const fork = (x, y, z, an, el, len, depth) => {
            const x2 = x + Math.cos(an) * Math.cos(el) * len, y2 = y + Math.sin(el) * len, z2 = z + Math.sin(an) * Math.cos(el) * len;
            parts.push(tube([[x, y, z], [x2, y2, z2]], [0.02 * (depth + 1) / 3, 0.012 * (depth + 1) / 3], 5, 0x4e5a3a));
            if (depth > 0) { fork(x2, y2, z2, an + 0.6, el - 0.1, len * 0.75, depth - 1); fork(x2, y2, z2, an - 0.6, el - 0.1, len * 0.75, depth - 1); } else {
                for (let k = 0; k < 4; k++) parts.push(xf(leaf(0.09, 0.02, 0x5f8a30, { segs: 2, droop: -0.3 }), { p: [x2, y2, z2], r: [0, k * 1.57 + an, 0.6] }));
            }
        };
        for (let b = 0; b < 2; b++) fork(0, 0.8, 0, b * 3.14 + rng(), 0.7, 0.12, 2);
        return tint(merge(parts), 0x9aa890, 0xffffff, 0.1, rng() * 9);
    },
    // Calamites: a jointed stem with whorls of needle leaves
    calamites(rng) {
        const parts = [tube([[0, 0, 0], [0, 1, 0]], [0.03, 0.012], 6, 0x6b7a40)];
        for (let k = 1; k < 9; k++) {
            const y = k / 9;
            for (let b = 0; b < 6; b++) parts.push(xf(leaf(0.1 * (1.2 - y * 0.6), 0.012, 0x5a8a32, { segs: 2, droop: 0.2 }), { p: [0, y, 0], r: [0, b * 1.047 + k, -0.4] }));
        }
        return tint(merge(parts), 0xb0b090, 0xffffff, 0.1, rng() * 9);
    },
    // Glossopteris: a deciduous tree with tongue-shaped leaves (colour per instance by season)
    glossopteris(rng) {
        const parts = [tube([[0, 0, 0], [0, 0.45, 0], [0.04, 0.8, 0]], [0.04, 0.026, 0.012], 6, 0x5a4a3a)];
        for (let b = 0; b < 5; b++) {
            const an = b * 1.256 + rng() * 0.4;
            const x = Math.cos(an) * 0.22, z = Math.sin(an) * 0.22;
            parts.push(tube([[0, 0.45 + b * 0.05, 0], [x, 0.7 + b * 0.04, z]], [0.012, 0.006], 4, 0x5a4a3a));
            for (let k = 0; k < 7; k++) parts.push(xf(leaf(0.13, 0.05, 0xffffff, { segs: 3, droop: 0.4, shape: (t) => Math.sin(Math.PI * Math.min(1, t * 1.05)) * (0.4 + 0.6 * t) }), { p: [x * (0.5 + k * 0.08), 0.62 + b * 0.04 + k * 0.02, z * (0.5 + k * 0.08)], r: [0, rng() * 6.28, 0.3 + rng() * 0.5] }));
        }
        return tint(merge(parts), 0xb0b0a0, 0xffffff, 0.08, rng() * 9);
    },
    // a conifer (araucarian-like): tiers of drooping branches round a trunk
    conifer(rng) {
        const parts = [tube([[0, 0, 0], [0, 1, 0]], [0.03, 0.006], 6, 0x5a4030)];
        for (let k = 0; k < 9; k++) {
            const y = 0.25 + k * 0.085, L = 0.32 * (1 - k / 9) + 0.04;
            for (let b = 0; b < 5; b++) parts.push(xf(leaf(L, 0.07, k % 2 ? 0x2c4a2a : 0x34552e, { segs: 3, droop: 0.35 }), { p: [0, y, 0], r: [0, b * 1.256 + k * 0.6, 0.05] }));
        }
        return tint(merge(parts), 0xa8b0a0, 0xffffff, 0.08, rng() * 9);
    },
    // a cycad / palm-like crown on a short trunk
    cycad(rng) {
        const parts = [tube([[0, 0, 0], [0, 0.5, 0]], [0.08, 0.06], 7, 0x6a5a3a)];
        for (let b = 0; b < 12; b++) parts.push(xf(leaf(0.55, 0.12, 0x3f6a2a, { segs: 5, droop: 0.45 }), { p: [0, 0.5, 0], r: [0, b * 0.523 + rng() * 0.3, 0.7 + rng() * 0.4] }));
        return tint(merge(parts), 0xa8b098, 0xffffff, 0.1, rng() * 9);
    },
    // a broadleaf tree (flowering plants, Cenozoic): a rounded crown of leaf clumps
    broadleaf(rng) {
        const parts = [tube([[0, 0, 0], [0, 0.4, 0], [0.03, 0.62, 0]], [0.04, 0.03, 0.02], 6, 0x4f4030)];
        for (let k = 0; k < 7; k++) {
            const an = rng() * 6.283, d = rng() * 0.22;
            parts.push(xf(blob(0.17 + rng() * 0.08, 0x3d6a2c, 1, 0.22, k), { p: [Math.cos(an) * d, 0.62 + rng() * 0.25, Math.sin(an) * d], s: [1, 0.75, 1] }));
        }
        return tint(merge(parts), 0x90a080, 0xffffff, 0.12, rng() * 9);
    },
    // a tuft of grass (Miocene grasslands, the mammoth steppe)
    grass(rng) {
        const parts = [];
        for (let b = 0; b < 7; b++) parts.push(xf(leaf(0.9 + rng() * 0.3, 0.06, 0xffffff, { segs: 3, droop: 0.25 + rng() * 0.3, shape: (t) => 1 - t }), { r: [0, rng() * 6.283, 1.25 + rng() * 0.25] }));
        return tint(merge(parts), 0x80806a, 0xffffff, 0.1, rng() * 9);
    },
    // a shrub (dwarf willow, sage on the steppe)
    shrub(rng) {
        const parts = [];
        for (let k = 0; k < 5; k++) parts.push(xf(blob(0.3, 0xffffff, 1, 0.25, k + rng() * 5), { p: [(rng() - 0.5) * 0.4, 0.22 + rng() * 0.12, (rng() - 0.5) * 0.4], s: [1, 0.7, 1] }));
        return tint(merge(parts), 0x9a9a90, 0xffffff, 0.15, rng() * 9);
    },
    // a boulder
    rock(rng) { return blob(0.5, 0xffffff, 1, 0.22, rng() * 9); },
};

// a forest material: standard lighting, wind sway, the water column
export function landMaterial(a, shared, { sway = 0, rough = 0.88, side = THREE.DoubleSide, emissive = 0, flat = false } = {}) {
    const u = { uSway: { value: sway } };
    const m = a.trackMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, side, flatShading: flat, envMapIntensity: 0.4 }));
    if (emissive) { m.emissive = new THREE.Color(emissive); }
    m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u, { uTime: shared.uTime, uWaterColL: shared.uWaterCol });
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime, uSway; varying vec3 vWPosL;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vec4 wp4 = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                wp4 = instanceMatrix * wp4;
                #endif
                wp4 = modelMatrix * wp4;
                float hh = max(position.y, 0.0);
                float ph = uTime * 1.3 + wp4.x * 0.07 + wp4.z * 0.05;
                transformed.x += (sin(ph) + 0.4 * sin(ph * 2.7)) * hh * hh * uSway;
                transformed.z += cos(ph * 0.8) * hh * hh * uSway * 0.6;
                vWPosL = wp4.xyz;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uWaterColL; varying vec3 vWPosL;')
            .replace('#include <output_fragment>', `
                outgoingLight = mix(uWaterColL, outgoingLight, exp(-max(0.0, -vWPosL.y) * 0.16));
                #include <output_fragment>`);
    };
    m.userData.u = u;
    return m;
}

// an instanced set of one geometry: items [{ x, y, z, yaw, s, sy, color }]
export function instances(a, geo, mat, items) {
    linearize(geo);
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    const col = new THREE.Color();
    items.forEach((it, i) => {
        E3.set(it.tilt || 0, it.yaw || 0, it.roll || 0, 'YXZ');
        Q4.setFromEuler(E3);
        M4.compose(V3.set(it.x, it.y, it.z), Q4, S3.set(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sx || 1)));
        mesh.setMatrixAt(i, M4);
        mesh.setColorAt(i, col.set(it.color ?? 0xffffff).convertSRGBToLinear());
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    a.track(geo);
    return mesh;
}
// points on the land that pass test(x, h, z, slope) -> weight 0..1
export function scatter(world, rng, n, test, { tries = n * 30, rmax = world.radius - 10, gap = 0 } = {}) {
    const out = [];
    const grid = gap > 0 ? new Map() : null;
    const key = (x, z) => `${Math.floor(x / gap)},${Math.floor(z / gap)}`;
    for (let i = 0; i < tries && out.length < n; i++) {
        const an = rng() * Math.PI * 2, d = Math.sqrt(rng()) * rmax;
        const x = Math.cos(an) * d, z = Math.sin(an) * d;
        const h = world.height(x, z);
        const sl = Math.abs(world.height(x + 2, z) - world.height(x - 2, z)) + Math.abs(world.height(x, z + 2) - world.height(x, z - 2));
        const w = test(x, h, z, sl);
        if (!(w > 0) || rng() > w) continue;
        if (grid) {
            const k = key(x, z);
            if (grid.has(k)) continue;
            grid.set(k, 1);
        }
        out.push({ x, y: h, z });
    }
    return out;
}

// ---------- animals ----------
// A body lofted along a spine from the nose (z < 0, sp = 0) to the tail
// (z > 0, sp = 1); it faces -z like the craft. spec:
//   len, prof: [[sp, radius, width k, height k, y offset], ...], top, belly
//   colours, stripes, eyes, parts: extra geometries in body space, each
//   with its attributes (fins, flippers, wings, legs, tusks, horns).
export function bodyGeometry(spec) {
    const { len, prof } = spec;
    const N = spec.rings || 16, M = spec.around || 10;
    const at = (sp) => {
        for (let i = 1; i < prof.length; i++) if (sp <= prof[i][0]) {
            const a = prof[i - 1], b = prof[i], t = (sp - a[0]) / Math.max(1e-6, b[0] - a[0]), s = t * t * (3 - 2 * t);
            return a.map((v, k) => v + (b[k] - v) * s);
        }
        return prof[prof.length - 1];
    };
    const pos = [], idx = [], sps = [];
    for (let i = 0; i <= N; i++) {
        const sp = i / N, [, r, wk, hk, yo] = at(sp);
        const z = -len / 2 + sp * len;
        for (let k = 0; k < M; k++) {
            const an = (k / M) * Math.PI * 2;
            pos.push(Math.cos(an) * r * wk, yo + Math.sin(an) * r * hk, z);
            sps.push(sp);
        }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) {
        const a = i * M + k, b = i * M + (k + 1) % M, c = a + M, d = b + M;
        idx.push(a, b, c, b, d, c);
    }
    // caps
    const nose = pos.length / 3; pos.push(0, at(0)[4], -len / 2 - at(0)[1] * 0.6); sps.push(0);
    const tail = pos.length / 3; pos.push(0, at(1)[4], len / 2 + at(1)[1] * 0.6); sps.push(1);
    for (let k = 0; k < M; k++) { idx.push(nose, (k + 1) % M, k); idx.push(tail, N * M + k, N * M + (k + 1) % M); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('sp', new THREE.Float32BufferAttribute(sps, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const body = prep(g, 0xffffff);
    const top = new THREE.Color(spec.top), belly = new THREE.Color(spec.belly ?? spec.top);
    shade(body, (c, x, y, z, nx, ny) => {
        const sp = (z + len / 2) / len;
        c.copy(belly).lerp(top, smooth(ny * 1.6 + 0.5));
        if (spec.stripes) c.multiplyScalar(1 - spec.stripes * smooth(Math.sin(sp * spec.stripeN + Math.sin(x * 3)) * 2) * smooth(ny + 0.3));
        if (spec.spots) c.multiplyScalar(1 - spec.spots * smooth((Math.sin(x * 9.1 + z * 4.3) * Math.sin(z * 7.7 - y * 5.1) - 0.5) * 5));
        if (spec.mottle) c.multiplyScalar(1 + spec.mottle * (Math.sin(x * 17.3 + z * 11.1) * Math.sin(y * 13.7 - z * 9.3)));
    });
    const parts = [body];
    if (spec.eyes) {
        const [sp, side, up, r] = spec.eyes;
        const [, rr, wk] = at(sp);
        for (const s of [-1, 1]) parts.push(setAttrs(xf(blob(r, 0x111111, 1, 0), { p: [s * rr * wk * side, at(sp)[4] + rr * up, -len / 2 + sp * len] }), () => ({ sp })));
    }
    for (const p of spec.parts || []) parts.push(p);
    return merge(parts);
}
// a fin or flipper in body space: from (x, y, z) outward on one side
export function finPart({ x = 0, y = 0, z = 0, len, wid, color, side = 1, yaw = 0.5, roll = 0, droop = 0.1, sp, limb = 1, lp = 0, shape, vertical = false }) {
    const f = leaf(len, wid, color, { segs: 4, droop, shape });
    // the leaf lies in x (out) and z (width); turn it out to the side and back
    xf(f, { r: [vertical ? Math.PI / 2 : 0, side > 0 ? -yaw : Math.PI + yaw, side > 0 ? roll : -roll] });
    xf(f, { p: [x, y, z] });
    return setAttrs(f, (vx, vy, vz) => ({ sp, lw: Math.hypot(vx - x, vz - z, vy - y) * limb * (side > 0 ? 1 : 1), lp }));
}
// a leg in body space: hip at (x, y, z), foot at the ground (y = foot)
export function legPart({ x, y, z, foot = 0, r = 0.12, color, sp, lp = 0, knee = 0.12, hoof = null }) {
    const kz = z + knee * (y - foot);
    const g = tube([[x, y, z], [x, (y + foot) * 0.5, kz], [x, foot + r * 0.6, z]], [r, r * 0.75, r * 0.6], 6, color);
    const parts = [g];
    if (hoof) parts.push(xf(cone(r * 0.75, r * 1.2, 6, hoof), { p: [x, foot, z] }));
    const out = merge(parts);
    return setAttrs(out, (vx, vy) => ({ sp, lw: Math.max(0, y - vy), lp }));
}
// a curved horn, tusk, neck or trunk: a tube through points, one sp
export function hornPart(pts, radii, color, sp, sway = 0, lp = 0) {
    const g = tube(pts, radii, 6, color);
    const [x0, y0, z0] = pts[0];
    return setAttrs(g, (x, y, z) => ({ sp, lw: Math.hypot(x - x0, y - y0, z - z0) * sway, lp }));
}

// One species: an instanced mesh of a body geometry with a per-animal
// animation phase. Motion (all in the vertex shader):
//   swim: the body undulates side to side, more toward the tail
//   flap: limb vertices move up and down (wings, flippers, fins)
//   walk: limb vertices swing forward and back (legs)
// set(i, x, y, z, yaw, s, gait (0 still .. 1 full), pitch)
export function createSpecies(a, shared, geo, count, { swim = 0, flap = 0, walk = 0, rate = 2, rough = 0.75, sheen = 0 } = {}) {
    linearize(geo);
    const anim = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { anim[i * 3] = Math.random() * 6.283; anim[i * 3 + 1] = rate * (0.85 + Math.random() * 0.3); anim[i * 3 + 2] = 1; }
    geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(anim, 3));
    const u = { uSwim: { value: swim }, uFlap: { value: flap }, uWalk: { value: walk }, uLen: { value: geo.boundingSphere ? geo.boundingSphere.radius * 2 : 2 } };
    const m = a.trackMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 + sheen }));
    m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u, { uTime: shared.uTime, uWaterColL: shared.uWaterCol });
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float sp, lw, lp; attribute vec3 iAnim; uniform float uTime, uSwim, uFlap, uWalk, uLen; varying vec3 vWPosL;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float ph = uTime * iAnim.y + iAnim.x, gait = iAnim.z;
                float wv = sin(ph - sp * 5.0) * pow(sp, 1.5) * uLen * 0.09 * uSwim * (0.3 + 0.7 * gait);
                transformed.x += wv;
                transformed.y += uFlap * sin(ph + lp) * lw * (0.25 + 0.75 * gait);
                transformed.z += uWalk * sin(ph + lp) * lw * 0.6 * gait;
                transformed.y += uWalk * max(0.0, cos(ph + lp)) * min(lw, 0.3) * 0.25 * gait;
                vec4 wp4 = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                wp4 = instanceMatrix * wp4;
                #endif
                vWPosL = (modelMatrix * wp4).xyz;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uWaterColL; varying vec3 vWPosL;')
            .replace('#include <output_fragment>', `
                outgoingLight = mix(uWaterColL, outgoingLight, exp(-max(0.0, -vWPosL.y) * 0.13));
                #include <output_fragment>`);
    };
    const mesh = new THREE.InstancedMesh(a.track(geo), m, count);
    mesh.frustumCulled = false;
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, hide);
    return {
        mesh, u,
        set(i, x, y, z, yaw, s = 1, gait = 1, pitch = 0, roll = 0) {
            E3.set(pitch, -yaw, roll, 'YXZ');
            Q4.setFromEuler(E3);
            M4.compose(V3.set(x, y, z), Q4, S3.set(s, s, s));
            mesh.setMatrixAt(i, M4);
            anim[i * 3 + 2] = gait;
        },
        hide(i) { mesh.setMatrixAt(i, hide); },
        commit() { mesh.instanceMatrix.needsUpdate = true; geo.attributes.iAnim.needsUpdate = true; },
    };
}

// ---------- rivers ----------
// A water ribbon along each river of a land world (landWorld.js), a little
// above its bed. A flood (uFlood: the surge front as a river fraction on
// river uFloodR) raises and widens the water behind the front, turns it
// brown and churns a foam band at the front.
export function createRivers(a, world, shared, { clear = 0x3a6a78, mud = 0x7a5a38 } = {}) {
    const u = { uFlood: { value: -1 }, uFloodR: { value: 0 }, uMud: { value: lin(mud) }, uClear: { value: lin(clear) }, uMudK: { value: 0 } };
    const group = new THREE.Group();
    const mat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.88, envMapIntensity: 1 }));
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u, { uTime: shared.uTime });
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float rt, side, rid, slope; uniform float uFlood, uFloodR; varying float vRt, vSide, vSurge, vSlope, vRid;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float on = (abs(rid - uFloodR) < 0.5 && uFlood > 0.0) ? 1.0 : 0.0;
                float behind = on * smoothstep(uFlood + 0.01, uFlood - 0.02, rt) * smoothstep(uFlood - 0.55, uFlood - 0.25, rt);
                transformed.y += behind * 1.4;
                transformed.xz += normal.xz * 0.0;
                vSurge = behind; vRt = rt; vSide = side; vSlope = slope; vRid = rid;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                uniform float uTime, uFlood, uFloodR, uMudK; uniform vec3 uMud, uClear; varying float vRt, vSide, vSurge, vSlope, vRid;
                ${NOISE_GLSL}`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                float flow = vRt * 260.0 - uTime * (2.0 + vSlope * 6.0);
                float streak = smoothstep(0.55, 0.95, vn(vec2(flow * 0.6, vSide * 3.0 + vRid * 7.0)));
                vec3 w = mix(uClear, uMud, clamp(uMudK + vSurge, 0.0, 1.0));
                float white = streak * (0.12 + vSlope * 0.9) + smoothstep(0.2, 1.0, vSlope) * 0.6;
                float on = (abs(vRid - uFloodR) < 0.5 && uFlood > 0.0) ? 1.0 : 0.0;
                float front = on * exp(-(((vRt - uFlood) * 90.0) * ((vRt - uFlood) * 90.0))) * (0.6 + 0.4 * vn(vec2(vSide * 5.0, uTime * 3.0)));
                diffuseColor.rgb = mix(w, vec3(0.92, 0.9, 0.84), clamp(white + front, 0.0, 1.0));
                diffuseColor.a *= mix(0.88, 1.0, max(vSurge, clamp(white, 0.0, 1.0)));`);
    };
    world.rivers.forEach((r, ri) => {
        const pts = [];
        const n = 220;
        for (let i = 0; i <= n; i++) pts.push(riverPoint(r, i / n));
        const pos = [], rt = [], side = [], rid = [], slope = [], idx = [];
        for (let i = 0; i <= n; i++) {
            const p = pts[i], q = pts[Math.min(n, i + 1)], o = pts[Math.max(0, i - 1)];
            const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1;
            const nx = -dz / L, nz = dx / L;
            const y = Math.max(p.bed + 0.35, 0.05);
            const sl = Math.min(1, Math.max(0, (o.bed - q.bed) / Math.max(0.5, Math.hypot(q.x - o.x, q.z - o.z)) * 1.2));
            const w = p.w * 0.62 + 0.3;
            for (const s of [-1, 1]) {
                pos.push(p.x + nx * w * s, y, p.z + nz * w * s);
                rt.push(i / n); side.push(s); rid.push(ri); slope.push(sl);
            }
            if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('rt', new THREE.Float32BufferAttribute(rt, 1));
        g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
        g.setAttribute('rid', new THREE.Float32BufferAttribute(rid, 1));
        g.setAttribute('slope', new THREE.Float32BufferAttribute(slope, 1));
        g.setIndex(idx);
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(a.track(g), mat);
        mesh.renderOrder = 1;
        group.add(mesh);
    });
    return { group, u };
}

// ---------- looks ----------
// a full look from a few colours: sky (top, horizon), sun (elevation,
// azimuth, colour, strength), haze (fog colour, density), water (deep,
// shallow), land light (hemisphere ground), clouds (cover)
export function landLook(o) {
    const el = o.sunEl ?? 0.75, az = o.sunAz ?? 0.8;
    const sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const top = raw(o.top), hor = raw(o.hor), fog = raw(o.fog ?? o.hor);
    const sunCol = lin(o.sun ?? 0xfff4e4);
    return {
        sunDir, sunCol, sunK: o.sunK ?? 1, sunDisk: o.disk ?? 1, diskCol: raw(o.diskCol ?? 0xffffff), halo: o.halo ?? 0.25, band: 0,
        skyTop: top, skyHor: hor, skyLow: raw(o.low ?? o.fog ?? o.hor),
        cloud: raw(o.cloud ?? 0x8e98a6), cloudLit: raw(o.cloudLit ?? 0xf4f6fa), cover: o.cover ?? 0.4,
        fogColor: fog, fogDensity: o.density ?? 0.0032, underFog: lin(o.underFog ?? 0x0f3a44),
        deep: raw(o.deep ?? 0x1d4a6a), shallow: raw(o.shallow ?? 0x3f8f98), foam: lin(0xeef4f6), amb: o.amb ?? 0.32, waveAmp: o.waves ?? 1.0, under: lin(o.under ?? 0x174a52),
        waterFog: lin(o.waterFog ?? 0x15404a), lifeAmb: 0.55, lifeSun: 0.85, ventGlow: 0,
        hemiSky: lin(o.hemiSky ?? o.top), hemiGround: lin(o.ground ?? 0x4a4030), hemiK: o.hemiK ?? 0.9, keyCol: lin(o.key ?? o.sun ?? 0xfff4e4), keyK: o.keyK ?? 2.1,
        shadow: 0.4, ash: 0, lava: 0, exposure: o.exposure ?? 0.95, beacon: 0.45, highFog: 0.4, vfGain: 0.15,
        env: { top: lin(o.top), horizon: lin(o.hor), bottom: lin(o.ground ?? 0x34302a), spots: [
            { dir: [sunDir.x, sunDir.y, sunDir.z], color: lin(0xfffaf0), size: 0.07, power: 10 * (o.sunK ?? 1) },
            { dir: [-0.6, 0.5, 0.4], color: lin(0x8890c0), size: 0.35, power: 0 }] },
    };
}
// the live look: eases toward the look of the current act or phase; a time
// jump changes it at once (under the flash). looks: { [phase]: look }, and
// an optional era fallback: { era0, era1 }.
export function lookDirector(sim, looks, rate = 0.35) {
    const pick = () => looks[sim.phase] || looks[`era${sim.era}`] || looks.era0;
    let from = pick(), to = from, k = 1;
    const look = mixLook({ envVersion: 0 }, from, from, 0);
    let lastEra = sim.era;
    return {
        look,
        update(dt) {
            const want = pick();
            if (sim.era !== lastEra) { lastEra = sim.era; from = want; to = want; k = 1; mixLook(look, to, to, 0); look.envVersion++; return true; }
            if (want !== to) { from = mixLook({}, look, look, 0); to = want; k = 0; }
            if (k < 1) {
                k = Math.min(1, k + dt * rate);
                mixLook(look, from, to, smooth(k));
                if (Math.floor(k * 6) !== Math.floor((k - dt * rate) * 6)) look.envVersion++;
                return true;
            }
            return false;
        },
    };
}

// ---------- the sea: plumes, blooms, dead water ----------
// up to 4 coloured patches (x, z, r, k) and a "dead water" reach from up to
// 3 river mouths (radius uDeadR)
export function landOcean() {
    const uniforms = {
        uPatch: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) },
        uPatchC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
        uMouth: { value: [0, 1, 2].map(() => new THREE.Vector2(9999, 9999)) },
        uDeadR: { value: 0 }, uDeadC: { value: new THREE.Color(0x2a2236) },
    };
    const decl = /* glsl */ `
        uniform vec4 uPatch[4]; uniform vec3 uPatchC[4]; uniform vec2 uMouth[3]; uniform float uDeadR; uniform vec3 uDeadC;
    `;
    const body = /* glsl */ `{
        for (int i = 0; i < 4; i++) {
            vec4 p = uPatch[i];
            if (p.w <= 0.0) continue;
            vec2 q = vPos.xz - p.xy;
            float d = length(q) / p.z;
            float sw = fbm3(vPos.xz * 0.05 + vec2(uTime * 0.03, -uTime * 0.02) + float(i) * 7.0);
            float k = (1.0 - smoothstep(0.5, 1.15, d + (sw - 0.5) * 0.7)) * p.w;
            float fil = smoothstep(0.35, 0.75, fbm3(vec2(atan(q.y, q.x) * 3.0, d * 4.0 - uTime * 0.05) + float(i)));
            body = mix(body, uPatchC[i] * (0.55 + 0.6 * fil), k * 0.85);
        }
        if (uDeadR > 0.0) {
            float md = 1e5;
            for (int i = 0; i < 3; i++) md = min(md, length(vPos.xz - uMouth[i]));
            float edge = uDeadR + (fbm3(vPos.xz * 0.03 + uTime * 0.01) - 0.5) * 30.0;
            float dk = 1.0 - smoothstep(edge - 18.0, edge + 4.0, md);
            body = mix(body, uDeadC * (0.7 + 0.3 * fbm3(vPos.xz * 0.11)), dk * 0.9);
            float eq = (md - edge) / 3.0;
            body += vec3(0.25, 0.08, 0.3) * exp(-eq * eq) * 0.35;
        }
    }`;
    return {
        uniforms,
        ext: { uniforms, decl, body },
        setPatch(i, x, z, r, k, color) { uniforms.uPatch.value[i].set(x, z, r, k); if (color != null) uniforms.uPatchC.value[i].copy(raw(color)); },
        setMouths(list) { list.slice(0, 3).forEach((m, i) => uniforms.uMouth.value[i].set(m.x, m.z)); },
    };
}

// ---------- falling snow or ash round the camera ----------
export function createFall(a, quality, { color = 0xf2f6fa, size = 0.35, speed = 2.2, n = 1400 } = {}) {
    const N = Math.round(n * quality.particles);
    const pa = new Float32Array(N * 3), sd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pa.set([(Math.random() - 0.5) * 80, Math.random() * 50, (Math.random() - 0.5) * 80], i * 3); sd[i] = Math.random() * 6.283; }
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pa, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = a.trackMaterial(new THREE.PointsMaterial({ color: lin(color), size, transparent: true, opacity: 0, depthWrite: false, fog: true }));
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    let inited = false;
    return {
        points: pts, mat,
        update(dt, cp, k, wind = { x: 0.6, z: 0.3 }) {
            mat.opacity = k;
            pts.visible = k > 0.01;
            if (!pts.visible) return;
            for (let i = 0; i < N; i++) {
                const o = i * 3;
                sd[i] += dt * 1.3;
                let x = pa[o] + (wind.x + Math.sin(sd[i]) * 0.6) * dt, y = pa[o + 1] - speed * dt, z = pa[o + 2] + (wind.z + Math.cos(sd[i]) * 0.6) * dt;
                if (!inited || y < cp.y - 25 || Math.abs(x - cp.x) > 40 || Math.abs(z - cp.z) > 40) {
                    x = cp.x + (Math.random() - 0.5) * 80; z = cp.z + (Math.random() - 0.5) * 80; y = cp.y - 20 + Math.random() * 45;
                }
                pa[o] = x; pa[o + 1] = y; pa[o + 2] = z;
            }
            inited = true;
            geo.attributes.position.needsUpdate = true;
        },
    };
}

// ---------- the time jump ----------
// a burst of light where the craft passes the portal; the HUD flashes too
export function jumpBurst(glow, c) {
    for (let i = 0; i < 160; i++) {
        const an = Math.random() * 6.283, el = (Math.random() - 0.5) * 3, sp = 6 + Math.random() * 18;
        glow.emit({ x: c.x, y: c.y, z: c.z, vx: Math.cos(an) * Math.cos(el) * sp, vz: Math.sin(an) * Math.cos(el) * sp, vy: Math.sin(el) * sp, life: 1.2, size: 1.4, color: Math.random() < 0.5 ? 0x7fe6ff : 0xffffff, alpha: 1, drag: 1.6 });
    }
}
// HUD markers shared by these days: the open portal
export function portalMarker(sim, add) {
    if (sim.portal) add(sim.portal.x, sim.portal.y, sim.portal.z, 'portal', '#7ff6ff', sim.portal.kind === 'jump' ? 'Time portal' : 'Portal');
}
