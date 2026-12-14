// Six Days, day 2: the oxygen makers on the tidal flats (three.js).
// Stromatolites are rocks built by microbial mats, layer on layer: domed
// heads, branching columns and steep cones, each with fine laminae on its
// sides (sediment trapped by the mat) and a living green mat skin on top.
// Around them: mat-covered flats with mud cracks (polygons with curled
// edges where the mat dried at low tide), oxygen pearls (bubbles on the mat,
// only in sunlight) and, where the shelf drops into deeper water, the iron
// front: rust settling out as flocs where oxygen meets iron-rich water.
// Shapes are built once per site (instanced or merged), lit with the shared
// day/lamp/water lighting of life.js.
import * as THREE from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, lin, fogShader } from './gfx.js';
import { LIGHTING, sharedU, matMesh, nodules } from './life.js';

// ---------- the stromatolite material: laminae on the sides, mat on top ----------
// vertex attribute 'top' (0 at the base, 1 at the crown) and 'lam' (height
// in metres along the build, for the laminae)
function stromMaterial(a, shared, site) {
    const u = {
        ...sharedU(shared),
        uMat: { value: lin(site.color) }, uRock: { value: lin(0xb59a74) }, uRock2: { value: lin(0x7a6650) }, uPurple: { value: lin(site.color2 || 0x5a4a6a) },
        uWet: { value: 0 }, uHarm: { value: 0 }, uIce: { value: 0 }, uSeed: { value: (site.seed % 997) / 13 },
    };
    const mat = fogShader(a, {
        uniforms: u,
        vertexShader: /* glsl */ `
            attribute float top; attribute float lam;
            varying vec3 vW; varying vec3 vN; varying float vTop; varying float vLam;
            #include <fog_pars_vertex>
            void main() {
                mat4 im = mat4(1.0);
                #ifdef USE_INSTANCING
                im = instanceMatrix;
                #endif
                vec4 wp = modelMatrix * im * vec4(position, 1.0);
                vW = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
                vTop = top; vLam = lam;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uMat, uRock, uRock2, uPurple; uniform float uSeed, uHarm, uIce, uTime;
            varying vec3 vW; varying vec3 vN; varying float vTop; varying float vLam;
            ${NOISE_GLSL}
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                vec3 n = normalize(vN);
                // laminae: fine wavy layers, alternating light sediment and dark organic films
                float wav = (vn(vW.xz * 1.7 + uSeed) - 0.5) * 0.12;
                float l = sin((vLam + wav) * 52.0) * 0.5 + 0.5;
                float l2 = sin((vLam + wav * 1.5) * 13.0 + uSeed) * 0.5 + 0.5;
                vec3 rock = mix(uRock2, uRock, 0.35 + 0.45 * l + 0.2 * l2);
                rock *= 0.85 + 0.25 * vn(vW.xz * 9.0 + vW.y * 4.0);
                // the living mat: on the crown and down the upper sides,
                // green with purple undersides and fine speckle
                float skin = smoothstep(0.55, 0.85, vTop + (fbm3(vW.xz * 2.3 + uSeed) - 0.5) * 0.35) * smoothstep(-0.2, 0.4, n.y);
                vec3 matc = mix(uPurple, uMat, smoothstep(0.2, 0.9, n.y + vn(vW.xz * 14.0) * 0.4));
                matc *= 0.8 + 0.35 * vn(vW.xz * 30.0 + uSeed);
                vec3 col = mix(rock, matc, skin);
                // disturbed: the mat torn off, bare rock
                col = mix(col, rock * 0.7, uHarm * skin * smoothstep(0.4, 0.7, fbm3(vW.xz * 3.0)));
                // in the freeze: frost and snow on what is above the water
                float frost = uIce * smoothstep(0.1, 0.4, vW.y) * smoothstep(0.1, 0.6, n.y + 0.3);
                col = mix(col, vec3(0.86, 0.9, 0.95), frost);
                // a wet sheen near the waterline
                float wet = smoothstep(0.6, 0.0, abs(vW.y)) * 0.4;
                vec3 c = lightUp(col * (1.0 - wet * 0.35), vW, n, skin * 0.06);
                gl_FragColor = vec4(c, 1.0);
                #include <fog_fragment>
            }`,
    });
    return { mat, u };
}

