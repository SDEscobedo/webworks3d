// Day 1-A view, "Dark Waters": a dark, hazy early Earth under bombardment.
// Black heaving ocean, smoking volcanic islands, lightning in the haze and
// faint glowing vent fields on the shallow sea floor.
import * as THREE from 'three';
import { lin } from './gfx.js';
import { createFlightView } from './flightView.js';

export function darkLook() {
    const sunDir = new THREE.Vector3(0.55, 0.12, -0.83).normalize(); // a dull glow low in the haze
    return {
        sunDir, sunCol: lin(0x8a3e1c), sunK: 0.5, sunDisk: 0,
        skyTop: lin(0x141119), skyHor: lin(0x5e3a24), skyLow: lin(0x3a271c),
        cloud: lin(0x141117), cloudLit: lin(0x47301f), cover: 0.78,
        fogColor: lin(0x3a271c), fogDensity: 0.0062, underFog: lin(0x041512),
        deep: lin(0x05090c), shallow: lin(0x10282a), foam: lin(0x8c9196), amb: 0.5, waveAmp: 0.9, under: lin(0x062520),
        waterFog: lin(0x031110), lifeAmb: 0.18, lifeSun: 0.15, ventGlow: 0.55,
        hemiSky: lin(0x5a5478), hemiGround: lin(0x2a1a10), hemiK: 0.7, keyCol: lin(0xffc09a), keyK: 0.5,
        shadow: 0.35, ash: true, lava: 1, exposure: 1.35,
        env: { top: 0x101018, horizon: 0x4a2c1c, bottom: 0x060505, spots: [{ dir: [0.55, 0.12, -0.83], color: 0xff7a3a, size: 0.25, power: 3 }, { dir: [-0.6, 0.5, 0.4], color: 0x8890c0, size: 0.35, power: 1.2 }] },
    };
}

export function createDay1AView(a, scene, camera, sim, renderer, quality) {
    return createFlightView(a, scene, camera, sim, renderer, darkLook(), quality, {
        create() {
            return {
                markers(add) {
                    if (sim.portal) add(sim.portal.x, sim.portal.y, sim.portal.z, 'portal', '#7ff6ff', 'Time portal');
                },
            };
        },
    });
}
