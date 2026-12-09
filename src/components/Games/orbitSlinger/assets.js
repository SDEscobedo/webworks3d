// Geometries, materials and procedural textures for Orbit Slinger.
// Shared resources live in createAssets() and are disposed with it; per-level
// resources (planet textures and materials) are tracked by a level tracker
// so they can be freed when the level changes.
import * as THREE from 'three';

const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// Small deterministic PRNG so every planet looks the same on every visit.
function seeded(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return () => {
        h += 0x6d2b79f5;
        let t = h;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const css = (hex, a = 1) => {
    const c = new THREE.Color(hex);
    return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
};

// Equirectangular surface texture painted on a canvas, per planet look.
function paintSurface(def) {
    const W = 256, H = 128;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    const rnd = seeded(def.id + def.look);
    const blob = (x, y, r, color) => {
        // wrap horizontally so the seam does not show
        for (const dx of [-W, 0, W]) {
            g.fillStyle = color;
            g.beginPath();
            g.arc(x + dx, y, r, 0, Math.PI * 2);
            g.fill();
        }
    };
    g.fillStyle = css(def.color);
    g.fillRect(0, 0, W, H);
    if (def.look === 'gas' || def.look === 'star') {
        // wavy latitude bands
        for (let y = 0; y < H; y += 2) {
            const k = Math.sin(y * 0.19 + rnd() * 0.4) * 0.5 + Math.sin(y * 0.055) * 0.5;
            g.fillStyle = css(def.color2, Math.max(0, k) * (def.look === 'star' ? 0.35 : 0.75));
            g.fillRect(0, y, W, 2);
        }
        for (let i = 0; i < 40; i++) blob(rnd() * W, rnd() * H, 2 + rnd() * 5, css(def.color2, 0.18));
        if (def.look === 'gas') {
            // one storm
            g.save();
            g.translate(rnd() * W, H * (0.3 + rnd() * 0.4));
            g.scale(2.2, 1);
            blob(0, 0, 5, css(def.color2, 0.85));
            blob(0, 0, 3, css(def.color, 0.9));
            g.restore();
        }
    } else if (def.look === 'terran') {
        for (let i = 0; i < 26; i++) {
            const x = rnd() * W, y = H * (0.15 + rnd() * 0.7), r = 5 + rnd() * 14;
            blob(x, y, r, css(def.color2, 0.95));
            blob(x + r * 0.5, y + r * 0.3, r * 0.6, css(def.color2, 0.95));
        }
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.fillRect(0, 0, W, 7);
        g.fillRect(0, H - 7, W, 7);
        for (let i = 0; i < 30; i++) {
            g.fillStyle = 'rgba(255,255,255,0.35)';
            g.fillRect(rnd() * W, rnd() * H, 20 + rnd() * 40, 2 + rnd() * 3);
        }
    } else if (def.look === 'lava') {
        for (let i = 0; i < 90; i++) blob(rnd() * W, rnd() * H, 1 + rnd() * 4, css(0x1a0d08, 0.5));
        g.strokeStyle = css(def.color2, 0.95);
        g.lineWidth = 1.5;
        for (let i = 0; i < 22; i++) {
            g.beginPath();
            let x = rnd() * W, y = rnd() * H;
            g.moveTo(x, y);
            for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 16; g.lineTo(x, y); }
            g.stroke();
        }
    } else if (def.look === 'ice') {
        for (let i = 0; i < 50; i++) blob(rnd() * W, rnd() * H, 3 + rnd() * 9, css(def.color2, 0.35));
        g.strokeStyle = css(0x4a7f99, 0.45);
        g.lineWidth = 1;
        for (let i = 0; i < 26; i++) {
            g.beginPath();
            g.moveTo(rnd() * W, rnd() * H);
            g.lineTo(rnd() * W, rnd() * H);
            g.stroke();
        }
    } else {
        // rock: craters
        for (let i = 0; i < 70; i++) {
            const x = rnd() * W, y = H * (0.1 + rnd() * 0.8), r = 1.5 + rnd() * 7;
            blob(x, y, r, css(def.color2, 0.8));
            blob(x - r * 0.25, y - r * 0.25, r * 0.7, css(def.color, 0.7));
        }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
}

// Soft round glow on a canvas: white center fading to transparent.
function glowTexture(size = 128) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.14)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(cv);
}

// Ring-shaped halo (bright edge just outside the planet, fading outward).
function haloTexture(size = 256) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const c = size / 2;
    const grd = g.createRadialGradient(c, c, 0, c, c, c);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.3, 'rgba(255,255,255,0.0)');
    grd.addColorStop(0.36, 'rgba(255,255,255,0.75)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(cv);
}