// a lathe shape with 'top' and 'lam' attributes; profile: [[radius, y], ...] from the base up
function lathe(profile, segs = 20, wobble = 0.08, seed = 1) {
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
    const g = new THREE.LatheGeometry(pts, segs);
    const p = g.attributes.position, H = profile[profile.length - 1][1];
    const top = new Float32Array(p.count), lam = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const an = Math.atan2(z, x);
        const k = 1 + wobble * Math.sin(an * 3 + seed) * Math.cos(y * 2.3 + seed * 1.7) + wobble * 0.5 * Math.sin(an * 7 - y * 4 + seed);
        p.setXYZ(i, x * k, y, z * k);
        top[i] = y / H; lam[i] = y;
    }
    g.setAttribute('top', new THREE.BufferAttribute(top, 1));
    g.setAttribute('lam', new THREE.BufferAttribute(lam, 1));
    g.computeVertexNormals();
    return g;
}
const domeProfile = (h, r) => {
    const out = [];
    for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        // a slightly overhanging head on a narrower stalk
        const rr = r * (0.82 + 0.25 * Math.sin(t * Math.PI * 0.9)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, t - 0.35) / 0.65, 2.2)));
        out.push([rr, t * h]);
    }
    return out;
};
const coneProfile = (h, r) => Array.from({ length: 11 }, (_, i) => { const t = i / 10; return [r * Math.pow(1 - t, 1.25) * (1 + 0.05 * Math.sin(t * 20)), t * h]; });

// place n things over a site's disc on the ground (at the site's water depth)
function scatter(site, world, n, rand, minGap) {
    const out = [];
    for (let tries = 0; tries < n * 30 && out.length < n; tries++) {
        const an = rand() * Math.PI * 2, r = Math.sqrt(rand()) * site.r;
        const x = site.x + Math.cos(an) * r, z = site.z + Math.sin(an) * r;
        if (out.some((q) => Math.hypot(q.x - x, q.z - z) < minGap * (q.s + 0.5))) continue;
        const s = 0.6 + rand() * rand() * 1.1;
        out.push({ x, z, y: world.height(x, z), s, ry: rand() * 6.283 });
    }
    return out;
}

