// Six Days, day 1: graphics helpers for the craft levels (three.js).
// Procedural textures (no downloads), a soft particle system, lightning
// bolts and an environment map rendered from a small generated sky. All
// resources go through the assets tracker so the runner frees them.
import * as THREE from 'three';

export const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// ---------- GLSL ----------
export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
    return s;
}
float fbm3(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
    return s;
}
`;

// ---------- canvas textures ----------
function canvas(w, h = w) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    return [cv, cv.getContext('2d')];
}

// soft round dot
export function dotTexture(a, size = 64) {
    const [cv, cx] = canvas(size);
    const g = cx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, size, size);
    return a.trackTexture(new THREE.CanvasTexture(cv));
}

// value noise on a periodic lattice (tileable), for the generated textures
function tileNoise(n, period, seed) {
    const g = new Float32Array(period * period);
    let s = seed >>> 0 || 1;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296; }
    const out = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = x / n * period, fy = y / n * period;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        let tx = fx - ix, ty = fy - iy;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const at = (i, j) => g[((j % period) * period) + (i % period)];
        const a0 = at(ix, iy), b0 = at(ix + 1, iy), c0 = at(ix, iy + 1), d0 = at(ix + 1, iy + 1);
        out[y * n + x] = a0 + (b0 - a0) * tx + (c0 - a0) * ty + (a0 - b0 - c0 + d0) * tx * ty;
    }
    return out;
}
// tileable fbm height field
export function tileFbm(n, base, octaves, seed) {
    const out = new Float32Array(n * n);
    let amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
        const l = tileNoise(n, base << o, seed + o * 101);
        for (let i = 0; i < out.length; i++) out[i] += l[i] * amp;
        norm += amp; amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= norm;
    return out;
}
// height field -> tangent-space normal map (RGBA8), tileable
export function normalMapFrom(a, h, n, strength = 4, ridged = false) {
    const data = new Uint8Array(n * n * 4);
    const H = ridged ? h.map((v) => 1 - Math.abs(v * 2 - 1)) : h;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const l = H[y * n + ((x - 1 + n) % n)], r = H[y * n + ((x + 1) % n)];
        const d = H[((y - 1 + n) % n) * n + x], u = H[((y + 1) % n) * n + x];
        let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
        const m = Math.hypot(nx, ny, nz); nx /= m; ny /= m; nz /= m;
        const i = (y * n + x) * 4;
        data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255; data[i + 2] = (nz * 0.5 + 0.5) * 255; data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return a.trackTexture(t);
}

// a puffy smoke/steam/cloud texture: noisy soft blob
export function puffTexture(a, size = 128, seed = 7) {
    const n = tileFbm(size, 4, 4, seed);
    const [cv, cx] = canvas(size);
    const img = cx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
        const r = Math.hypot(dx, dy);
        const v = n[y * size + x];
        const edge = Math.max(0, 1 - r * (1.05 + 0.6 * (0.5 - v)));
        const al = Math.pow(edge, 1.4) * (0.55 + 0.6 * v);
        const i = (y * size + x) * 4;
        const shade = 200 + 55 * v;
        img.data[i] = shade; img.data[i + 1] = shade; img.data[i + 2] = shade; img.data[i + 3] = Math.min(255, al * 255);
    }
    cx.putImageData(img, 0, 0);
    return a.trackTexture(new THREE.CanvasTexture(cv));
}

// ---------- soft particles ----------
// One Points object with per-particle size, colour, alpha and rotation-free
// soft sprites. kind: 'add' (glow, sparks) or 'alpha' (smoke, steam).
// emit({ x, y, z, vx, vy, vz, life, size, grow, color, alpha, drag, lift })
export function createParticles(a, tex, { max = 800, kind = 'alpha', fog = true } = {}) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), sz = new Float32Array(max), al = new Float32Array(max);
    const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max);
    const size0 = new Float32Array(max), grow = new Float32Array(max), alpha0 = new Float32Array(max), drag = new Float32Array(max), lift = new Float32Array(max);
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(sz, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog,
        blending: kind === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: tex }, uScale: { value: 400 } },
        vertexShader: /* glsl */ `
            attribute float size; attribute float alpha; attribute vec3 color;
            varying vec3 vCol; varying float vA;
            uniform float uScale;
            #include <fog_pars_vertex>
            void main() {
                vCol = color;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                // fade sprites that reach the camera: huge points look like flat cards
                vA = alpha * smoothstep(0.7 * size, 2.2 * size, -mvPosition.z);
                gl_PointSize = size * uScale / max(0.5, -mvPosition.z);
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            uniform sampler2D map;
            varying vec3 vCol; varying float vA;
            #include <fog_pars_fragment>
            void main() {
                vec4 t = texture2D(map, gl_PointCoord);
                gl_FragColor = vec4(vCol * t.rgb, t.a * vA);
                ${kind === 'add' ? 'gl_FragColor.rgb *= gl_FragColor.a;' : ''}
                #include <fog_fragment>
            }`,
    }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    let cursor = 0, alive = 0;
    const tmp = new THREE.Color();
    return {
        points,
        setScale(h) { mat.uniforms.uScale.value = h; },
        emit(p) {
            const i = cursor; cursor = (cursor + 1) % max;
            pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
            vel[i * 3] = p.vx || 0; vel[i * 3 + 1] = p.vy || 0; vel[i * 3 + 2] = p.vz || 0;
            tmp.copy(p.color && p.color.isColor ? p.color : lin(p.color ?? 0xffffff));
            col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
            maxLife[i] = life[i] = p.life || 1;
            size0[i] = p.size || 1; grow[i] = p.grow || 0;
            alpha0[i] = p.alpha ?? 1; drag[i] = p.drag ?? 0.5; lift[i] = p.lift ?? 0;
            sz[i] = size0[i]; al[i] = 0;
            alive = max;
        },
        update(dt) {
            if (!alive) return;
            let n = 0;
            for (let i = 0; i < max; i++) {
                if (life[i] <= 0) { if (al[i] !== 0) { al[i] = 0; } continue; }
                life[i] -= dt;
                const k = Math.max(0, life[i] / maxLife[i]); // 1 -> 0
                if (life[i] > 0) n++;
                const dg = Math.exp(-drag[i] * dt);
                vel[i * 3] *= dg; vel[i * 3 + 2] *= dg;
                vel[i * 3 + 1] = vel[i * 3 + 1] * dg + lift[i] * dt;
                pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
                const age = 1 - k;
                sz[i] = size0[i] * (1 + grow[i] * age);
                // fade in fast, out slowly
                al[i] = alpha0[i] * Math.min(1, age * 8) * Math.pow(k, 0.8);
            }
            alive = n;
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
            geo.attributes.size.needsUpdate = true;
            geo.attributes.alpha.needsUpdate = true;
        },
    };
}

// ---------- lightning ----------
// A jagged camera-independent bolt: crossed ribbons along a fractal path.
export function boltGeometry(a, x, z, top, bottom, rand = Math.random) {
    const pts = [];
    const n = 22;
    let ox = 0, oz = 0;
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        ox += (rand() - 0.5) * 3.2; oz += (rand() - 0.5) * 3.2;
        pts.push(new THREE.Vector3(x + ox * (1 - t * 0.4), top + (bottom - top) * t, z + oz * (1 - t * 0.4)));
    }
    pts[n].set(x, bottom, z);
    const branches = [];
    for (let b = 0; b < 3; b++) {
        const s = 3 + Math.floor(rand() * 12), len = 4 + Math.floor(rand() * 5);
        const br = [pts[s].clone()];
        let p = pts[s].clone(); const dx = (rand() - 0.5) * 5, dz = (rand() - 0.5) * 5;
        for (let i = 0; i < len; i++) { p = p.clone().add(new THREE.Vector3(dx + (rand() - 0.5) * 2.5, -(top - bottom) / n * 0.9, dz + (rand() - 0.5) * 2.5)); br.push(p); }
        branches.push(br);
    }
    const pos = [], al = [];
    const ribbon = (line, w0) => {
        for (let i = 0; i < line.length - 1; i++) {
            const p = line[i], q = line[i + 1];
            const w = w0 * (1 - i / line.length * 0.5);
            for (const [ax, az] of [[w, 0], [0, w]]) {
                pos.push(p.x - ax, p.y, p.z - az, p.x + ax, p.y, p.z + az, q.x + ax, q.y, q.z + az);
                pos.push(p.x - ax, p.y, p.z - az, q.x + ax, q.y, q.z + az, q.x - ax, q.y, q.z - az);
                al.push(0, 1, 1, 0, 1, 0);
            }
        }
    };
    ribbon(pts, 0.55);
    branches.forEach((b) => ribbon(b, 0.25));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('edge', new THREE.Float32BufferAttribute(al, 1));
    return a.track(g);
}

// ---------- environment map ----------
// Render a tiny sky scene to a PMREM so PBR materials get reflections.
// colors: { top, horizon, bottom, spots: [{ dir: [x,y,z], color, size, power }] }
// The renderer is kept so the map can be redrawn as the sky changes (the
// clearing); each render frees the previous map.
export function createEnvRenderer(a, renderer) {
    const scene = new THREE.Scene();
    const zero = () => new THREE.Color(0);
    const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: {
            top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() },
            sDir: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1, 0)) },
            sCol: { value: [0, 1, 2, 3].map(zero) },
            sSize: { value: [0.1, 0.1, 0.1, 0.1] },
        },
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
            varying vec3 vD;
            uniform vec3 top, hor, bot;
            uniform vec3 sDir[4]; uniform vec3 sCol[4]; uniform float sSize[4];
            void main() {
                vec3 d = normalize(vD);
                vec3 c = d.y > 0.0 ? mix(hor, top, pow(d.y, 0.55)) : mix(hor, bot, pow(-d.y, 0.4));
                for (int i = 0; i < 4; i++) c += sCol[i] * smoothstep(1.0 - sSize[i], 1.0, dot(d, sDir[i]));
                gl_FragColor = vec4(c, 1.0);
            }`,
    });
    const geo = new THREE.SphereGeometry(10, 32, 16);
    scene.add(new THREE.Mesh(geo, mat));
    const pm = new THREE.PMREMGenerator(renderer);
    let rt = null;
    a.onDispose(() => { if (rt) rt.dispose(); pm.dispose(); geo.dispose(); mat.dispose(); });
    const asColor = (c) => (c && c.isColor ? c : lin(c));
    return {
        get texture() { return rt ? rt.texture : null; },
        render(colors) {
            const u = mat.uniforms;
            u.top.value.copy(asColor(colors.top)); u.hor.value.copy(asColor(colors.horizon)); u.bot.value.copy(asColor(colors.bottom));
            const spots = (colors.spots || []).slice(0, 4);
            for (let i = 0; i < 4; i++) {
                const s = spots[i];
                if (s) { u.sDir.value[i].set(...s.dir).normalize(); u.sCol.value[i].copy(asColor(s.color)).multiplyScalar(s.power || 4); u.sSize.value[i] = s.size || 0.2; }
                else { u.sCol.value[i].setRGB(0, 0, 0); u.sSize.value[i] = 0.1; }
            }
            const old = rt;
            rt = pm.fromScene(scene, 0.02);
            if (old) old.dispose();
            return rt.texture;
        },
    };
}

// a material helper: ShaderMaterial with scene fog support
export function fogShader(a, params) {
    return a.trackMaterial(new THREE.ShaderMaterial({
        ...params,
        fog: true,
        // keep the caller's uniform objects (merge would clone them)
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...(params.uniforms || {}) },
    }));
}
