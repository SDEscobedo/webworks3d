// Six Days survival: small three.js helpers shared by the level views.
// Everything is created through the assets tracker (../assets.js) so the
// runner frees it on teardown.
import * as THREE from 'three';

export const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// soft round dot for sprites and points
export function dotTexture(a) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const cx = cv.getContext('2d');
    const g = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g;
    cx.fillRect(0, 0, 64, 64);
    return a.trackTexture(new THREE.CanvasTexture(cv));
}

// an additive glow sprite
export function glow(a, tex, color, size) {
    const m = a.trackMaterial(new THREE.SpriteMaterial({ map: tex, color: lin(color), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const s = new THREE.Sprite(m);
    s.scale.set(size, size, 1);
    return s;
}

// Pooled additive sparks (bites, splashes, burns, strikes).
export function createSparks(a, tex, max = 600) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), base = new Float32Array(max * 3);
    const vel = new Float32Array(max * 3), life = new Float32Array(max), maxLife = new Float32Array(max);
    let cursor = 0, alive = 0;
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = a.trackMaterial(new THREE.PointsMaterial({ size: 0.45, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: tex }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    const tmp = new THREE.Color();
    return {
        points,
        burst(x, y, z, n, color, speed = 4, ttl = 0.7, up = 0) {
            tmp.copy(lin(color));
            for (let k = 0; k < n; k++) {
                const i = cursor; cursor = (cursor + 1) % max;
                const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
                const s = speed * (0.3 + Math.random() * 0.7);
                pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
                vel[i * 3] = r * Math.cos(t) * s; vel[i * 3 + 1] = Math.abs(u) * s + up; vel[i * 3 + 2] = r * Math.sin(t) * s;
                base[i * 3] = tmp.r; base[i * 3 + 1] = tmp.g; base[i * 3 + 2] = tmp.b;
                maxLife[i] = life[i] = ttl * (0.5 + Math.random() * 0.5);
            }
            alive = max;
        },
        update(dt, gravity = -6) {
            if (!alive) return;
            let n = 0;
            for (let i = 0; i < max; i++) {
                if (life[i] <= 0) continue;
                life[i] -= dt;
                const k = Math.max(life[i], 0) / maxLife[i];
                if (k > 0) n++;
                vel[i * 3 + 1] += gravity * dt;
                pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
                col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
            }
            alive = n;
            geo.attributes.position.needsUpdate = true;
            geo.attributes.color.needsUpdate = true;
        },
    };
}

// A sky dome: a big inverted sphere whose fragment shader receives the view
// direction `dir` (normalized, y up) and the given uniforms.
export function skyDome(a, body, uniforms, radius = 400) {
    const mat = a.trackMaterial(new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms,
        vertexShader: /* glsl */ `
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                gl_Position = p.xyww;
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vDir;
            ${NOISE2}
            ${body}`,
    }));
    const m = new THREE.Mesh(a.track(new THREE.SphereGeometry(radius, 48, 24)), mat);
    m.frustumCulled = false;
    m.renderOrder = -10;
    return m;
}

// 2D value noise for the shaders (written for this project)
export const NOISE2 = /* glsl */ `
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
float fbm2(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * n2(p); p = p * 2.07 + vec2(3.1, 1.7); a *= 0.5; }
    return s;
}
`;

// Camera follow with a smoothed target and a light screen shake.
export function createFollowCam(camera) {
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    let shake = 0, init = false;
    return {
        shake(k) { shake = Math.min(1, shake + k); },
        // place the camera at want (offset applied) looking at lookAt
        update(dt, wantPos, wantLook, k = 4) {
            if (!init) { pos.copy(wantPos); look.copy(wantLook); init = true; }
            const f = 1 - Math.exp(-k * dt);
            pos.lerp(wantPos, f);
            look.lerp(wantLook, f);
            camera.position.copy(pos);
            if (shake > 0.001 && dt > 0) {
                const s = shake * shake * 0.6;
                camera.position.x += (Math.random() - 0.5) * s;
                camera.position.y += (Math.random() - 0.5) * s;
                camera.position.z += (Math.random() - 0.5) * s;
                shake = Math.max(0, shake - dt * 2.2);
            }
            camera.lookAt(look);
        },
    };
}