// ---------- one flats site ----------
export function createFlatsLife(a, site, shared) {
    let sd = (site.seed >>> 0) || 1;
    const rand = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const world = shared.world;
    const group = new THREE.Group();
    const parts = []; // { u } with uHarm / uIce
    const emit = {};
    // a broad living mat under everything
    const base = matMesh(a, { ...site, r: site.r * 1.35, color: site.kind === 'cracks' ? site.color2 : site.color, color2: site.color2 || site.color }, shared, { glow: 0.04, outer: 0x4a5a2e });
    base.mesh.position.set(site.x, site.y, site.z);
    group.add(base.mesh); parts.push(base);
    const sm = stromMaterial(a, shared, site);
    parts.push(sm);
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), E = new THREE.Euler();
    const instanced = (geo, list, hOf) => {
        a.track(geo);
        const mesh = new THREE.InstancedMesh(geo, sm.mat, list.length);
        list.forEach((q, i) => {
            E.set((rand() - 0.5) * 0.12, q.ry, (rand() - 0.5) * 0.12);
            Q.setFromEuler(E);
            const s = q.s;
            // sunk a little into the sediment
            V.set(q.x, q.y - 0.25 * s, q.z);
            S.set(s * (0.9 + rand() * 0.25), s * hOf(q), s * (0.9 + rand() * 0.25));
            M4.compose(V, Q, S);
            mesh.setMatrixAt(i, M4);
        });
        mesh.instanceMatrix.needsUpdate = true;
        group.add(mesh);
        return mesh;
    };
    if (site.kind === 'dome') {
        // domed heads in a cluster, the biggest near the middle; some fused in pairs
        const list = scatter(site, world, 26, rand, 1.4);
        instanced(lathe(domeProfile(1.6, 1.05), 22, 0.09, site.seed % 7), list, () => 0.9 + rand() * 0.6);
    } else if (site.kind === 'cone') {
        const list = scatter(site, world, 22, rand, 1.3);
        instanced(lathe(coneProfile(2.4, 0.8), 16, 0.05, site.seed % 5), list, () => 0.9 + rand() * 0.7);
    } else if (site.kind === 'column') {
        // branching columns: each a trunk that splits in two or three, which split again
        const geos = [];
        const seg = (x0, y0, z0, x1, y1, z1, r0, r1) => {
            const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
            const g = new THREE.CylinderGeometry(r1, r0, len, 9, 3, false);
            g.translate(0, len / 2, 0);
            const p = g.attributes.position;
            const top = new Float32Array(p.count), lam = new Float32Array(p.count);
            for (let i = 0; i < p.count; i++) { const yy = p.getY(i); lam[i] = y0 + yy * (y1 - y0) / len; top[i] = 0.4 + 0.6 * (lam[i] - y0) / Math.max(0.01, (y1 - y0)) * 0.6; }
            g.setAttribute('top', new THREE.BufferAttribute(top, 1));
            g.setAttribute('lam', new THREE.BufferAttribute(lam, 1));
            const dir = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize();
            g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
            g.translate(x0, y0, z0);
            geos.push(g.toNonIndexed());
            g.dispose();
            // a rounded cap
            const cap = new THREE.SphereGeometry(r1 * 1.08, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
            const cp = cap.attributes.position;
            const ct = new Float32Array(cp.count).fill(1), cl = new Float32Array(cp.count);
            for (let i = 0; i < cp.count; i++) cl[i] = y1 + cp.getY(i);
            cap.setAttribute('top', new THREE.BufferAttribute(ct, 1));
            cap.setAttribute('lam', new THREE.BufferAttribute(cl, 1));
            cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
            cap.translate(x1, y1, z1);
            return cap;
        };
        const caps = [];
        const branch = (x, y, z, r, depth, lean) => {
            const h = 0.5 + rand() * 0.45;
            const x1 = x + Math.cos(lean) * h * 0.18 * depth, z1 = z + Math.sin(lean) * h * 0.18 * depth, y1 = y + h;
            const cap = seg(x, y, z, x1, y1, z1, r, r * 0.92);
            if (depth >= 2 || rand() < 0.15) { caps.push(cap); return; }
            cap.dispose();
            const n = rand() < 0.65 ? 2 : 3;
            for (let k = 0; k < n; k++) branch(x1, y1 - 0.05, z1, r * 0.72, depth + 1, lean + (k - (n - 1) / 2) * 1.6 + (rand() - 0.5) * 0.6);
        };
        for (const q of scatter(site, world, 16, rand, 1.6)) {
            const s = 0.7 + q.s * 0.35;
            branch(q.x - site.x, q.y - site.y - 0.2, q.z - site.z, 0.32 * s, 0, rand() * 6.283);
        }
        const all = geos.concat(caps.map((c) => c.toNonIndexed()));
        caps.forEach((c) => c.dispose());
        const merged = mergeBufferGeometries(all);
        all.forEach((g) => g.dispose());
        merged.computeVertexNormals();
        a.track(merged);
        const mesh = new THREE.Mesh(merged, sm.mat);
        mesh.position.set(site.x, site.y, site.z);
        group.add(mesh);
    } else if (site.kind === 'cracks') {
        // the mat dried at low tide: polygons with dark cracks and curled, lighter rims
        const u = { ...sharedU(shared), uC1: { value: lin(site.color) }, uC2: { value: lin(site.color2) }, uR: { value: site.r * 1.1 }, uHarm: { value: 0 }, uIce: { value: 0 } };
        const geo = a.track(new THREE.RingGeometry(0.001, 1, 80, 24));
        geo.rotateX(-Math.PI / 2);
        const p = geo.attributes.position, gr = new Float32Array(p.count);
        for (let i = 0; i < p.count; i++) gr[i] = world.height(site.x + p.getX(i) * u.uR.value, site.z + p.getZ(i) * u.uR.value) - site.y;
        geo.setAttribute('ground', new THREE.BufferAttribute(gr, 1));
        const mat = fogShader(a, {
            transparent: true, depthWrite: false, uniforms: u,
            vertexShader: /* glsl */ `
                uniform float uR; attribute float ground;
                varying vec2 vP; varying vec3 vW;
                #include <fog_pars_vertex>
                void main() {
                    vP = position.xz;
                    vec3 pos = vec3(position.x * uR, ground + 0.12, position.z * uR);
                    vec4 wp = modelMatrix * vec4(pos, 1.0); vW = wp.xyz;
                    vec4 mvPosition = viewMatrix * wp;
                    gl_Position = projectionMatrix * mvPosition;
                    #include <fog_vertex>
                }`,
            fragmentShader: /* glsl */ `
                uniform vec3 uC1, uC2; uniform float uHarm, uIce, uR;
                varying vec2 vP; varying vec3 vW;
                ${NOISE_GLSL}
                ${LIGHTING}
                #include <fog_pars_fragment>
                vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
                // distance to the nearest crack (cell border) and the cell's id
                vec3 cells(vec2 x) {
                    vec2 n = floor(x), f = fract(x);
                    vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
                    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                        vec2 g = vec2(float(i), float(j)); vec2 o = h22(n + g) * 0.85 + 0.075;
                        vec2 r = g + o - f; float d = dot(r, r);
                        if (d < md) { md = d; mr = r; mg = g; }
                    }
                    md = 8.0;
                    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
                        vec2 g = mg + vec2(float(i), float(j)); vec2 o = h22(n + g) * 0.85 + 0.075;
                        vec2 r = g + o - f;
                        if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
                    }
                    return vec3(md, h22(n + mg));
                }
                void main() {
                    vec2 w = vW.xz * 0.9;
                    vec3 c = cells(w + (vec2(vn(w * 1.3), vn(w * 1.3 + 7.0)) - 0.5) * 0.5);
                    float crack = 1.0 - smoothstep(0.02, 0.07, c.x);
                    float rim = smoothstep(0.06, 0.12, c.x) * (1.0 - smoothstep(0.12, 0.24, c.x));
                    vec3 col = mix(uC1, uC1 * (0.8 + 0.3 * c.y), 0.7) * (0.85 + 0.3 * vn(vW.xz * 11.0));
                    col = mix(col, uC1 * 1.25 + 0.05, rim * 0.7);               // curled, sun-bleached edges
                    col = mix(col, uC2 * 0.5, crack);                              // green-black mat in the cracks
                    col = mix(col, uC2 * 0.35, uHarm * smoothstep(0.45, 0.7, vn(vW.xz * 0.7)));
                    col = mix(col, vec3(0.88, 0.92, 0.96), uIce * 0.85);
                    vec3 nrm = normalize(vec3(0.0, 1.0, 0.0) + vec3(rim * 0.4, 0.0, rim * 0.3));
                    float d = length(vP);
                    float alpha = 1.0 - smoothstep(0.8, 1.0, d + (vn(vP * 7.0) - 0.5) * 0.2);
                    gl_FragColor = vec4(lightUp(col, vW, nrm, 0.0), alpha);
                    #include <fog_fragment>
                }`,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(site.x, site.y, site.z);
        mesh.renderOrder = 1;
        group.add(mesh); parts.push({ u });
    } else if (site.kind === 'pearls') {
        // low mat domes covered in oxygen bubbles that catch the light
        const list = scatter(site, world, 9, rand, 1.2).map((q) => ({ ...q, s: q.s * 0.7 }));
        instanced(lathe(domeProfile(0.8, 1.2), 18, 0.06, 3), list, () => 0.8);
        const bubbles = [];
        for (const q of list) for (let k = 0; k < 40; k++) {
            const an = rand() * 6.283, el = Math.acos(1 - rand() * 0.95);
            const R = 1.2 * q.s * Math.sin(el) * 0.92, y = q.y - 0.25 * q.s + 0.8 * 0.8 * q.s * Math.cos(el) * 0.98 + 0.05;
            bubbles.push({ x: q.x + Math.cos(an) * R, y, z: q.z + Math.sin(an) * R, s: 0.05 + rand() * rand() * 0.14 });
        }
        for (let k = 0; k < 160; k++) {
            const an = rand() * 6.283, r = Math.sqrt(rand()) * site.r;
            const x = site.x + Math.cos(an) * r, z = site.z + Math.sin(an) * r;
            bubbles.push({ x, y: world.height(x, z) + 0.06, z, s: 0.04 + rand() * rand() * 0.1 });
        }
        const pu = { ...sharedU(shared), uLit: { value: 1 } };
        const pg = a.track(new THREE.SphereGeometry(1, 10, 7));
        const pm = fogShader(a, {
            transparent: true, depthWrite: false, uniforms: pu,
            vertexShader: /* glsl */ `
                varying vec3 vW; varying vec3 vN; varying vec3 vV;
                #include <fog_pars_vertex>
                void main() {
                    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
                    vW = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
                    vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
                    #include <fog_vertex>
                }`,
            fragmentShader: /* glsl */ `
                uniform float uLit; uniform vec3 uSunDirL; uniform float uSunL;
                varying vec3 vW; varying vec3 vN; varying vec3 vV;
                #include <fog_pars_fragment>
                void main() {
                    vec3 n = normalize(vN), v = normalize(vV);
                    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
                    float spec = pow(max(dot(reflect(-normalize(uSunDirL), n), v), 0.0), 60.0) * uSunL * 3.0;
                    vec3 c = vec3(0.85, 1.0, 0.95) * (0.15 + rim * 0.9) + vec3(1.0) * spec;
                    gl_FragColor = vec4(c, (0.35 + rim * 0.6 + spec) * uLit);
                    #include <fog_fragment>
                }`,
        });
        const mesh = new THREE.InstancedMesh(pg, pm, bubbles.length);
        bubbles.forEach((b, i) => { M4.compose(V.set(b.x, b.y, b.z), Q.identity(), S.setScalar(b.s)); mesh.setMatrixAt(i, M4); });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.renderOrder = 3;
        group.add(mesh);
        emit.pearls = { x: site.x, z: site.z, r: site.r, u: pu };
    } else if (site.kind === 'iron') {
        // rust flocs hanging in the water and settling on the slope
        const n = nodules(a, 220, 0xb45a26, shared, () => {
            const an = rand() * 6.283, r = Math.sqrt(rand()) * site.r * 1.3;
            const x = site.x + Math.cos(an) * r, z = site.z + Math.sin(an) * r;
            const g = world.height(x, z);
            const y = rand() < 0.45 ? g + 0.1 : g + rand() * Math.min(6, -g - 1);
            return { x: x - site.x, y: y - site.y, z: z - site.z, s: 0.12 + rand() * rand() * 0.5, flat: 0.5 + rand() * 0.5, ry: rand() * 6 };
        }, 0.02);
        n.mesh.position.set(site.x, site.y, site.z);
        group.add(n.mesh); parts.push(n);
        emit.iron = { x: site.x, y: site.y, z: site.z, r: site.r };
    }
    return {
        group, emit,
        setState(st) {
            for (const p of parts) {
                if (!p.u) continue;
                if (p.u.uHarm && st.harm != null) p.u.uHarm.value = Math.min(1, st.harm * 0.35);
                if (p.u.uIce && st.ice != null) p.u.uIce.value = st.ice;
            }
        },
    };
}