export function createAssets() {
    const geometries = [];
    const materials = [];
    const textures = [];
    const g = (x) => (geometries.push(x), x);
    const m = (x) => (materials.push(x), x);
    const t = (x) => (textures.push(x), x);

    const glowTex = t(glowTexture());
    const haloTex = t(haloTexture());
    return {
        glowTex,
        haloTex,
        sphereGeo: g(new THREE.SphereGeometry(1, 48, 32)),
        circleGeo: g(new THREE.BufferGeometry().setFromPoints(
            Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2), Math.sin((i / 96) * Math.PI * 2), 0))
        )),
        railMat: m(new THREE.LineDashedMaterial({ color: lin(0x5a6a90), dashSize: 0.6, gapSize: 0.5, transparent: true, opacity: 0.55 })),
        boundsMat: m(new THREE.LineDashedMaterial({ color: lin(0x34406a), dashSize: 1.2, gapSize: 0.9, transparent: true, opacity: 0.7 })),
        // probe
        probeGeo: g(new THREE.OctahedronGeometry(0.42, 0)),
        probeMat: m(new THREE.MeshStandardMaterial({ color: lin(0xe8eef5), emissive: lin(0x3a6f8f), roughness: 0.35, metalness: 0.6, flatShading: true })),
        finGeo: g(new THREE.BoxGeometry(1.1, 0.12, 0.12)),
        finMat: m(new THREE.MeshStandardMaterial({ color: lin(0xffb347), emissive: lin(0x4a2a00), roughness: 0.5, metalness: 0.3 })),
        flameGeo: g(new THREE.ConeGeometry(0.22, 1, 10)),
        flameMat: m(new THREE.MeshBasicMaterial({ color: lin(0xffa040), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })),
        // aim arrow
        arrowShaftGeo: g(new THREE.BoxGeometry(1, 0.12, 0.05)),
        arrowHeadGeo: g(new THREE.ConeGeometry(0.32, 0.8, 3)),
        arrowMat: m(new THREE.MeshBasicMaterial({ color: lin(0xfff1a8), transparent: true, opacity: 0.85, depthWrite: false })),
        // target beacon
        ringGeo: g(new THREE.TorusGeometry(1, 0.06, 8, 64)),
        ringMat: m(new THREE.MeshBasicMaterial({ color: lin(0x5ff7d2), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })),
        coreGeo: g(new THREE.IcosahedronGeometry(0.35, 0)),
        coreMat: m(new THREE.MeshStandardMaterial({ color: lin(0x5ff7d2), emissive: lin(0x1fbf96), emissiveIntensity: 1.2, flatShading: true })),
        track: g,
        trackMaterial: m,
        trackTexture: t,
        sprite(color, opacity = 1, tex = glowTex) {
            const mat = m(new THREE.SpriteMaterial({ map: tex, color: lin(color), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
            return new THREE.Sprite(mat);
        },
        dispose() {
            geometries.forEach((x) => x.dispose());
            materials.forEach((x) => x.dispose());
            textures.forEach((x) => x.dispose());
            geometries.length = materials.length = textures.length = 0;
        },
    };
}

// A planet (or star) for a level body. Resources go to the level tracker `lt`.
export function createPlanet(a, def, lt) {
    const group = new THREE.Group();
    const map = lt.texture(paintSurface(def));
    const isStar = def.look === 'star';
    const mat = lt.material(isStar
        ? new THREE.MeshBasicMaterial({ map, color: lin(0xffffff) })
        : new THREE.MeshStandardMaterial({
            map, roughness: def.look === 'gas' ? 0.75 : 0.9, metalness: 0.0,
            emissive: lin(def.look === 'lava' ? def.color2 : 0x000000),
            emissiveMap: def.look === 'lava' ? map : null,
            emissiveIntensity: def.look === 'lava' ? 0.45 : 0,
        }));
    const sphere = new THREE.Mesh(a.sphereGeo, mat);
    sphere.scale.setScalar(def.radius);
    sphere.rotation.x = 0.35; // a little axial tilt toward the camera
    group.add(sphere);

    // atmosphere: a halo just outside the limb plus a wide soft glow
    const halo = new THREE.Sprite(lt.material(new THREE.SpriteMaterial({
        map: a.haloTex, color: lin(def.glow), transparent: true, opacity: isStar ? 0.9 : 0.75,
        blending: THREE.AdditiveBlending, depthWrite: false,
    })));
    halo.scale.setScalar(def.radius * 2 / 0.36 * 1.02);
    halo.position.z = -0.01;
    group.add(halo);
    const glow = new THREE.Sprite(lt.material(new THREE.SpriteMaterial({
        map: a.glowTex, color: lin(def.glow), transparent: true, opacity: isStar ? 0.85 : 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false,
    })));
    glow.scale.setScalar(def.radius * (isStar ? 7 : 4.2));
    glow.position.z = -def.radius - 0.2;
    group.add(glow);
    group.userData = { sphere, halo, glow, spin: 0.15 + (seeded(def.id)() * 0.25) };
    return group;
}

export function createProbe(a) {
    const probe = new THREE.Group();
    const body = new THREE.Group(); // points along +x (the velocity)
    probe.add(body);
    const core = new THREE.Mesh(a.probeGeo, a.probeMat);
    core.scale.set(1.3, 0.8, 0.8);
    body.add(core);
    const fins = new THREE.Mesh(a.finGeo, a.finMat);
    fins.rotation.z = Math.PI / 2;
    fins.position.x = -0.15;
    body.add(fins);
    const flame = new THREE.Mesh(a.flameGeo, a.flameMat);
    flame.rotation.z = Math.PI / 2; // cone tip toward -x
    flame.position.x = -0.95;
    flame.visible = false;
    body.add(flame);
    const glow = a.sprite(0x8fe6ff, 0.9);
    glow.scale.setScalar(2.4);
    probe.add(glow);
    probe.userData = { body, flame, glow };
    return probe;
}

export function createTarget(a) {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(a.ringGeo, a.ringMat);
    group.add(ring);
    const ring2 = new THREE.Mesh(a.ringGeo, a.ringMat);
    ring2.scale.setScalar(0.62);
    group.add(ring2);
    const core = new THREE.Mesh(a.coreGeo, a.coreMat);
    group.add(core);
    const glow = a.sprite(0x5ff7d2, 0.55);
    group.add(glow);
    group.userData = { ring, ring2, core, glow };
    return group;
}

export function createAimArrow(a) {
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(a.arrowShaftGeo, a.arrowMat);
    arrow.add(shaft);
    const head = new THREE.Mesh(a.arrowHeadGeo, a.arrowMat);
    head.rotation.z = -Math.PI / 2; // cone tip toward +x
    arrow.add(head);
    arrow.userData = {
        shaft, head,
        setLength(len) {
            shaft.scale.x = len;
            shaft.position.x = len / 2;
            head.position.x = len + 0.35;
        },
    };
    return arrow;
}

// Glowing ribbon along the flight path. Vertex colours fade toward the tail;
// additive blending turns dark into transparent.
export function createTrail(a, max = 3000) {
    const pts = new Float32Array(max * 2);
    let count = 0;
    const pos = new Float32Array(max * 2 * 3);
    const col = new Float32Array(max * 2 * 3);
    const idx = [];
    for (let i = 0; i < max - 1; i++) {
        const v = i * 2;
        idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    const geo = a.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    const mat = a.trackMaterial(new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.position.z = 0.05;
    const head = new THREE.Color(0x9ff3ff).convertSRGBToLinear();
    const tail = new THREE.Color(0x3a5cff).convertSRGBToLinear();
    const tmp = new THREE.Color();

    function rebuild(width) {
        for (let i = 0; i < count; i++) {
            const i0 = Math.max(0, i - 1), i1 = Math.min(count - 1, i + 1);
            let dx = pts[i1 * 2] - pts[i0 * 2], dy = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
            const l = Math.hypot(dx, dy) || 1;
            // recent part bright and wide, older part a thin steady line
            const age = (count - 1 - i) / 240; // ~4 s to settle
            const k = Math.max(0, 1 - age);
            const w = width * (0.35 + 0.65 * k) * (i === count - 1 ? 0.6 : 1);
            const nx = (-dy / l) * w, ny = (dx / l) * w;
            const x = pts[i * 2], y = pts[i * 2 + 1];
            pos[i * 6] = x + nx; pos[i * 6 + 1] = y + ny; pos[i * 6 + 2] = 0;
            pos[i * 6 + 3] = x - nx; pos[i * 6 + 4] = y - ny; pos[i * 6 + 5] = 0;
            tmp.copy(tail).lerp(head, k);
            const b = 0.35 + 0.65 * k;
            for (const o of [0, 3]) {
                col[i * 6 + o] = tmp.r * b;
                col[i * 6 + o + 1] = tmp.g * b;
                col[i * 6 + o + 2] = tmp.b * b;
            }
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
        geo.setDrawRange(0, Math.max(0, (count - 1) * 6));
    }

    return {
        mesh,
        get count() { return count; },
        points() { return pts.slice(0, count * 2); },
        push(x, y) {
            if (count >= max) return;
            pts[count * 2] = x;
            pts[count * 2 + 1] = y;
            count++;
        },
        update(width = 0.16) { rebuild(width); },
        clear() { count = 0; geo.setDrawRange(0, 0); },
    };
}
