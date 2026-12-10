// Six Days: the time-travel craft, modelled procedurally (three.js).
// An original design: a pearl-white lifting body with a long ogive nose, a
// smoked bubble canopy, swept wings with winglets, twin canted fins, two
// engine nacelles and a "chrono ring" arched over the tail. Panel lines and
// markings are drawn into canvas textures; the hull is a clear-coated PBR
// material reflecting the level's environment map. Forward is -z.
import * as THREE from 'three';
import { lin, dotTexture } from './gfx.js';

const L = 4.6; // hull length

// ---------- textures ----------
function hullTextures(a) {
    const W = 1024, H = 512;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const bcv = document.createElement('canvas'); bcv.width = W; bcv.height = H;
    const bx = bcv.getContext('2d');
    // base: warm pearl with a faint lengthwise gradient (v = 0 tail, 1 nose)
    const g = cx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, '#c9ccd2'); g.addColorStop(0.5, '#eef0f3'); g.addColorStop(1, '#f6f6f4');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    bx.fillStyle = '#808080'; bx.fillRect(0, 0, W, H);
    // u = 0 / 1 is the top of the hull, u = 0.5 the belly, 0.25 / 0.75 the flanks
    const band = (u0, u1, color) => { cx.fillStyle = color; cx.fillRect(u0 * W, 0, (u1 - u0) * W, H); };
    // graphite belly and a dark dorsal spine panel
    band(0.38, 0.62, '#2a2e35');
    band(0, 0.06, '#353a42'); band(0.94, 1, '#353a42');
    cx.fillStyle = 'rgba(42,46,53,0.9)'; cx.fillRect(0, 0, W * 0.12, H * 0.28); cx.fillRect(W * 0.88, 0, W * 0.12, H * 0.28);
    // accent stripes along both flanks: amber and a thin cyan pinstripe
    for (const u of [0.25, 0.75]) {
        cx.fillStyle = '#e8892a'; cx.fillRect(u * W - 10, H * 0.08, 20, H * 0.62);
        cx.fillStyle = '#38d6e8'; cx.fillRect(u * W + (u < 0.5 ? 14 : -18), H * 0.08, 4, H * 0.62);
    }
    // nose tip: dark sensor cap
    cx.fillStyle = '#23272e'; cx.fillRect(0, 0, W, H * 0.035);
    // panel lines (dark lines in the colour, grooves in the bump map)
    const line = (x0, y0, x1, y1, w = 2) => {
        cx.strokeStyle = 'rgba(30,34,40,0.55)'; cx.lineWidth = w;
        cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
        bx.strokeStyle = '#3a3a3a'; bx.lineWidth = w + 1;
        bx.beginPath(); bx.moveTo(x0, y0); bx.lineTo(x1, y1); bx.stroke();
    };
    // rings around the hull
    for (const v of [0.12, 0.3, 0.47, 0.62, 0.78, 0.9]) line(0, H * (1 - v), W, H * (1 - v));
    // lengthwise seams
    for (const u of [0.08, 0.36, 0.42, 0.58, 0.64, 0.92]) line(u * W, H * 0.1, u * W, H * 0.88);
    // hatches and access panels
    const panel = (u, v, w, h) => {
        const x = u * W, y = H * (1 - v);
        cx.strokeStyle = 'rgba(30,34,40,0.6)'; cx.lineWidth = 2; cx.strokeRect(x, y, w, h);
        bx.strokeStyle = '#3a3a3a'; bx.lineWidth = 3; bx.strokeRect(x, y, w, h);
    };
    panel(0.45, 0.42, 92, 40); panel(0.53, 0.42, 30, 40); panel(0.3, 0.7, 60, 26); panel(0.66, 0.7, 60, 26);
    panel(0.13, 0.55, 46, 70); panel(0.82, 0.55, 46, 70);
    // rivets
    cx.fillStyle = 'rgba(40,44,50,0.45)';
    for (const v of [0.3, 0.62]) for (let u = 0.02; u < 1; u += 0.018) cx.fillRect(u * W, H * (1 - v) + 5, 2, 2);
    // markings: chevrons and a small craft code on both flanks
    cx.fillStyle = 'rgba(30,34,40,0.8)';
    cx.font = 'bold 26px sans-serif';
    cx.save(); cx.translate(0.31 * W, H * 0.5); cx.rotate(-Math.PI / 2); cx.fillText('TX-01', 0, 0); cx.restore();
    cx.save(); cx.translate(0.69 * W + 24, H * 0.5 - 70); cx.rotate(Math.PI / 2); cx.fillText('TX-01', 0, 0); cx.restore();
    for (let i = 0; i < 3; i++) {
        cx.fillStyle = i === 0 ? '#e8892a' : 'rgba(232,137,42,0.6)';
        cx.beginPath(); const y = H * 0.2 + i * 18, x = 0.5 * W;
        cx.moveTo(x - 40, y + 14); cx.lineTo(x, y); cx.lineTo(x + 40, y + 14); cx.lineTo(x + 40, y + 20); cx.lineTo(x, y + 6); cx.lineTo(x - 40, y + 20); cx.fill();
    }
    const map = a.trackTexture(new THREE.CanvasTexture(cv));
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 4;
    const bump = a.trackTexture(new THREE.CanvasTexture(bcv));
    return { map, bump };
}

