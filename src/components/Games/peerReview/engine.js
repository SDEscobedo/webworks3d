import { HEIGHT, WIDTH, levels } from './levels.js';

const GRAVITY = 0.36;
const STEP = 1000 / 60;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const approach = (value, target, speed) => value + clamp(target - value, -speed, speed);
const overlaps = (a, b) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const onScreen = (state, x, margin = 30) => x >= state.camera - margin && x < state.camera + WIDTH + margin;

export function createGame(sound) {
    const state = { phase: 'title', ticks: 0, levelIndex: 0, lives: 3, dataCollected: 0, shield: false, papers: 0 };
    const held = new Set();
    const pressed = new Set();
    let lastTime;
    let accumulated = 0;

    function respawn() {
        const [x, floor] = state.spawn;
        state.hero = {
            x, y: floor - 20, w: 12, h: 20, vx: 0, vy: 0, face: 1, ground: true,
            coyote: 0, buffer: 0, invincible: 70, coffee: 0, throwDelay: 0, recoil: 0, guide: 0,
        };
        state.camera = clamp(x - 88, 0, state.level.width - WIDTH);
        state.shots = [];
        state.effects = [];
    }

    function load(index) {
        state.levelIndex = index;
        state.level = levels[index];
        state.elapsed = 0;
        state.respawnDelay = 0;
        state.message = '';
        state.messageTime = 0;
        state.spawn = [28, state.level.ground[0][1]];
        state.checkpoint = null;
        state.enemies = state.level.enemies.map(([kind, x, floor, min, max]) => {
            const boss = kind === 'guru';
            const w = boss ? 27 : 14;
            const h = boss ? 32 : 19;
            return { kind, x, y: floor - h, w, h, min, max: max - w, face: -1,
                hp: boss ? 3 : 1, cooldown: 45, stagger: 0 };
        });
        state.items = state.level.items.map(([kind, x, y]) => ({ kind, x, y, taken: false }));
        respawn();
    }

    function clearInput() {
        held.clear();
        pressed.clear();
    }

    function action() {
        switch (state.phase) {
        case 'title':
        case 'over':
        case 'win':
            Object.assign(state, { lives: 3, dataCollected: 0, shield: false, papers: 0 });
            load(0);
            break;
        case 'complete':
            load(state.levelIndex + 1);
            break;
        case 'paused':
            break;
        default:
            return;
        }
        state.phase = 'playing';
        clearInput();
        sound('start');
    }

    function pause() {
        if (state.phase === 'playing') {
            state.phase = 'paused';
            clearInput();
        } else if (state.phase === 'paused') {
            action();
        }
    }

    function input(key, down) {
        if (down && !held.has(key)) pressed.add(key);
        if (down) held.add(key);
        else held.delete(key);
    }

    function notify(text, frames = 100) {
        state.message = text;
        state.messageTime = frames;
    }

    function burst(kind, x, y, face = 1) {
        state.effects.push({ kind, x, y, face, age: 0 });
    }

    function hurt(direction) {
        const p = state.hero;
        if (p.invincible > 0 || state.respawnDelay) return;
        if (state.shield) {
            state.shield = false;
            p.invincible = 100;
            p.recoil = 13;
            p.vx = direction * 2.4;
            p.vy = -3.4;
            p.ground = false;
            burst('paper', p.x + 6, p.y + 7);
            notify('NOTEBOOK TOOK THE HIT');
            sound('bump');
            return;
        }
        loseLife();
    }

    function loseLife() {
        state.lives -= 1;
        burst('mist', state.hero.x + 6, state.hero.y + 9);
        sound('retry');
        if (state.lives === 0) {
            state.phase = 'over';
            clearInput();
        } else {
            state.respawnDelay = 38;
            notify('BACK TO THE DRAFT', 70);
        }
    }

    function settleEnemy(enemy) {
        if (enemy.stagger || enemy.hp === 0) return false;
        enemy.hp -= 1;
        enemy.stagger = enemy.hp ? 32 : 0;
        const x = enemy.x + enemy.w / 2;
        burst(enemy.hp ? 'mist' : 'foil', x, enemy.y + 2, enemy.face);
        if (!enemy.hp) {
            burst('paper', x, enemy.y + 8);
            if (enemy.kind === 'guru') notify('THE GURU IS READING THE PAPER', 160);
        }
        sound(enemy.hp ? 'bump' : 'review');
        return true;
    }

    function moveHero() {
        const p = state.hero;
        const oldBottom = p.y + p.h;
        const direction = Number(held.has('right')) - Number(held.has('left'));
        const speed = p.coffee ? 3.35 : 2.65;
        if (direction) p.face = direction;
        if (!p.recoil) {
            const acceleration = direction ? (p.ground ? 0.48 : 0.32) : (p.ground ? 0.53 : 0.15);
            p.vx = approach(p.vx, direction * speed, acceleration);
        }

        p.coyote = p.ground ? 6 : Math.max(0, p.coyote - 1);
        p.buffer = pressed.has('jump') ? 7 : Math.max(0, p.buffer - 1);
        if (p.coyote && p.buffer) {
            p.vy = -6.35;
            p.ground = false;
            p.coyote = p.buffer = 0;
            p.guide = 1;
            burst('dust', p.x + 5, oldBottom, -p.face);
            sound('jump');
        }
        if (!held.has('jump') && p.vy < -2.3 && p.guide) {
            p.vy = -2.3;
            p.guide = 0;
        }
        if (held.has('throw') && p.throwDelay === 0 && state.papers) {
            state.papers -= 1;
            p.throwDelay = 20;
            state.shots.push({ kind: 'paper', x: p.x + (p.face > 0 ? p.w : -8), y: p.y + 7,
                w: 8, h: 5, vx: p.face * 5.1, vy: 0, life: 48 });
            sound('throw');
        }

        p.x = clamp(p.x + p.vx, 0, state.level.width - p.w);
        for (const [x, top, w] of state.level.ground) {
            if (oldBottom <= top || p.y >= HEIGHT + 60 || p.x >= x + w || p.x + p.w <= x) continue;
            if (p.vx > 0 && p.x - p.vx + p.w <= x) {
                p.x = x - p.w;
                p.vx = 0;
            } else if (p.vx < 0 && p.x - p.vx >= x + w) {
                p.x = x + w;
                p.vx = 0;
            }
        }
        p.vy = Math.min(p.vy + GRAVITY, 8);
        p.y += p.vy;
        p.ground = false;
        for (const [x, top, w] of [...state.level.ground, ...state.level.ledges]) {
            if (p.x >= x + w || p.x + p.w <= x || oldBottom > top || p.y + p.h < top) continue;
            if (p.vy > 2.7) burst('dust', p.x + 5, top, -p.face);
            p.y = top - p.h;
            p.vy = 0;
            p.ground = true;
        }
        return oldBottom;
    }

    function updateEnemies(oldBottom) {
        const p = state.hero;
        for (const enemy of state.enemies) {
            if (!enemy.hp || !onScreen(state, enemy.x, 60)) continue;
            if (enemy.stagger) enemy.stagger -= 1;
            const distance = p.x + p.w / 2 - (enemy.x + enemy.w / 2);
            const facingHero = Math.sign(distance) || 1;
            if (enemy.kind === 'walker' || enemy.kind === 'guru') {
                const pace = enemy.kind === 'guru' ? 0.8 : 0.62;
                enemy.x = clamp(enemy.x + enemy.face * pace, enemy.min, enemy.max);
                if (enemy.x === enemy.min || enemy.x === enemy.max) enemy.face *= -1;
            } else {
                enemy.face = facingHero;
            }

            if (!overlaps(p, enemy)) {
                fireEnemyShot(enemy, distance, facingHero);
                continue;
            }
            if (p.vy > 0 && oldBottom <= enemy.y + 5) {
                if (settleEnemy(enemy)) {
                    p.y = enemy.y - p.h;
                    p.vy = held.has('jump') ? -5.5 : -4.2;
                    p.guide = 0;
                    p.ground = false;
                    p.coyote = 0;
                }
            } else if (!enemy.stagger) {
                hurt(facingHero);
            }
        }
    }

    function fireEnemyShot(enemy, distance, facingHero) {
        if (enemy.kind === 'walker' || enemy.stagger || Math.abs(distance) > 144) return;
        enemy.cooldown -= 1;
        if (enemy.cooldown > 0) return;
        const pamphlet = enemy.kind === 'thrower';
        const x = enemy.x + (facingHero < 0 ? -6 : enemy.w);
        enemy.cooldown = enemy.kind === 'guru' ? 92 : 110;
        state.shots.push({
            kind: pamphlet ? 'pamphlet' : 'wave', x, y: enemy.y + (enemy.kind === 'guru' ? 17 : 7),
            w: 8, h: pamphlet ? 6 : 12, vx: facingHero * (pamphlet ? 2.3 : 3.1),
            vy: pamphlet ? -2.45 : 0, life: pamphlet ? 68 : 40,
        });
        sound(pamphlet ? 'rustle' : 'wave');
    }

    function updateShots() {
        const p = state.hero;
        state.shots = state.shots.filter((shot) => {
            shot.x += shot.vx;
            shot.y += shot.vy;
            if (shot.kind === 'pamphlet') shot.vy += 0.15;
            shot.life -= 1;
            if (!shot.life || shot.y > HEIGHT + 20) return false;
            if (shot.kind === 'paper') {
                const target = state.enemies.find((enemy) => enemy.hp && overlaps(shot, enemy));
                if (target && settleEnemy(target)) return false;
            } else if (overlaps(p, shot)) {
                if (shot.kind === 'wave' && p.invincible === 0) {
                    p.recoil = 15;
                    p.vx = Math.sign(shot.vx) * 4.1;
                    p.vy = Math.min(p.vy, -1.4);
                    p.ground = false;
                    p.coyote = 0;
                    sound('bump');
                } else if (shot.kind === 'pamphlet') {
                    hurt(Math.sign(shot.vx));
                }
                return false;
            }
            return !state.level.ground.some(([x, top, w]) =>
                overlaps(shot, { x, y: top, w, h: HEIGHT + 20 - top }));
        });
    }

    function collectItems() {
        for (const item of state.items) {
            if (item.taken || !overlaps(state.hero, { x: item.x - 7, y: item.y - 7, w: 14, h: 14 })) continue;
            item.taken = true;
            burst('spark', item.x, item.y);
            switch (item.kind) {
            case 'dataPoint':
            case 'dataVial':
            case 'dataPrintout':
                state.dataCollected += 1;
                if (!state.messageTime) notify('EXPERIMENTAL DATA +1', 55);
                sound('collectData');
                break;
            case 'notebook':
                state.shield = true;
                notify('NOTEBOOK / ONE EXTRA HIT');
                sound('item');
                break;
            case 'coffee':
                state.hero.coffee = 420;
                notify('COFFEE / SPEED UP');
                sound('item');
                break;
            case 'papers':
                state.papers += 8;
                notify('REFEREE COPIES / X OR SHIFT');
                sound('item');
                break;
            case 'flask': {
                const floor = state.level.ground.find(([x, , w]) => item.x >= x && item.x < x + w);
                state.spawn = [item.x - 6, floor[1]];
                state.checkpoint = item;
                notify('FLASK CHECKPOINT SAVED');
                sound('item');
                break;
            }
            }
        }
    }

    function tick() {
        if (state.phase === 'paused') return;
        state.ticks += 1;
        if (state.phase !== 'playing') return;
        state.elapsed += 1;
        state.messageTime = Math.max(0, state.messageTime - 1);
        state.effects = state.effects.filter((effect) => ++effect.age < 30);
        if (state.respawnDelay) {
            if (--state.respawnDelay === 0) respawn();
            return;
        }
        const p = state.hero;
        for (const timer of ['invincible', 'throwDelay', 'coffee', 'recoil']) {
            p[timer] = Math.max(0, p[timer] - 1);
        }
        const oldBottom = moveHero();
        state.camera = clamp(approach(state.camera, p.x - 98, Math.max(2.4, Math.abs(p.vx))), 0, state.level.width - WIDTH);
        if (p.y > HEIGHT + 22) {
            loseLife();
            return;
        }
        updateEnemies(oldBottom);
        if (state.respawnDelay || state.phase !== 'playing') return;
        updateShots();
        if (state.respawnDelay || state.phase !== 'playing') return;
        collectItems();

        const [x, floor] = state.level.mailbox;
        if (!overlaps(p, { x: x - 11, y: floor - 30, w: 22, h: 30 })) return;
        if (state.enemies.some((enemy) => enemy.kind === 'guru' && enemy.hp)) {
            notify('THE GURU HAS THE LAST REVIEW');
            return;
        }
        state.phase = state.levelIndex === levels.length - 1 ? 'win' : 'complete';
        clearInput();
        sound('deliver');
    }

    function frame(now) {
        if (lastTime === undefined) lastTime = now;
        accumulated += clamp(now - lastTime, 0, 100);
        lastTime = now;
        while (accumulated >= STEP) {
            tick();
            pressed.clear();
            accumulated -= STEP;
        }
    }

    load(0);
    return { state, frame, action, pause, input, clearInput };
}

export function timeLabel(frames) {
    const seconds = Math.floor(frames / 60);
    return [Math.floor(seconds / 60), seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}
