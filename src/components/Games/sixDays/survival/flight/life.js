// Six Days, day 1: the life the craft photographs (three.js), stylized.
// Microbial mats: layered translucent discs with warped colour bands,
// fibrous streaks, lobed edges and a living shimmer, studded with small
// domed nodules. Chimney colonies: knobbly mineral chimneys with a glowing
// throat, crusted by translucent nodules. Streamers: swaying filaments in
// the vent flow. Hot pools: a blue throat ringed by coloured mats, or a
// teal biofilm. In the clearing the colonies brighten and spread, then
// retreat into the depth (survivors) or bleach out (lost).
import * as THREE from 'three';
import { NOISE_GLSL, lin, fogShader } from './gfx.js';

export const LIGHTING = /* glsl */ `
uniform vec4 uLamp; uniform vec3 uLampDir; uniform vec3 uWaterCol; uniform float uAmbK; uniform vec3 uSunDirL; uniform float uSunL;
vec3 lightUp(vec3 base, vec3 p, vec3 n, float emiss) {
    vec3 c = base * (uAmbK + uSunL * max(dot(n, normalize(uSunDirL)), 0.0));
    if (uLamp.w > 0.0) {
        vec3 toP = p - uLamp.xyz; float dl = length(toP);
        float cone = smoothstep(0.93, 0.975, dot(toP / dl, uLampDir));
        c += base * vec3(1.0, 0.94, 0.82) * uLamp.w * cone * 2.0 / (1.0 + dl * dl * 0.006) * (0.4 + 0.6 * max(dot(n, -toP / dl), 0.0));
    }
    c += base * emiss;
    float under = max(0.0, -p.y);
    return mix(uWaterCol, c, exp(-under * 0.13));
}
`;

export function sharedU(shared, look) {
    return { uLamp: shared.uLamp, uLampDir: shared.uLampDir, uWaterCol: shared.uWaterCol, uAmbK: shared.uAmbK, uSunDirL: shared.uSunDirL, uSunL: shared.uSunL, uTime: shared.uTime };
}

