// Asteroid Miner: game loop, simulation and teardown.
// createGame(container, onHud) mounts a WebGL canvas into `container` and
// returns a small control API. Call dispose() when the page is left.
import * as THREE from 'three';
import { ROCK_SIZES, createAssets, createShip, createStarfield, createParticles } from './assets.js';
import { createSound } from './sound.js';

const FIELD_HEIGHT = 40; // world units visible vertically (landscape)
const PORTRAIT_FIELD_WIDTH = 30; // world units visible horizontally (portrait)
const SHIP_RADIUS = 0.9;
const TURN_SPEED = 3.6; // rad/s
const THRUST = 22; // u/s^2
const DRAG = 0.6; // 1/s
const MAX_SPEED = 22;
const FIRE_COOLDOWN = 0.18;
const BOLT_SPEED = 32;
const BOLT_LIFE = 0.75;
const MAX_BOLTS = 8;
// Velocity kick (u/s) opposite to the facing per laser shot. At the fire rate
// this averages ~2.2 u/s^2 (about 10% of THRUST), so thrust always wins.
const RECOIL = 0.4;
const ORE_SCORE = 250;
const ORE_CHANCE = 0.45;
const ORE_LIFE = 10;
const RESPAWN_DELAY = 1.4;
const INVULNERABLE = 2.5;
const START_LIVES = 3;
const BEST_KEY = 'webworks3d.asteroidMiner.best';
// rock "mass" in small-rock units (a large rock is 1 large + 2 medium + 4 small hits)
const ROCK_MASS = { large: 7, medium: 3, small: 1 };

const rand = (a, b) => a + Math.random() * (b - a);

function readBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
}
function writeBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage unavailable */ }
}

