// Six Days, day 1: the volcanic islands and the sea floor (three.js).
// Meshes are displaced on the CPU with the same height function the logic
// uses. Vertex colours paint basalt, ash, wet shore, sulphur and rust
// around the hot pools, oxidised crater rims and mineral halos around the
// vents; a glow attribute lights lava cracks at the craters. A tiled rock
// normal map (world-space UVs) adds close-up detail. Under water, colour
// fades into the water column.
import * as THREE from 'three';
import { lin } from './gfx.js';
import { fbm, ridged } from './world.js';

const C = {
    basalt: lin(0x2b2927), ash: lin(0x58534e), dark: lin(0x1b1a19), wet: lin(0x0f0f10),
    sulfur: lin(0xd8b43a), ochre: lin(0xa8621f), rust: lin(0x6e2d16), white: lin(0xd9d2c0),
    floor: lin(0x1d2126), floor2: lin(0x2c2a26), sand: lin(0x3b3833),
};
const tmp = new THREE.Color(), tmp2 = new THREE.Color();

function colorAt(world, x, h, z, slope, sites, extra) {
    const n = fbm(x * 0.09, z * 0.09, 77, 3), r = ridged(x * 0.05, z * 0.05, 5, 3);
    if (h < -0.8) {
        tmp.copy(C.floor).lerp(C.floor2, n);
        // mineral halos around vents and pools
        for (const s of sites) {
            const d = Math.hypot(x - s.x, z - s.z) / (s.r * 2.4);
            if (d < 1) { tmp2.copy(s.halo || C.ochre); tmp.lerp(tmp2, (1 - d) * (1 - d) * 0.6); if (d < 0.45) tmp.lerp(C.white, (0.45 - d) * 0.5); }
        }
        return tmp;
    }
    if (h < 1.0) return tmp.copy(C.wet).lerp(C.sand, n * 0.5 * (1 - slope));
    // land: basalt to ash by noise, darker on cliffs, lighter on ridges
    tmp.copy(C.basalt).lerp(C.ash, Math.max(0, n - 0.35) * 1.4 * (1 - slope));
    tmp.lerp(C.dark, Math.min(1, slope * 1.3));
    tmp.lerp(C.ash, r * 0.25);
    for (const p of world.pools) {
        const d = Math.hypot(x - p.x, z - p.z) / p.r;
        if (d < 3.2) {
            if (d > 1.0 && d < 1.7) tmp.lerp(C.white, (1 - Math.abs(d - 1.3) / 0.4) * 0.55);
            else if (d >= 1.7) tmp.lerp(d < 2.4 ? C.sulfur : C.ochre, (1 - (d - 1.7) / 1.5) * 0.65 * (0.6 + 0.4 * n));
        }
    }
    for (const isl of world.islands) {
        const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
        if (d < 0.32) tmp.lerp(C.rust, (0.32 - d) / 0.32 * 0.7 * (0.5 + n));
    }
    if (extra) extra(tmp, x, h, z);
    return tmp;
}

function glowAt(world, x, h, z) {
    let g = 0;
    for (const isl of world.islands) {
        const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
        if (d > 0.3 || isl.h < 30) continue;
        const crack = ridged(x * 0.22, z * 0.22, isl.seed + 3, 2);
        g = Math.max(g, Math.max(0, crack - 0.72) * 4 * (1 - d / 0.3));
    }
    return g;
}