// a small panel texture for the wings and fins
function wingTexture(a) {
    const S = 256;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#eceef1'; cx.fillRect(0, 0, S, S);
    cx.strokeStyle = 'rgba(30,34,40,0.22)'; cx.lineWidth = 1.2;
    for (let i = 1; i < 4; i++) { cx.beginPath(); cx.moveTo(i * S / 4, 0); cx.lineTo(i * S / 4 - 30, S); cx.stroke(); }
    cx.beginPath(); cx.moveTo(0, S * 0.55); cx.lineTo(S, S * 0.48); cx.stroke();
    cx.fillStyle = '#e8892a'; cx.fillRect(0, S * 0.86, S, S * 0.05);
    const t = a.trackTexture(new THREE.CanvasTexture(cv));
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

// ---------- geometry helpers ----------
// lathe along the z axis (profile: [r, t] with t 0 = tail, 1 = nose)
function latheZ(a, ctrl, length, segs = 56, steps = 64) {
    const curve = new THREE.SplineCurve(ctrl.map(([r, t]) => new THREE.Vector2(r, t * length)));
    const pts = curve.getPoints(steps).map((p) => new THREE.Vector2(Math.max(0.0001, p.x), p.y));
    const g = new THREE.LatheGeometry(pts, segs);
    g.rotateX(-Math.PI / 2); // lathe y -> -z (nose forward)
    return a.track(g);
}
// an extruded, bevelled planform: pts in (span x, chord z)
function plate(a, pts, thick, bevel = 0.025) {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
    g.translate(0, 0, -thick / 2);
    g.rotateX(Math.PI / 2); // shape y -> z, extrusion -> -y
    g.computeVertexNormals();
    return a.track(g);
}

export function createCraftModel(a, { envMap = null } = {}) {
    const group = new THREE.Group(); // positioned by the view (yaw, place)
    const body = new THREE.Group(); // bank, pitch and hover wobble
    group.add(body);
    const tex = hullTextures(a);
    const wingTex = wingTexture(a);
    const hullMat = a.trackMaterial(new THREE.MeshPhysicalMaterial({
        color: lin(0xd4dce6), map: tex.map, bumpMap: tex.bump, bumpScale: 0.012,
        metalness: 0.25, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, envMap, envMapIntensity: 1.2,
    }));
    const wingMat = a.trackMaterial(new THREE.MeshPhysicalMaterial({
        color: lin(0xd4dce6), map: wingTex, metalness: 0.3, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap, envMapIntensity: 1.1,
    }));
    const darkMat = a.trackMaterial(new THREE.MeshPhysicalMaterial({
        color: lin(0x2b3038), metalness: 0.85, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, envMap, envMapIntensity: 1.3,
    }));
    const metalMat = a.trackMaterial(new THREE.MeshStandardMaterial({ color: lin(0x9aa3ad), metalness: 1, roughness: 0.22, envMap, envMapIntensity: 1.4 }));
    const glassMat = a.trackMaterial(new THREE.MeshPhysicalMaterial({
        color: lin(0x0b1826), metalness: 0.2, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.0,
        envMap, envMapIntensity: 2.6, transparent: true, opacity: 0.93,
    }));
    const glowMat = (c, k = 1) => a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(c).multiplyScalar(k), toneMapped: false }));

    // ---- hull: a flattened lathe, wide and low ----
    const hull = new THREE.Mesh(latheZ(a, [[0.2, 0], [0.4, 0.05], [0.55, 0.18], [0.6, 0.38], [0.56, 0.58], [0.42, 0.75], [0.24, 0.88], [0.1, 0.96], [0.0, 1.0]], L), hullMat);
    hull.scale.set(1.05, 0.58, 1);
    hull.position.z = L * 0.42;
    body.add(hull);
    // a dorsal spine fairing behind the canopy
    const spine = new THREE.Mesh(latheZ(a, [[0.05, 0], [0.16, 0.2], [0.2, 0.55], [0.14, 0.85], [0.02, 1]], 2.1, 24, 24), hullMat);
    spine.scale.set(0.9, 1.0, 1);
    spine.position.set(0, 0.26, 1.45);
    body.add(spine);
    // belly keel
    const keel = new THREE.Mesh(latheZ(a, [[0.04, 0], [0.18, 0.2], [0.22, 0.6], [0.12, 0.9], [0.02, 1]], 2.6, 24, 24), darkMat);
    keel.scale.set(1.4, 0.55, 1);
    keel.position.set(0, -0.28, 1.0);
    body.add(keel);

    // ---- canopy: a smoked bubble with a frame ----
    const canopyGeo = a.track(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2));
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.scale.set(0.34, 0.3, 0.95);
    canopy.position.set(0, 0.18, -0.55);
    body.add(canopy);
    // frame: a thin rim along the canopy base and a centre bow
    const rimCurve = new THREE.EllipseCurve(0, 0, 0.35, 0.97, 0, Math.PI * 2);
    const rimPts = rimCurve.getPoints(64).map((p) => new THREE.Vector3(p.x, 0, p.y));
    const rim = new THREE.Mesh(a.track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 96, 0.022, 8, true)), darkMat);
    rim.position.set(0, 0.185, -0.55);
    body.add(rim);
    const bowPts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI; bowPts.push(new THREE.Vector3(Math.cos(t) * 0.345, Math.sin(t) * 0.305, -0.05)); }
    const bow = new THREE.Mesh(a.track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bowPts), 32, 0.02, 6)), darkMat);
    bow.position.set(0, 0.18, -0.55);
    body.add(bow);
    // instrument glow behind the glass
    const dash = new THREE.Mesh(a.track(new THREE.PlaneGeometry(0.4, 0.12)), glowMat(0x3fd8ff, 0.8));
    dash.position.set(0, 0.24, -0.95); dash.rotation.x = -0.9;
    body.add(dash);

    // a fin standing up: pts in (chord z forward+, height y), extruded along x
    const finGeo = (pts, thick) => {
        const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
        const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 3, curveSegments: 6 });
        g.translate(0, 0, -thick / 2);
        g.rotateY(Math.PI / 2); // shape x -> -z (forward), extrusion -> x
        g.computeVertexNormals();
        return a.track(g);
    };

    // ---- wings: a blended delta with winglets ----
    const wingPts = [[0.35, -0.55], [1.1, 0.55], [2.15, 1.28], [2.22, 1.62], [2.0, 1.78], [0.35, 1.95]];
    for (const side of [1, -1]) {
        const w = new THREE.Mesh(plate(a, wingPts.map(([x, z]) => [x * side, z]), 0.075), wingMat);
        w.position.set(0, -0.1, 0.35);
        w.rotation.z = side * 0.05; // dihedral
        body.add(w);
        // dark leading-edge cuff
        const cuff = new THREE.Mesh(plate(a, [[0.35, -0.55], [2.15, 1.28], [2.12, 1.42], [0.35, -0.3]].map(([x, z]) => [x * side, z]), 0.085, 0.015), darkMat);
        cuff.position.set(0, -0.1, 0.35);
        cuff.rotation.z = side * 0.05;
        body.add(cuff);
        // winglet at the tip, swept and canted outwards
        const wl = new THREE.Mesh(finGeo([[0, 0], [-0.55, 0], [-0.62, 0.5], [-0.36, 0.5]], 0.045), darkMat);
        wl.position.set(side * 2.2, -0.0, 1.45 + 0.35 - 0.1);
        wl.rotation.z = -side * 0.35;
        body.add(wl);
    }

    // ---- twin canted tail fins ----
    for (const side of [1, -1]) {
        const fin = new THREE.Mesh(finGeo([[0, 0], [-0.95, 0], [-1.05, 0.62], [-0.72, 0.66]], 0.05), wingMat);
        fin.position.set(side * 0.36, 0.14, 1.45);
        fin.rotation.z = -side * 0.42;
        body.add(fin);
    }

    // ---- engine nacelles under the wing roots ----
    const nozzles = [];
    const nozzleMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x6fe6ff).multiplyScalar(1.4), toneMapped: false }));
    const ringMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x4fe3ff).multiplyScalar(1.3), toneMapped: false }));
    for (const side of [1, -1]) {
        const nac = new THREE.Mesh(latheZ(a, [[0.14, 0], [0.22, 0.05], [0.25, 0.3], [0.24, 0.7], [0.19, 0.92], [0.12, 1]], 2.0, 36, 32), darkMat);
        nac.position.set(side * 0.78, -0.12, 2.45);
        nac.scale.set(1, 0.85, 1);
        body.add(nac);
        const intake = new THREE.Mesh(a.track(new THREE.TorusGeometry(0.13, 0.035, 10, 28)), metalMat);
        intake.position.set(side * 0.78, -0.12, 0.47);
        intake.scale.set(1, 0.85, 1);
        body.add(intake);
        const intakeDark = new THREE.Mesh(a.track(new THREE.CircleGeometry(0.13, 20)), darkMat);
        intakeDark.position.set(side * 0.78, -0.12, 0.5);
        intakeDark.rotation.y = Math.PI;
        body.add(intakeDark);
        // nozzle: a metal bell around a recessed glowing core and ring
        const bell = new THREE.Mesh(latheZ(a, [[0.22, 0], [0.2, 0.5], [0.15, 1]], 0.3, 28, 8), metalMat);
        bell.material = a.trackMaterial(metalMat.clone()); bell.material.side = THREE.DoubleSide;
        bell.position.set(side * 0.78, -0.12, 2.72);
        body.add(bell);
        const core = new THREE.Mesh(a.track(new THREE.CircleGeometry(0.12, 24)), nozzleMat);
        core.position.set(side * 0.78, -0.12, 2.6);
        body.add(core);
        const ring = new THREE.Mesh(a.track(new THREE.TorusGeometry(0.165, 0.014, 8, 28)), ringMat);
        ring.position.set(side * 0.78, -0.12, 2.66);
        body.add(ring);
        nozzles.push(new THREE.Vector3(side * 0.78, -0.12, 2.75));
    }

    // ---- the chrono ring: a halo around the rear hull on four struts ----
    const ringGroup = new THREE.Group();
    ringGroup.position.set(0, 0.02, 1.25);
    ringGroup.scale.set(0.98, 0.66, 1);
    const halo = new THREE.Mesh(a.track(new THREE.TorusGeometry(0.98, 0.07, 14, 80)), darkMat);
    ringGroup.add(halo);
    const archGlowMat = a.trackMaterial(new THREE.MeshBasicMaterial({ color: lin(0x5ef0ff).multiplyScalar(1.5), toneMapped: false, transparent: true, opacity: 0.95 }));
    const haloGlow = new THREE.Mesh(a.track(new THREE.TorusGeometry(0.98, 0.022, 8, 80)), archGlowMat);
    haloGlow.position.z = -0.065;
    ringGroup.add(haloGlow);
    for (let i = 0; i < 4; i++) {
        const an = Math.PI / 4 + i * Math.PI / 2;
        const strut = new THREE.Mesh(a.track(new THREE.BoxGeometry(0.06, 0.5, 0.12)), metalMat);
        strut.position.set(Math.cos(an) * 0.72, Math.sin(an) * 0.72, 0);
        strut.rotation.z = an - Math.PI / 2;
        ringGroup.add(strut);
    }
    body.add(ringGroup);

    // ---- lights ----
    const dot = dotTexture(a);
    const sprite = (color, size, k = 1) => {
        const m = a.trackMaterial(new THREE.SpriteMaterial({ map: dot, color: lin(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
    };
    const navL = sprite(0xff3030, 0.5, 2), navR = sprite(0x30ff60, 0.5, 2), strobe = sprite(0xffffff, 0.7, 2);
    navL.position.set(-2.38, -0.02, 1.4); navR.position.set(2.38, -0.02, 1.4); strobe.position.set(0, 0.55, 2.2);
    body.add(navL, navR, strobe);
    const lens = new THREE.Mesh(a.track(new THREE.SphereGeometry(0.06, 12, 8)), glowMat(0xffffff, 1.5));
    for (const side of [1, -1]) { const l = lens.clone(); l.position.set(side * 0.2, -0.2, -1.55); body.add(l); }
    // exhaust glow and plumes
    const plumes = [];
    for (const n of nozzles) {
        const g = sprite(0x6fe8ff, 0.8, 0.9);
        g.position.copy(n);
        body.add(g);
        const coneMat = a.trackMaterial(new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            uniforms: { uK: { value: 0.6 }, uT: { value: 0 } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
            fragmentShader: /* glsl */ `
                varying vec2 vUv; uniform float uK, uT;
                void main() {
                    float along = vUv.y; // 1 at the nozzle, 0 at the tip
                    float flick = 0.85 + 0.15 * sin(uT * 60.0 + vUv.x * 20.0);
                    float a = pow(along, 1.6) * uK * flick;
                    vec3 c = mix(vec3(0.2, 0.55, 1.0), vec3(0.75, 0.98, 1.0), pow(along, 3.0));
                    gl_FragColor = vec4(c * a, 1.0);
                }`,
        }));
        const coneGeo = a.track(new THREE.ConeGeometry(0.15, 1.6, 16, 1, true));
        coneGeo.rotateX(-Math.PI / 2); // tip toward +z (behind)
        coneGeo.translate(0, 0, 0.8);
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.copy(n);
        body.add(cone);
        plumes.push({ glow: g, cone, mat: coneMat });
    }

    // the searchlight: a spot under the nose plus a faint visible beam
    const spot = new THREE.SpotLight(lin(0xfff2d8), 0, 70, 0.36, 0.55, 1.2);
    spot.position.set(0, -0.25, -1.6);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -6, -14);
    body.add(spot, spotTarget);
    spot.target = spotTarget;
    const beamMat = a.trackMaterial(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uK;
            void main() {
                float edge = pow(abs(dot(vN, vV)), 1.5);
                float a = uK * vUv.y * vUv.y * edge * 0.22;
                gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a, 1.0);
            }`,
    }));
    const beamGeo = a.track(new THREE.ConeGeometry(5.2, 16, 24, 1, true));
    beamGeo.translate(0, -8, 0); // apex at the origin
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(spot.position);
    // aim the cone's -y axis along the spot direction
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), spotTarget.position.clone().sub(spot.position).normalize());
    beam.visible = false;
    body.add(beam);

    group.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });

    let time = 0, lightK = 0;
    return {
        group, body, spot, beam,
        nozzlesWorld(out) { return nozzles.map((n, i) => (out[i] || new THREE.Vector3()).copy(n).applyMatrix4(body.matrixWorld)); },
        // state: { bank, pitch, thrust 0..1, boost 0..1, light bool, wet bool }
        update(dt, st) {
            time += dt;
            body.rotation.z = st.bank || 0;
            body.rotation.x = st.pitch || 0;
            body.position.y = Math.sin(time * 1.7) * 0.06 + Math.sin(time * 2.9) * 0.025;
            body.rotation.z += Math.sin(time * 1.3) * 0.015;
            const k = 0.35 + 0.65 * (st.thrust || 0) + (st.boost || 0) * 1.2;
            for (const p of plumes) {
                p.mat.uniforms.uK.value = st.wet ? 0.1 : k;
                p.mat.uniforms.uT.value = time;
                p.cone.scale.set(1 + (st.boost || 0) * 0.5, 1 + (st.boost || 0) * 0.5, 0.4 + k * 0.9);
                const s = 0.45 + k * 0.45;
                p.glow.scale.set(s, s, 1);
            }
            archGlowMat.opacity = 0.75 + 0.25 * Math.sin(time * 3.1);
            // blinking nav lights and a double strobe
            const blink = (time % 1.2) < 0.08 || ((time % 1.2) > 0.16 && (time % 1.2) < 0.22);
            strobe.visible = blink;
            navL.material.opacity = navR.material.opacity = 0.75 + 0.25 * Math.sin(time * 4);
            lightK += ((st.light ? 1 : 0) - lightK) * Math.min(1, dt * 10);
            spot.intensity = lightK * 6;
            beamMat.uniforms.uK.value = lightK * (st.wet ? 0.4 : 1);
            beam.visible = lightK > 0.02;
        },
    };
}