export function createGame(container, onHud) {
    // ---------- renderer, scene, camera ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x03040a, 1);
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    camera.position.set(0, 0, 50);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0x8090b0, 0.45));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.25);
    sun.position.set(-6, 9, 12);
    scene.add(sun);

    const assets = createAssets();
    const sound = createSound();
    const stars = createStarfield(assets);
    scene.add(stars);
    const particles = createParticles(assets);
    scene.add(particles.points);
    const ship = createShip(assets);
    ship.scale.setScalar(1.25);
    scene.add(ship);

    let halfW = FIELD_HEIGHT / 2;
    let halfH = FIELD_HEIGHT / 2;
    function resize() {
        const w = Math.max(container.clientWidth, 1);
        const h = Math.max(container.clientHeight, 1);
        if (w >= h) {
            halfH = FIELD_HEIGHT / 2;
            halfW = halfH * (w / h);
        } else {
            // portrait (phones): fix the narrow side so the field is not cramped
            halfW = PORTRAIT_FIELD_WIDTH / 2;
            halfH = halfW * (h / w);
        }
        camera.left = -halfW;
        camera.right = halfW;
        camera.top = halfH;
        camera.bottom = -halfH;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
    }
    resize();

    // ---------- state ----------
    const input = { left: false, right: false, thrust: false, fire: false };
    const rocks = [];
    const bolts = [];
    const ores = [];
    const s = {
        mode: 'start', // start | playing | paused | over
        score: 0, ore: 0, lives: START_LIVES, wave: 0, best: readBest(),
        vx: 0, vy: 0, heading: 0, roll: 0,
        alive: false, respawnTimer: 0, invuln: 0, fireTimer: 0,
        waveTimer: 0, banner: '', bannerTimer: 0, overTimer: 0, time: 0, waveMass: 1,
    };

    function wrap(p, margin) {
        const wx = halfW + margin;
        const wy = halfH + margin;
        if (p.x > wx) p.x = -wx; else if (p.x < -wx) p.x = wx;
        if (p.y > wy) p.y = -wy; else if (p.y < -wy) p.y = wy;
    }

    // ---------- rocks ----------
    function spawnRock(size, x, y, vx, vy) {
        const def = ROCK_SIZES[size];
        const geo = assets.rockGeometries[(Math.random() * assets.rockGeometries.length) | 0];
        const mat = assets.rockMaterials[(Math.random() * assets.rockMaterials.length) | 0];
        const mesh = new THREE.Mesh(geo, mat);
        mesh.scale.setScalar(def.radius);
        mesh.position.set(x, y, 0);
        mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        scene.add(mesh);
        rocks.push({ mesh, size, r: def.radius, vx, vy, sx: rand(-1, 1), sy: rand(-1, 1) });
    }

    function spawnWave(n) {
        const count = Math.min(3 + n, 11);
        const speedK = 1 + 0.07 * (n - 1);
        s.waveMass = count * ROCK_MASS.large;
        for (let i = 0; i < count; i++) {
            // spawn along the field border, away from the ship
            let x, y;
            for (let tries = 0; tries < 20; tries++) {
                if (Math.random() < 0.5) {
                    x = rand(-halfW, halfW);
                    y = Math.random() < 0.5 ? -halfH : halfH;
                } else {
                    x = Math.random() < 0.5 ? -halfW : halfW;
                    y = rand(-halfH, halfH);
                }
                if (Math.hypot(x - ship.position.x, y - ship.position.y) > 12) break;
            }
            const ang = Math.random() * Math.PI * 2;
            const sp = rand(...ROCK_SIZES.large.speed) * speedK;
            spawnRock('large', x, y, Math.cos(ang) * sp, Math.sin(ang) * sp);
        }
    }

    function removeRock(i) {
        scene.remove(rocks[i].mesh);
        rocks.splice(i, 1);
    }

    function breakRock(i, hitVx = 0, hitVy = 0) {
        const r = rocks[i];
        const def = ROCK_SIZES[r.size];
        const { x, y } = r.mesh.position;
        removeRock(i);
        if (s.mode === 'playing') sound.breakRock(r.size);
        particles.burst(x, y, Math.round(10 + def.radius * 8), 0xc9a27a, 6 + def.radius * 2, 0.9);
        particles.burst(x, y, 6, 0xffd9a0, 10, 0.4);
        if (s.mode === 'playing') s.score += def.score;
        if (def.next) {
            const nd = ROCK_SIZES[def.next];
            const base = Math.atan2(r.vy + hitVy * 0.05, r.vx + hitVx * 0.05);
            for (const side of [-1, 1]) {
                const ang = base + side * rand(0.4, 1.0);
                const sp = rand(...nd.speed) * (1 + 0.05 * Math.max(s.wave - 1, 0));
                spawnRock(def.next, x + Math.cos(ang) * nd.radius * 0.6, y + Math.sin(ang) * nd.radius * 0.6,
                    Math.cos(ang) * sp, Math.sin(ang) * sp);
            }
        } else if (s.mode === 'playing' && Math.random() < ORE_CHANCE) {
            spawnOre(x, y, r.vx * 0.3, r.vy * 0.3);
        }
    }

    // ---------- ore ----------
    function spawnOre(x, y, vx, vy) {
        const mesh = new THREE.Group();
        const halo = new THREE.Mesh(assets.oreHaloGeo, assets.oreHaloMat);
        halo.position.z = -0.5;
        const crystal = new THREE.Mesh(assets.oreGeo, assets.oreMat);
        crystal.scale.set(1, 1.6, 1);
        mesh.add(halo, crystal);
        mesh.position.set(x, y, 0.5);
        scene.add(mesh);
        ores.push({ mesh, crystal, vx: vx + rand(-1, 1), vy: vy + rand(-1, 1), life: ORE_LIFE });
    }

    function removeOre(i) {
        scene.remove(ores[i].mesh);
        ores.splice(i, 1);
    }

    // ---------- bolts ----------
    function fire() {
        if (bolts.length >= MAX_BOLTS) return;
        const fx = -Math.sin(s.heading);
        const fy = Math.cos(s.heading);
        const mesh = new THREE.Mesh(assets.boltGeo, assets.boltMat);
        mesh.position.set(ship.position.x + fx * 1.7, ship.position.y + fy * 1.7, 0.2);
        mesh.rotation.z = s.heading;
        scene.add(mesh);
        sound.laser();
        s.vx -= fx * RECOIL;
        s.vy -= fy * RECOIL;
        bolts.push({ mesh, vx: s.vx + fx * BOLT_SPEED, vy: s.vy + fy * BOLT_SPEED, life: BOLT_LIFE });
    }

    function removeBolt(i) {
        scene.remove(bolts[i].mesh);
        bolts.splice(i, 1);
    }

    // ---------- ship ----------
    function respawnShip() {
        ship.position.set(0, 0, 0);
        s.vx = s.vy = 0;
        s.heading = 0;
        s.alive = true;
        s.invuln = INVULNERABLE;
        ship.visible = true;
    }

    function killShip() {
        s.alive = false;
        ship.visible = false;
        particles.burst(ship.position.x, ship.position.y, 50, 0xffa040, 12, 1.2);
        particles.burst(ship.position.x, ship.position.y, 25, 0x6fd3ff, 7, 0.9);
        s.lives -= 1;
        sound.shipLost();
        if (s.lives <= 0) {
            s.overTimer = 1.4;
        } else {
            s.respawnTimer = RESPAWN_DELAY;
        }
    }

    // ---------- flow ----------
    function clearField() {
        while (rocks.length) removeRock(rocks.length - 1);
        while (bolts.length) removeBolt(bolts.length - 1);
        while (ores.length) removeOre(ores.length - 1);
        particles.clear();
    }

    function showBanner(text, t = 2) {
        s.banner = text;
        s.bannerTimer = t;
    }

    function startGame() {
        clearField();
        s.score = 0;
        s.ore = 0;
        s.lives = START_LIVES;
        s.wave = 1;
        s.mode = 'playing';
        s.waveTimer = 0;
        s.overTimer = 0;
        s.respawnTimer = 0;
        respawnShip();
        spawnWave(1);
        showBanner('Wave 1');
        sound.waveStart();
    }

    function saveBest() {
        if (s.score > s.best) {
            s.best = s.score;
            writeBest(s.best);
        }
    }

    function gameOver() {
        s.mode = 'over';
        saveBest();
        sound.silence();
        sound.gameOver();
    }

    // attract mode for the start screen
    ship.visible = false;
    spawnWave(2);

    // ---------- update ----------
    function update(dt) {
        s.time += dt;
        const playing = s.mode === 'playing';

        if (playing && s.alive) {
            const turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
            s.heading += turn * TURN_SPEED * dt;
            s.roll += (turn * 0.5 - s.roll) * Math.min(1, dt * 8);
            if (input.thrust) {
                s.vx += -Math.sin(s.heading) * THRUST * dt;
                s.vy += Math.cos(s.heading) * THRUST * dt;
            }
            const damp = Math.exp(-DRAG * dt);
            s.vx *= damp;
            s.vy *= damp;
            const sp = Math.hypot(s.vx, s.vy);
            if (sp > MAX_SPEED) {
                s.vx *= MAX_SPEED / sp;
                s.vy *= MAX_SPEED / sp;
            }
            ship.position.x += s.vx * dt;
            ship.position.y += s.vy * dt;
            wrap(ship.position, SHIP_RADIUS);
            ship.rotation.z = s.heading;
            const { body, flame } = ship.userData;
            body.rotation.y = -s.roll;
            flame.visible = input.thrust;
            if (input.thrust) {
                const f = 0.75 + Math.random() * 0.5;
                flame.scale.set(f, f * 1.1, f);
            }
            s.fireTimer -= dt;
            if (input.fire && s.fireTimer <= 0) {
                fire();
                s.fireTimer = FIRE_COOLDOWN;
            }
            if (s.invuln > 0) {
                s.invuln -= dt;
                ship.visible = s.invuln <= 0 || Math.floor(s.invuln * 10) % 2 === 0;
            }
        }

        if (playing && !s.alive) {
            if (s.respawnTimer > 0) {
                s.respawnTimer -= dt;
                if (s.respawnTimer <= 0) respawnShip();
            } else if (s.overTimer > 0) {
                s.overTimer -= dt;
                if (s.overTimer <= 0) gameOver();
            }
        }

        // rocks drift and tumble
        for (const r of rocks) {
            r.mesh.position.x += r.vx * dt;
            r.mesh.position.y += r.vy * dt;
            r.mesh.rotation.x += r.sx * dt;
            r.mesh.rotation.y += r.sy * dt;
            wrap(r.mesh.position, r.r);
        }

        // bolts
        for (let i = bolts.length - 1; i >= 0; i--) {
            const b = bolts[i];
            b.life -= dt;
            if (b.life <= 0) { removeBolt(i); continue; }
            b.mesh.position.x += b.vx * dt;
            b.mesh.position.y += b.vy * dt;
            wrap(b.mesh.position, 0.4);
            const bp = b.mesh.position;
            for (let j = rocks.length - 1; j >= 0; j--) {
                const r = rocks[j];
                const dx = bp.x - r.mesh.position.x;
                const dy = bp.y - r.mesh.position.y;
                const rr = r.r * 0.9 + 0.2;
                if (dx * dx + dy * dy < rr * rr) {
                    breakRock(j, b.vx, b.vy);
                    removeBolt(i);
                    break;
                }
            }
        }

        // ore
        for (let i = ores.length - 1; i >= 0; i--) {
            const o = ores[i];
            o.life -= dt;
            if (o.life <= 0) { removeOre(i); continue; }
            o.mesh.position.x += o.vx * dt;
            o.mesh.position.y += o.vy * dt;
            wrap(o.mesh.position, 0.6);
            o.crystal.rotation.y += dt * 2.2;
            o.crystal.rotation.x = Math.sin(s.time * 1.7 + i) * 0.4;
            o.mesh.visible = o.life > 2.5 || Math.floor(o.life * 8) % 2 === 0;
            if (playing && s.alive) {
                const dx = o.mesh.position.x - ship.position.x;
                const dy = o.mesh.position.y - ship.position.y;
                if (dx * dx + dy * dy < 1.7 * 1.7) {
                    particles.burst(o.mesh.position.x, o.mesh.position.y, 18, 0x46f0c8, 6, 0.6);
                    removeOre(i);
                    s.ore += 1;
                    sound.ore();
                    s.score += ORE_SCORE;
                }
            }
        }
        assets.oreMat.emissiveIntensity = 0.7 + Math.sin(s.time * 5) * 0.3;

        // ship vs rocks
        if (playing && s.alive && s.invuln <= 0) {
            for (let j = rocks.length - 1; j >= 0; j--) {
                const r = rocks[j];
                const dx = ship.position.x - r.mesh.position.x;
                const dy = ship.position.y - r.mesh.position.y;
                const rr = r.r * 0.85 + SHIP_RADIUS;
                if (dx * dx + dy * dy < rr * rr) {
                    breakRock(j);
                    killShip();
                    break;
                }
            }
        }

        // next wave
        if (playing && rocks.length === 0 && s.lives > 0) {
            if (s.waveTimer <= 0) {
                s.waveTimer = 1.6;
            } else {
                s.waveTimer -= dt;
                if (s.waveTimer <= 0) {
                    s.wave += 1;
                    spawnWave(s.wave);
                    showBanner(`Wave ${s.wave}`);
                    sound.waveStart();
                }
            }
        }

        if (s.bannerTimer > 0) {
            s.bannerTimer -= dt;
            if (s.bannerTimer <= 0) s.banner = '';
        }

        // continuous sounds: thrust rumble and the background pulse
        sound.setThrust(playing && s.alive && input.thrust);
        let mass = 0;
        for (const r of rocks) mass += ROCK_MASS[r.size];
        sound.updatePulse(dt, playing && s.lives > 0 && rocks.length > 0, mass / s.waveMass);

        particles.update(dt);

        // gentle parallax on the starfield
        stars.position.x = -ship.position.x * 0.04;
        stars.position.y = -ship.position.y * 0.04;
    }

    // ---------- HUD ----------
    let lastHud = '';
    function pushHud() {
        const hud = {
            mode: s.mode, score: s.score, ore: s.ore, lives: s.lives,
            wave: s.wave, best: Math.max(s.best, s.score), banner: s.banner,
        };
        const key = JSON.stringify(hud);
        if (key !== lastHud) {
            lastHud = key;
            onHud(hud);
        }
    }

    // ---------- loop ----------
    let rafId = 0;
    let last = performance.now();
    function frame(now) {
        rafId = requestAnimationFrame(frame);
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        if (s.mode !== 'paused') update(dt);
        renderer.render(scene, camera);
        pushHud();
    }
    rafId = requestAnimationFrame(frame);

    // ---------- public API ----------
    const api = {
        input,
        resize,
        startOrRestart() {
            if (s.mode === 'start' || s.mode === 'over') startGame();
        },
        togglePause() {
            if (s.mode === 'playing') { s.mode = 'paused'; sound.silence(); }
            else if (s.mode === 'paused') { s.mode = 'playing'; last = performance.now(); }
        },
        pause() {
            if (s.mode === 'playing') s.mode = 'paused';
            sound.silence();
        },
        get mode() { return s.mode; },
        // call from a user gesture: creates/resumes the AudioContext
        unlockAudio() { sound.unlock(); },
        get muted() { return sound.muted; },
        setMuted(v) { sound.setMuted(v); },
        dispose() {
            saveBest(); // keep a best score even when leaving mid-game
            if (import.meta.env.DEV && window.__asteroidMiner === api) delete window.__asteroidMiner;
            cancelAnimationFrame(rafId);
            rafId = 0;
            const audioCtx = sound.dispose();
            if (import.meta.env.DEV) window.__asteroidMinerLastAudio = audioCtx;
            clearField();
            scene.clear();
            assets.dispose();
            renderer.renderLists.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
        },
    };
    // Test hook for the dev server only; stripped from production builds.
    if (import.meta.env.DEV) {
        api._debug = { state: s, rocks, ores, bolts, ship, camera, spawnOre, breakRock, fire, sound };
        window.__asteroidMiner = api;
    }
    return api;
}