function displaced(a, world, cx, cz, size, segs, drop, sites, opts) {
    const own = opts.colorAt; // a level's own land (days 3 to 6): colours for era 0, and era 1 (colorAtB)
    const g = new THREE.PlaneGeometry(size, size, segs, segs);
    g.rotateX(-Math.PI / 2);
    g.translate(cx, 0, cz);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        p.setY(i, world.height(x, z) - drop);
        uv.setXY(i, x / 11, z / 11);
    }
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    const col = new Float32Array(p.count * 3), glow = new Float32Array(p.count);
    const colB = opts.colorAtB ? new Float32Array(p.count * 3) : null;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) + drop, z = p.getZ(i);
        const slope = 1 - Math.min(1, Math.max(0, (nrm.getY(i) - 0.55) / 0.4));
        const c = own ? own(x, y, z, slope) : colorAt(world, x, y, z, slope, sites, opts.extra);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        if (colB) { const b = opts.colorAtB(x, y, z, slope); colB[i * 3] = b.r; colB[i * 3 + 1] = b.g; colB[i * 3 + 2] = b.b; }
        glow[i] = opts.lava && !own ? glowAt(world, x, y, z) : 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (colB) g.setAttribute('colorB', new THREE.BufferAttribute(colB, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    return a.track(g);
}

// ext (optional, a level's additions): { uniforms, decl, color (GLSL that
// may change diffuseColor.rgb, with vWPos and vWN), colorAt(x, h, z, slope)
// and colorAtB (a level's own vertex colours, before and after its time
// jump; uEra blends them), maxSegs (finer land meshes) }
export function createTerrain(a, world, { sites = [], rockNormal, shared, look, ext = {} }) {
    const uniforms = { uTime: { value: 0 }, uWaterCol: { value: look.waterFog.clone() }, uLava: { value: look.lava ?? 1 }, uEra: { value: 0 }, ...(ext.uniforms || {}) };
    const two = !!ext.colorAtB;
    const mat = a.trackMaterial(new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.93, metalness: 0, normalMap: rockNormal, normalScale: new THREE.Vector2(0.45, 0.45),
        envMapIntensity: 0.35,
    }));
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms, { uLamp: shared.uLamp, uLampDir: shared.uLampDir });
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow; varying vec3 vWPos; varying vec3 vWN;' + (two ? '\nattribute vec3 colorB; varying vec3 vColorB;' : ''))
            .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGlow = glow; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);' + (two ? '\nvColorB = colorB;' : ''));
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGlow; varying vec3 vWPos; varying vec3 vWN; uniform float uTime, uLava, uEra; uniform vec3 uWaterCol; uniform vec4 uLamp; uniform vec3 uLampDir;\n' + (two ? 'varying vec3 vColorB;\n' : '') + (ext.decl || ''))
            .replace('#include <color_fragment>', (two ? 'diffuseColor.rgb *= mix(vColor, vColorB, uEra);' : '#include <color_fragment>') + '\n' + (ext.color || ''))
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                float pulse = 0.75 + 0.25 * sin(uTime * 1.7 + vWPos.x * 0.3) * sin(uTime * 1.1 + vWPos.z * 0.2);
                totalEmissiveRadiance += vec3(1.0, 0.28, 0.04) * vGlow * pulse * 2.2 * uLava;`)
            .replace('#include <output_fragment>', `
                // the searchlight (cheap: no shadows) and the water column
                if (uLamp.w > 0.0) {
                    vec3 toP = vWPos - uLamp.xyz; float dl = length(toP);
                    float cone = smoothstep(0.93, 0.975, dot(toP / dl, uLampDir));
                    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.94, 0.82) * uLamp.w * cone * 0.75 / (1.0 + dl * dl * 0.006) * max(dot(vWN, -toP / dl), 0.0);
                }
                float under = max(0.0, -vWPos.y);
                outgoingLight = mix(uWaterCol, outgoingLight, exp(-under * 0.16));
                #include <output_fragment>`);
    };
    const group = new THREE.Group();
    // the sea floor, a little below the island meshes where they overlap
    const own = { colorAt: ext.colorAt, colorAtB: ext.colorAtB };
    if (world.continental) {
        // an open continent: a fine mesh over the play area and a coarse ring
        // round it out past the fog, whose inner part sinks out of sight
        // under the fine one
        const segs = Math.round((ext.maxSegs || 150) * 1.35);
        group.add(new THREE.Mesh(displaced(a, world, 0, 0, world.radius * 2 + 100, segs, 0, sites, { lava: false, extra: look.extra, ...own }), mat));
        const far = displaced(a, world, 0, 0, 2800, 140, 0.35, sites, { lava: false, extra: look.extra, ...own });
        const p = far.attributes.position, inner = world.radius + 40;
        for (let i = 0; i < p.count; i++) if (Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) < inner) p.setY(i, p.getY(i) - 40);
        far.computeVertexNormals();
        group.add(new THREE.Mesh(far, mat));
        return { group, uniforms, update(dt, t) { uniforms.uTime.value = t; } };
    }
    group.add(new THREE.Mesh(displaced(a, world, 0, 0, 700, 175, 0.35, sites, { lava: false, extra: look.extra, ...own }), mat));
    for (const isl of world.islands) {
        const size = isl.r * 2.75 * Math.max(isl.stretch, 1 / isl.stretch);
        const segs = Math.min(ext.maxSegs || 150, Math.round(size / 1.05));
        group.add(new THREE.Mesh(displaced(a, world, isl.x, isl.z, size, segs, 0, sites, { lava: true, extra: look.extra, ...own }), mat));
    }
    return { group, uniforms, update(dt, t) { uniforms.uTime.value = t; } };
}