// ---------- a microbial mat ----------
export function matMesh(a, site, shared, opts = {}) {
    const r = opts.radius || site.r;
    const geo = a.track(new THREE.CircleGeometry(1, 96));
    // add rings of vertices for a gently domed, lumpy surface
    const ringGeo = a.track(new THREE.RingGeometry(0.001, 1, 96, 18));
    ringGeo.rotateX(-Math.PI / 2);
    geo.dispose();
    // follow the ground under the mat
    const rp = ringGeo.attributes.position, gr = new Float32Array(rp.count);
    for (let i = 0; i < rp.count; i++) gr[i] = shared.world.height(site.x + rp.getX(i) * r, site.z + rp.getZ(i) * r) - site.y;
    ringGeo.setAttribute('ground', new THREE.BufferAttribute(gr, 1));
    const u = {
        ...sharedU(shared),
        uC1: { value: lin(site.color) }, uC2: { value: lin(site.color2) }, uC3: { value: lin(opts.outer || 0x23331c) },
        uSeed: { value: (site.seed % 1000) / 37 }, uR: { value: r }, uGlow: { value: opts.glow ?? 0.55 },
        uReact: { value: 0 }, uFate: { value: 0 }, uSurvive: { value: 1 }, uRing: { value: opts.ringed ? 1 : 0 }, uHarm: { value: 0 },
    };
    const mat = fogShader(a, {
        transparent: true, depthWrite: false,
        uniforms: u,
        vertexShader: /* glsl */ `
            uniform float uR, uSeed, uTime, uReact, uFate, uSurvive;
            attribute float ground;
            varying vec2 vP; varying vec3 vW; varying vec3 vN;
            ${NOISE_GLSL}
            #include <fog_pars_vertex>
            void main() {
                vec2 p = position.xz;
                float d = length(p);
                // spread into the light, then retreat (survivors) or flatten (lost)
                float spread = 1.0 + 0.28 * uReact - 0.35 * uFate * uSurvive;
                vec2 q = p * uR * spread;
                float lump = (fbm(q * 0.55 + uSeed) - 0.5) * 0.35 + 0.22 * (1.0 - d * d);
                float breathe = 0.03 * sin(uTime * 0.9 + d * 6.0 + uSeed);
                vec3 pos = vec3(q.x, max(ground, 0.0) * 0.0 + ground + (lump + breathe) * (1.0 - 0.6 * uFate * (1.0 - uSurvive)) + 0.08, q.y);
                vP = p; vN = normalize(vec3(-p.x * 0.25, 1.0, -p.y * 0.25));
                vec4 wp = modelMatrix * vec4(pos, 1.0);
                vW = wp.xyz;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uC1, uC2, uC3; uniform float uSeed, uTime, uGlow, uReact, uFate, uSurvive, uRing, uHarm;
            varying vec2 vP; varying vec3 vW; varying vec3 vN;
            ${NOISE_GLSL}
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                float d = length(vP);
                float ang = atan(vP.y, vP.x);
                // warped radial bands: hot centre colour, the mat colour, dark outer growth
                float warp = (fbm(vP * 3.0 + uSeed) - 0.5) * 0.35;
                float t = d + warp;
                float bands = 0.5 + 0.5 * sin(t * 26.0 + fbm(vP * 6.0 - uSeed) * 4.0);
                vec3 col = mix(uC2, uC1, smoothstep(0.1, 0.45, t));
                col = mix(col, uC3, smoothstep(0.62, 0.95, t));
                col *= 0.78 + 0.32 * bands;
                // fibrous streaks pointing outwards, and fine speckle
                float fib = vn(vec2(ang * 40.0, d * 4.0 + uSeed)) * vn(vec2(ang * 90.0, d * 9.0));
                col *= 0.85 + 0.35 * fib;
                col *= 0.85 + 0.3 * vn(vP * 60.0 + uSeed);
                if (uRing > 0.5) col = mix(vec3(0.05, 0.35, 0.75), col, smoothstep(0.18, 0.32, t));
                // the clearing: brighten, then bleach (lost) or darken in the depth (survivors)
                col *= 1.0 + 0.55 * uReact;
                vec3 bleached = mix(vec3(dot(col, vec3(0.33))), vec3(0.95, 0.93, 0.86), 0.7);
                col = mix(col, bleached, uFate * (1.0 - uSurvive));
                col = mix(col, col * 0.75, uFate * uSurvive * 0.5);
                // damage where the craft disturbed it: torn dark scars
                col = mix(col, vec3(0.08, 0.06, 0.05), uHarm * smoothstep(0.55, 0.75, fbm(vP * 5.0 + 9.0)));
                // lobed edge
                float edge = 1.0 - smoothstep(0.78, 1.0, d + (fbm(vec2(ang * 3.0, uSeed)) - 0.5) * 0.35 + (vn(vP * 12.0) - 0.5) * 0.08);
                float alpha = edge * (0.92 - 0.45 * uFate * (1.0 - uSurvive) * smoothstep(0.4, 0.7, fbm(vP * 7.0 + uTime * 0.05)));
                // living shimmer: slow pulses moving outwards
                float shimmer = 0.5 + 0.5 * sin(d * 18.0 - uTime * 1.3 + fbm(vP * 4.0) * 6.0);
                float emiss = uGlow * (0.55 + 0.45 * shimmer) * (1.0 - 0.7 * uFate * (1.0 - uSurvive));
                vec3 c = lightUp(col, vW, normalize(vN), emiss);
                gl_FragColor = vec4(c, alpha);
                #include <fog_fragment>
            }`,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.renderOrder = 1;
    return { mesh, u };
}

// small domed nodules scattered over a mat or a chimney
export function nodules(a, count, color, shared, place, glow = 0.5) {
    const geo = a.track(new THREE.IcosahedronGeometry(1, 2));
    // lumpy
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + 0.18 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3);
        p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    const u = { ...sharedU(shared), uCol: { value: lin(color) }, uGlow: { value: glow } };
    const mat = fogShader(a, {
        uniforms: u,
        vertexShader: /* glsl */ `
            varying vec3 vW; varying vec3 vN; varying vec3 vV;
            #include <fog_pars_vertex>
            void main() {
                vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
                vW = wp.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
                vec4 mvPosition = viewMatrix * wp;
                vV = normalize(cameraPosition - wp.xyz);
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uCol; uniform float uGlow, uTime;
            varying vec3 vW; varying vec3 vN; varying vec3 vV;
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                vec3 n = normalize(vN);
                // a translucent rim: light scattered through the colony
                float rim = pow(1.0 - max(dot(n, normalize(vV)), 0.0), 2.2);
                float pulse = 0.8 + 0.2 * sin(uTime * 1.6 + vW.x * 2.0 + vW.z * 1.3);
                vec3 c = lightUp(uCol * (0.6 + 0.4 * n.y), vW, n, uGlow * pulse * (0.4 + rim * 1.6));
                gl_FragColor = vec4(c, 1.0);
                #include <fog_fragment>
            }`,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
        const t = place(i);
        v.set(t.x, t.y, t.z); s.set(t.s, t.s * (t.flat ?? 0.55), t.s);
        q.setFromEuler(new THREE.Euler(t.rx || 0, t.ry || 0, t.rz || 0));
        m.compose(v, q, s);
        mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, u };
}

// ---------- chimney ----------
function chimney(a, site, rand, shared, h = 6.5) {
    const pts = [];
    const n = 26;
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const r = (1.05 - 0.62 * t) * (1 + 0.18 * Math.sin(t * 19 + rand() * 6)) + (t > 0.92 ? 0.12 : 0);
        pts.push(new THREE.Vector2(Math.max(0.15, r), t * h));
    }
    pts.push(new THREE.Vector2(0.18, h * 0.97));
    const geo = new THREE.LatheGeometry(pts, 28);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + 0.16 * Math.sin(x * 4.3 + y * 2.1) * Math.cos(z * 3.9 - y * 1.7);
        p.setXYZ(i, x * k, y, z * k);
        const t = y / h;
        const c = new THREE.Color().lerpColors(lin(0x24201d), lin(0x6b4a2e), Math.max(0, Math.sin(y * 3.1 + x) * 0.5) * t);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    a.track(geo);
    const u = { ...sharedU(shared), uH: { value: h }, uHot: { value: lin(0xff6a1a) } };
    const mat = fogShader(a, {
        uniforms: u,
        vertexShader: /* glsl */ `
            attribute vec3 color; varying vec3 vCol; varying vec3 vW; varying vec3 vN; varying float vY;
            #include <fog_pars_vertex>
            void main() {
                vCol = color; vY = position.y;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform float uH, uTime; uniform vec3 uHot;
            varying vec3 vCol; varying vec3 vW; varying vec3 vN; varying float vY;
            ${NOISE_GLSL}
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                vec3 n = normalize(vN);
                float grain = 0.75 + 0.5 * vn(vW.xz * 7.0 + vY * 3.0);
                float hot = smoothstep(uH * 0.82, uH, vY) * (0.7 + 0.3 * sin(uTime * 3.0 + vY));
                vec3 c = lightUp(vCol * grain, vW, n, 0.08);
                c += uHot * hot * 1.6;
                gl_FragColor = vec4(c, 1.0);
                #include <fog_fragment>
            }`,
    });
    return new THREE.Mesh(geo, mat);
}

// ---------- streamers ----------
function streamers(a, site, rand, shared, { count = 70, len = 3.2, spread = 2.2, color, color2, dir = [1, 0] } = {}) {
    const segs = 10;
    const pos = [], uvs = [], seeds = [];
    const idx = [];
    for (let s = 0; s < count; s++) {
        const a0 = rand() * Math.PI * 2, r0 = Math.sqrt(rand()) * spread;
        const bx = Math.cos(a0) * r0, bz = Math.sin(a0) * r0;
        const L = len * (0.55 + rand() * 0.6), w = 0.07 + rand() * 0.06, sd = rand() * 100;
        const base = pos.length / 3;
        for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            for (const side of [-1, 1]) {
                pos.push(bx + side * w * (1 - t * 0.7), t * L, bz);
                uvs.push(side * 0.5 + 0.5, t);
                seeds.push(sd, L);
            }
        }
        for (let i = 0; i < segs; i++) {
            const k = base + i * 2;
            idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 2));
    geo.setIndex(idx);
    a.track(geo);
    const u = { ...sharedU(shared), uC1: { value: lin(color) }, uC2: { value: lin(color2) }, uDir: { value: new THREE.Vector2(...dir).normalize() }, uFlow: { value: 1 } };
    const mat = fogShader(a, {
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: u,
        vertexShader: /* glsl */ `
            attribute vec2 seed; uniform float uTime, uFlow; uniform vec2 uDir;
            varying vec2 vUv; varying vec3 vW;
            #include <fog_pars_vertex>
            void main() {
                vUv = uv;
                float t = uv.y;
                vec3 p = position;
                // lean downstream and wave along the length
                float bend = t * t * seed.y * 0.85 * uFlow;
                float wave = sin(uTime * 2.2 + seed.x + t * 7.0) * 0.35 * t * uFlow;
                p.xz += uDir * bend + vec2(-uDir.y, uDir.x) * wave;
                p.y = p.y * (1.0 - 0.55 * t * uFlow);
                p.y += sin(uTime * 1.7 + seed.x * 1.3 + t * 5.0) * 0.12 * t;
                vec4 wp = modelMatrix * vec4(p, 1.0);
                vW = wp.xyz;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uC1, uC2; uniform float uTime;
            varying vec2 vUv; varying vec3 vW;
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                float across = 1.0 - pow(abs(vUv.x * 2.0 - 1.0), 2.0);
                vec3 col = mix(uC2, uC1, vUv.y);
                float pulse = 0.7 + 0.3 * sin(vUv.y * 12.0 - uTime * 3.0);
                vec3 c = lightUp(col, vW, vec3(0.0, 1.0, 0.0), 0.7 * pulse);
                gl_FragColor = vec4(c, across * (0.95 - vUv.y * 0.45));
                #include <fog_fragment>
            }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    return { mesh, u };
}

// ---------- a hot pool's water ----------
function poolWater(a, site, shared, kind) {
    const u = {
        ...sharedU(shared), uC1: { value: lin(site.color) }, uC2: { value: lin(site.color2) }, uKind: { value: kind === 'biofilm' ? 1 : 0 },
        uSeed: { value: (site.seed % 1000) / 41 },
    };
    const mat = fogShader(a, {
        transparent: true, depthWrite: false,
        uniforms: u,
        vertexShader: /* glsl */ `
            varying vec2 vP; varying vec3 vW;
            #include <fog_pars_vertex>
            void main() {
                vP = position.xy;
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vW = wp.xyz;
                vec4 mvPosition = viewMatrix * wp;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uC1, uC2; uniform float uKind, uTime, uSeed;
            varying vec2 vP; varying vec3 vW;
            ${NOISE_GLSL}
            ${LIGHTING}
            #include <fog_pars_fragment>
            void main() {
                float d = length(vP);
                float w = (fbm(vP * 1.3 + uSeed) - 0.5) * 0.3;
                float t = d + w;
                vec3 col;
                float em;
                if (uKind < 0.5) {
                    // a blue throat ringed by colour bands
                    col = mix(vec3(0.02, 0.12, 0.42), vec3(0.1, 0.5, 0.62), smoothstep(0.0, 0.5, t));
                    col = mix(col, uC1, smoothstep(0.5, 0.72, t));
                    col = mix(col, uC2 * 0.0 + vec3(0.75, 0.32, 0.08), smoothstep(0.82, 0.98, t));
                    em = 0.42;
                } else {
                    // teal biofilm swirling on the surface
                    float sw = fbm(vec2(atan(vP.y, vP.x) * 2.0, d * 3.0) + uTime * 0.05 + uSeed);
                    col = mix(uC2, uC1, smoothstep(0.35, 0.7, sw));
                    col += vec3(0.3, 0.6, 0.5) * pow(sw, 6.0) * 2.0;
                    em = 0.75;
                }
                float rip = vn(vP * 3.0 + uTime * 0.6) * 0.15;
                vec3 c = lightUp(col * (0.9 + rip), vW, vec3(0.0, 1.0, 0.0), em);
                float alpha = 1.0 - smoothstep(0.92, 1.05, t);
                gl_FragColor = vec4(c, alpha);
                #include <fog_fragment>
            }`,
    });
    const geo = a.track(new THREE.CircleGeometry(1, 64));
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.scale.setScalar(site.r * 1.02);
    m.renderOrder = 1;
    return { mesh: m, u };
}

// Build the visual for one site. Returns { group, update(dt, t, site), steam: [x,y,z] emitters, smoke }
export function createLife(a, site, shared) {
    let s = site.seed >>> 0 || 1;
    const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const group = new THREE.Group();
    group.position.set(site.x, site.y, site.z);
    const parts = [];
    const emit = { steam: null, smoke: null };
    const ground = (x, z) => shared.world.height(site.x + x, site.z + z) - site.y;
    if (site.where === 'pool') {
        const water = poolWater(a, site, shared, site.kind);
        water.mesh.position.y = 0.32;
        group.add(water.mesh);
        parts.push(water);
        emit.steam = { x: site.x, y: site.y + 0.6, z: site.z, r: site.r * 0.8 };
        if (site.kind === 'streamers') {
            const st = streamers(a, site, rand, shared, { count: 50, len: 1.6, spread: site.r * 0.75, color: site.color, color2: site.color2, dir: [Math.cos(site.seed), Math.sin(site.seed)] });
            st.mesh.position.y = 0.05;
            st.u.uFlow.value = 0.4;
            group.add(st.mesh); parts.push(st);
        }
        if (site.kind === 'mat') {
            const n = nodules(a, 40, site.color, shared, () => { const an = rand() * 6.283, r = site.r * (0.95 + rand() * 0.25); return { x: Math.cos(an) * r, y: ground(Math.cos(an) * r, Math.sin(an) * r) + 0.1, z: Math.sin(an) * r, s: 0.12 + rand() * 0.16, ry: rand() * 6 }; }, 0.4);
            group.add(n.mesh); parts.push(n);
        }
    } else if (site.kind === 'mat' || site.kind === 'colony') {
        const m = matMesh(a, site, shared, { glow: site.kind === 'colony' ? 0.12 : 0.6, outer: site.kind === 'colony' ? 0x1f3a24 : 0x2a2418 });
        group.add(m.mesh); parts.push(m);
        const n = nodules(a, 70, site.color2, shared, () => { const an = rand() * 6.283, r = Math.sqrt(rand()) * site.r * 0.8; return { x: Math.cos(an) * r, y: ground(Math.cos(an) * r, Math.sin(an) * r) + 0.15, z: Math.sin(an) * r, s: 0.1 + rand() * rand() * 0.35, ry: rand() * 6 }; }, site.kind === 'colony' ? 0.1 : 0.5);
        group.add(n.mesh); parts.push(n);
        if (site.kind === 'mat') emit.shimmer = { x: site.x, y: site.y + 0.3, z: site.z, r: site.r * 0.5 };
    } else if (site.kind === 'chimney') {
        const main = chimney(a, site, rand, shared, 6.5);
        group.add(main);
        const sats = [];
        for (let i = 0; i < 3; i++) {
            const an = rand() * 6.283, r = 1.8 + rand() * 1.6;
            const c = chimney(a, site, rand, shared, 2.2 + rand() * 2.5);
            c.position.set(Math.cos(an) * r, ground(Math.cos(an) * r, Math.sin(an) * r) - 0.2, Math.sin(an) * r);
            c.scale.setScalar(0.6);
            group.add(c);
            sats.push(c.position);
        }
        // the colony crusting the chimney
        // patchy crust: denser low down, thinning upwards
        const n = nodules(a, 110, site.color, shared, () => {
            const y = Math.pow(rand(), 1.6) * 5.6, an = rand() * 6.283;
            const r = (1.05 - 0.62 * y / 6.5) * (1 + 0.16 * Math.sin(y / 6.5 * 19)) * 0.98;
            return { x: Math.cos(an) * r, y, z: Math.sin(an) * r, s: 0.07 + rand() * rand() * 0.16, flat: 0.6, ry: an, rz: 1.2 };
        }, 0.45);
        group.add(n.mesh); parts.push(n);
        const base = matMesh(a, { ...site, color: site.color2 }, shared, { radius: site.r * 0.9, glow: 0.35, outer: 0x2a2418 });
        group.add(base.mesh); parts.push(base);
        emit.smoke = { x: site.x, y: site.y + 6.4, z: site.z };
    } else if (site.kind === 'streamers') {
        // a low vent mound with filaments streaming off it
        const mound = chimney(a, site, rand, shared, 1.6);
        mound.scale.set(1.6, 1, 1.6);
        group.add(mound);
        const an = rand() * 6.283;
        const st = streamers(a, site, rand, shared, { count: 90, len: 3.4, spread: site.r * 0.6, color: site.color, color2: site.color2, dir: [Math.cos(an), Math.sin(an)] });
        st.mesh.position.y = 0.2;
        group.add(st.mesh); parts.push(st);
        emit.smoke = { x: site.x, y: site.y + 1.6, z: site.z, faint: true };
    }
    return {
        group, emit,
        setState(st) {
            for (const p of parts) {
                if (!p.u) continue;
                if (p.u.uReact && st.react != null) p.u.uReact.value = st.react;
                if (p.u.uFate && st.fate != null) p.u.uFate.value = st.fate;
                if (p.u.uSurvive && st.survives != null) p.u.uSurvive.value = st.survives ? 1 : 0;
                if (p.u.uHarm && st.harm != null) p.u.uHarm.value = Math.min(1, st.harm * 0.35);
                if (p.u.uGlow && st.glowK != null) p.u.uGlow.value = st.glowK * (p.baseGlow ?? (p.baseGlow = p.u.uGlow.value));
            }
        },
    };
}
