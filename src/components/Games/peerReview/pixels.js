import { HEIGHT, WIDTH } from './levels.js';
import { timeLabel } from './engine.js';

const INK = '#18223b';
const LIGHT = '#fff2d0';
const MINT = '#a9f0cf';
const GOLD = '#ffd182';
const palettes = {
    campus: {
        sky: '#84bcc1', horizon: '#f4cda1', sun: '#ffe7ad', far: '#74a5ae',
        mid: '#708d9e', near: '#455f76', trim: '#92aaa9', window: '#e8c79e',
        top: '#b8d38c', lip: '#6c9a79', stone: '#40546b', seam: '#31445c', fleck: '#68807e',
    },
    city: {
        sky: '#696187', horizon: '#eaa695', sun: '#ffd3a0', far: '#8b7896',
        mid: '#645777', near: '#443c62', trim: '#92809b', window: '#e8b58c',
        top: '#dfa58f', lip: '#ad6e77', stone: '#55435f', seam: '#40334c', fleck: '#82657f',
    },
    tower: {
        sky: '#363758', horizon: '#b9757c', sun: '#f8b797', far: '#725571',
        mid: '#52445f', near: '#383953', trim: '#7b6a8c', window: '#ed9f8e',
        top: '#e3b07e', lip: '#a9766e', stone: '#554557', seam: '#3d354a', fleck: '#80646d',
    },
};

const rows = {
    A: '0e 11 11 1f 11 11 11', B: '1e 11 11 1e 11 11 1e', C: '0e 11 10 10 10 11 0e',
    D: '1e 11 11 11 11 11 1e', E: '1f 10 10 1e 10 10 1f', F: '1f 10 10 1e 10 10 10',
    G: '0e 11 10 17 11 11 0f', H: '11 11 11 1f 11 11 11', I: '0e 04 04 04 04 04 0e',
    J: '07 02 02 02 12 12 0c', K: '11 12 14 18 14 12 11', L: '10 10 10 10 10 10 1f',
    M: '11 1b 15 15 11 11 11', N: '11 19 15 13 11 11 11', O: '0e 11 11 11 11 11 0e',
    P: '1e 11 11 1e 10 10 10', Q: '0e 11 11 11 15 12 0d', R: '1e 11 11 1e 14 12 11',
    S: '0f 10 10 0e 01 01 1e', T: '1f 04 04 04 04 04 04', U: '11 11 11 11 11 11 0e',
    V: '11 11 11 11 11 0a 04', W: '11 11 11 15 15 1b 11', X: '11 11 0a 04 0a 11 11',
    Y: '11 11 0a 04 04 04 04', Z: '1f 01 02 04 08 10 1f',
    0: '0e 11 13 15 19 11 0e', 1: '04 0c 04 04 04 04 0e', 2: '0e 11 01 02 04 08 1f',
    3: '1e 01 01 0e 01 01 1e', 4: '02 06 0a 12 1f 02 02', 5: '1f 10 10 1e 01 01 1e',
    6: '06 08 10 1e 11 11 0e', 7: '1f 01 02 04 08 08 08', 8: '0e 11 11 0e 11 11 0e',
    9: '0e 11 11 0f 01 02 0c', ':': '00 04 04 00 04 04 00', '/': '01 01 02 04 08 10 10',
    '-': '00 00 00 0e 00 00 00', '.': '00 00 00 00 00 04 04',
    '+': '00 04 04 1f 04 04 00', '!': '04 04 04 04 04 00 04',
};
const glyphs = Object.fromEntries(Object.entries(rows).map(([letter, row]) =>
    [letter, row.split(' ').map((bits) => Number.parseInt(bits, 16))]));

function rect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function text(ctx, value, x, y, color, scale = 1) {
    ctx.fillStyle = color;
    for (const letter of value.toUpperCase()) {
        const glyph = glyphs[letter];
        if (glyph) {
            glyph.forEach((row, dy) => {
                for (let dx = 0; dx < 5; dx++) {
                    if (row & (16 >> dx)) ctx.fillRect(x + dx * scale, y + dy * scale, scale, scale);
                }
            });
        }
        x += 6 * scale;
    }
}

function center(ctx, value, y, color, scale = 1) {
    text(ctx, value, Math.floor((WIDTH - (value.length * 6 - 1) * scale) / 2), y, color, scale);
}

function line(ctx, x, y, endX, endY, color, thickness = 1) {
    const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y));
    for (let n = 0; n <= steps; n++) {
        rect(ctx, x + (endX - x) * n / steps, y + (endY - y) * n / steps, thickness, thickness, color);
    }
}

function disk(ctx, x, y, radius, color) {
    for (let dy = -radius; dy <= radius; dy++) {
        const dx = Math.floor(Math.sqrt(radius * radius - dy * dy));
        rect(ctx, x - dx, y + dy, dx * 2 + 1, 1, color);
    }
}

function cloud(ctx, x, y, color) {
    rect(ctx, x, y + 6, 53, 2, color);
    rect(ctx, x + 7, y + 3, 36, 4, color);
    rect(ctx, x + 17, y, 19, 4, color);
    rect(ctx, x + 26, y - 3, 6, 4, color);
}

function repeatLayer(ctx, camera, speed, stride, draw) {
    const first = Math.floor(camera * speed / stride) - 1;
    for (let i = first; i <= first + Math.ceil(WIDTH / stride) + 2; i++) {
        draw(ctx, Math.round(i * stride - camera * speed), i);
    }
}

function campusBuilding(ctx, x, index, p) {
    const height = 24 + ((index * index + 7) % 4) * 7;
    const y = 149 - height;
    rect(ctx, x + 5, y + 6, 75, height, p.near);
    rect(ctx, x + 10, y + 7, 64, 2, p.trim);
    for (let i = 0; i < 9; i++) rect(ctx, x + i * 4 + 23, y + Math.abs(4 - i), 4, 7, p.near);
    rect(ctx, x + 37, y + 27, 14, height, p.mid);
    for (const dx of [11, 23, 55, 67]) {
        rect(ctx, x + dx, y + 14, 6, 11, p.trim);
        rect(ctx, x + dx + 1, y + 15, 3, 8, p.window);
        rect(ctx, x + dx, y + 19, 5, 1, p.near);
    }
}

function cityBuilding(ctx, x, index, p) {
    const height = 33 + ((index * index + 3) % 5) * 10;
    const y = 149 - height;
    rect(ctx, x + 4, y + 7, 48, height, p.near);
    rect(ctx, x + 12, y + 2, 34, 8, p.near);
    rect(ctx, x + 30, y - 9, 1, 12, p.near);
    rect(ctx, x + 5, y + 9, 44, 2, p.trim);
    for (let dy = 15; dy < height - 3; dy += 9) {
        for (let i = 0; i < 5; i++) {
            const color = (i * dy + index) % 4 === 0 ? p.window : p.mid;
            rect(ctx, x + 9 + i * 8, y + dy, 4, 5, color);
        }
    }
}

function antenna(ctx, x, base, h, p) {
    const top = base - h;
    line(ctx, x - 12, base, x, top + 6, p.near, 2);
    line(ctx, x + 12, base, x, top + 6, p.near, 2);
    for (let dy = 18; dy < h; dy += 11) {
        const span = Math.floor(dy * 12 / h);
        rect(ctx, x - span, top + dy, span * 2 + 2, 2, p.near);
        line(ctx, x - span, top + dy, x + span + 2, top + dy + 10, p.near);
    }
    rect(ctx, x, top, 2, 10, p.near);
    rect(ctx, x, top - 2, 2, 2, p.window);
    rect(ctx, x - 10, top + 9, 22, 2, p.near);
    rect(ctx, x - 7, top + 4, 16, 1, p.near);
}

function scenery(ctx, theme, camera) {
    const p = palettes[theme];
    rect(ctx, 0, 0, WIDTH, HEIGHT, p.sky);
    rect(ctx, 0, 76, WIDTH, 104, p.horizon);
    rect(ctx, 0, 68, WIDTH, 8, p.horizon);
    ctx.globalAlpha = 0.45;
    rect(ctx, 0, 61, WIDTH, 7, p.horizon);
    cloud(ctx, 63 - (camera * 0.11) % 210, 49, LIGHT);
    cloud(ctx, 172 - (camera * 0.11) % 185, 62, LIGHT);
    cloud(ctx, 288 - (camera * 0.11) % 205, 31, LIGHT);
    ctx.globalAlpha = 1;
    disk(ctx, 262 - camera * 0.028, 61, 27, p.sun);
    for (let y = 65; y < 89; y += 6) {
        const x = 262 - camera * 0.028;
        const span = Math.floor(Math.sqrt(27 * 27 - (y - 61) ** 2));
        rect(ctx, x - span, y, span * 2, 1, p.horizon);
    }
    repeatLayer(ctx, camera, 0.19, 62, (ctx, x, i) => {
        const height = 23 + ((i * i + 3) % 5) * 5;
        const y = 140 - height;
        for (let j = 0; j < 9; j++) {
            const rise = theme === 'city' ? (j % 4) * 4 : Math.abs(j - 4) * 4;
            rect(ctx, x + j * 7, y + rise, 7, 180 - y - rise, p.far);
        }
    });
    if (theme === 'campus') {
        repeatLayer(ctx, camera, 0.42, 101, (ctx, x, i) => campusBuilding(ctx, x, i, p));
        repeatLayer(ctx, camera, 0.61, 84, (ctx, x) => {
            rect(ctx, x + 3, 127, 4, 24, p.near);
            disk(ctx, x + 5, 124, 13, '#557d80');
            disk(ctx, x + 2, 120, 8, '#769b8e');
            rect(ctx, x - 2, 117, 4, 2, '#a0b89c');
        });
    } else if (theme === 'city') {
        repeatLayer(ctx, camera, 0.43, 58, (ctx, x, i) => cityBuilding(ctx, x, i, p));
        repeatLayer(ctx, camera, 0.64, 134, (ctx, x, i) => {
            rect(ctx, x + 13, 115, 2, 40, p.near);
            rect(ctx, x + 61, 115, 2, 40, p.near);
            rect(ctx, x + 4, 100, 76, 22, INK);
            rect(ctx, x + 6, 102, 72, 18, i % 2 ? '#c987a0' : '#e4ae92');
            text(ctx, i % 2 ? 'THEY HID IT' : 'TRUST US', x + 10, 108, INK);
        });
    } else {
        repeatLayer(ctx, camera, 0.42, 83, (ctx, x, i) =>
            antenna(ctx, x + 19, 151, 52 + ((i * i + 7) % 5) * 9, p));
        repeatLayer(ctx, camera, 0.62, 121, (ctx, x) => {
            rect(ctx, x, 133, 26, 22, p.near);
            rect(ctx, x + 4, 130, 19, 3, p.trim);
            rect(ctx, x + 5, 136, 5, 3, p.window);
            rect(ctx, x + 14, 136, 5, 3, p.sky);
        });
    }
    rect(ctx, 0, 151, WIDTH, 29, p.mid);
    rect(ctx, 0, 168, WIDTH, 12, p.near);
    for (let i = 0; i < 24; i++) {
        const x = ((i * 47 - camera * 0.61) % WIDTH + WIDTH) % WIDTH;
        rect(ctx, x, 156 + i % 3 * 8, 8 + i % 5 * 3, 1, p.far);
    }
}

function terrain(ctx, state) {
    const p = palettes[state.level.theme];
    const camera = Math.round(state.camera);
    const platforms = [...state.level.ground.map((tile) => [tile, HEIGHT]), ...state.level.ledges.map((tile) => [tile, tile[1] + 9])];
    for (const [[x, y, w], bottom] of platforms) {
        const left = x - camera;
        if (left >= WIDTH || left + w <= 0) continue;
        rect(ctx, left, y, w, bottom - y, p.stone);
        rect(ctx, left, y, w, 2, p.top);
        rect(ctx, left, y + 2, w, 3, p.lip);
        rect(ctx, left, bottom - 2, w, 2, p.seam);
        for (let offset = 0; offset < w; offset += 16) {
            const dx = left + offset;
            if (dx < -16 || dx >= WIDTH) continue;
            rect(ctx, dx, y + 5, 1, bottom - y - 5, p.seam);
            if (w - offset < 10) continue;
            rect(ctx, dx + 3, y + 6, 6, 1, p.fleck);
            if (bottom - y > 11) {
                rect(ctx, dx + 9, y + 12, 1, bottom - y - 12, p.seam);
                rect(ctx, dx + 3, y + 17, 4, 1, p.fleck);
                if ((x + offset) % 3 === 0) rect(ctx, dx + 7, y - 2, 2, 2, p.top);
            }
        }
    }
}

function pose(ctx, x, y, face, scale, draw) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(face * scale, scale);
    draw();
    ctx.restore();
}

function scientist(ctx, x, y, face, step, airborne, scale = 1) {
    pose(ctx, x, y, face, scale, () => {
        const stride = airborne ? 2 : step;
        rect(ctx, -5, 13, 10, 6, INK);
        rect(ctx, -4, 14, 3, 4 + stride, '#387d91');
        rect(ctx, 1, 14, 3, 5 - stride, '#387d91');
        rect(ctx, -5, 18 + stride, 5, 2, INK);
        rect(ctx, 1, 19 - stride, 5, 2, INK);
        rect(ctx, -6, 7, 11, 9, INK);
        rect(ctx, -5, 8, 9, 7, '#c2dfd7');
        rect(ctx, -4, 8, 7, 4, LIGHT);
        rect(ctx, 0, 8, 1, 7, '#6da5a8');
        rect(ctx, 2, 10, 3, 3, '#83a9ae');
        rect(ctx, -8, 9 + (stride > 0 ? 1 : 0), 3, 5, '#f2eccd');
        rect(ctx, -8, 13 + (stride > 0 ? 1 : 0), 2, 2, '#b9776f');
        rect(ctx, 4, 9 - (stride > 0 ? 1 : 0), 3, 5, '#e0ebd2');
        rect(ctx, 6, 12 - (stride > 0 ? 1 : 0), 2, 2, '#d38c76');
        rect(ctx, -5, -2, 10, 9, INK);
        rect(ctx, -4, 0, 9, 8, '#d18a74');
        rect(ctx, -4, -2, 8, 3, '#583c59');
        rect(ctx, -5, -3, 5, 2, '#6b4862');
        rect(ctx, -5, 2, 11, 4, INK);
        rect(ctx, -3, 3, 3, 2, '#72cdcb');
        rect(ctx, 2, 3, 3, 2, '#a5ecd4');
        rect(ctx, -3, 3, 1, 1, LIGHT);
        rect(ctx, 2, 3, 1, 1, LIGHT);
        rect(ctx, 4, 7, 2, 1, '#7c5058');
    });
}

function theorist(ctx, x, y, face, kind, hp, step, scale = 1) {
    const calm = hp === 0;
    const jacket = { walker: '#a26786', thrower: '#c47969', megaphone: '#6676ad', guru: '#875b8d' }[kind];
    pose(ctx, x, y, face, scale, () => {
        const stride = calm ? 0 : step;
        rect(ctx, -6, 15, 12, 4, INK);
        rect(ctx, -5, 15, 3, 5 - stride, '#555475');
        rect(ctx, 2, 15, 3, 5 + stride, '#555475');
        rect(ctx, -7, 18 - stride, 5, 2, INK);
        rect(ctx, 2, 18 + stride, 5, 2, INK);
        rect(ctx, -7, 7, 14, calm ? 12 : 10, INK);
        rect(ctx, -6, 8, 12, calm ? 10 : 8, jacket);
        rect(ctx, -5, 8, 3, 7, '#d49b9c');
        rect(ctx, 2, 10, 3, 1, '#edb190');
        rect(ctx, -5, 0, 10, 8, INK);
        rect(ctx, -4, 1, 9, 7, '#d79d80');
        rect(ctx, 3, 3, 1, 2, INK);
        rect(ctx, 4, 6, 2, 1, '#875365');
        if (calm) {
            rect(ctx, -5, 0, 8, 2, '#66506b');
            item(ctx, 'papers', 5, 13, 0);
        } else {
            rect(ctx, -8, 0, 16, 2, '#697791');
            rect(ctx, -6, -3, 12, 3, '#c0ced6');
            rect(ctx, -3, -5, 7, 2, '#edf0db');
            rect(ctx, 0, -7, 3, 2, '#d9e4dd');
            rect(ctx, -6, -1, 5, 1, '#edf0db');
            rect(ctx, 2, -4, 2, 4, '#96abb9');
            if (kind === 'megaphone' || kind === 'guru') {
                rect(ctx, 6, 10, 3, 4, INK);
                rect(ctx, 5, 8, 6, 4, '#d6dfd3');
                rect(ctx, 10, 6, 3, 8, '#f3c894');
                rect(ctx, 12, 7, 1, 6, '#945d74');
            }
            if (kind === 'thrower') rect(ctx, 6, 11, 3, 3, LIGHT);
        }
    });
}

function item(ctx, kind, x, y, ticks, active = false) {
    const bob = ticks ? Math.round(Math.sin(ticks / 12 + x) * 2) : 0;
    x = Math.round(x);
    y = Math.round(y) + bob;
    if (kind === 'dataPoint') {
        rect(ctx, x - 3, y - 5, 7, 11, INK);
        rect(ctx, x - 5, y - 3, 11, 7, INK);
        rect(ctx, x - 2, y - 4, 5, 9, '#4cb6b3');
        rect(ctx, x - 4, y - 2, 9, 5, '#4cb6b3');
        rect(ctx, x - 3, y - 1, 7, 3, MINT);
        rect(ctx, x - 1, y - 3, 3, 7, MINT);
        rect(ctx, x - 1, y - 1, 3, 3, '#f4fff0');
    } else if (kind === 'dataVial') {
        rect(ctx, x - 3, y - 6, 7, 4, INK);
        rect(ctx, x - 4, y - 3, 9, 8, INK);
        rect(ctx, x - 3, y + 5, 7, 1, INK);
        rect(ctx, x - 2, y - 5, 5, 2, '#5bbdb8');
        rect(ctx, x - 3, y - 2, 7, 6, '#d3f2e8');
        rect(ctx, x - 2, y + 1, 5, 4, '#4cb6b3');
        rect(ctx, x - 2, y - 1, 1, 4, '#f4fff0');
        rect(ctx, x + 1, y, 2, 1, '#377d89');
        rect(ctx, x + 1, y + 2, 2, 1, '#377d89');
    } else if (kind === 'dataPrintout') {
        rect(ctx, x - 5, y - 6, 10, 12, INK);
        rect(ctx, x - 3, y + 4, 9, 3, INK);
        rect(ctx, x - 4, y - 5, 8, 9, '#e0f4df');
        rect(ctx, x - 2, y + 4, 7, 2, MINT);
        rect(ctx, x - 3, y - 4, 6, 1, '#81b6ab');
        rect(ctx, x - 3, y + 2, 2, 1, '#377d89');
        rect(ctx, x - 1, y, 1, 2, '#377d89');
        rect(ctx, x, y - 2, 1, 3, '#377d89');
        rect(ctx, x + 1, y + 1, 2, 1, '#377d89');
    } else if (kind === 'flask') {
        rect(ctx, x - 3, y - 8, 6, 7, INK);
        rect(ctx, x - 6, y - 2, 12, 9, INK);
        rect(ctx, x - 2, y - 7, 4, 7, LIGHT);
        rect(ctx, x - 4, y - 1, 8, 6, active ? MINT : '#a3c3c8');
        rect(ctx, x - 4, y + 2, 8, 3, active ? '#4aaa89' : '#668ca0');
        rect(ctx, x - 2, y, 1, 2, LIGHT);
    } else if (kind === 'coffee') {
        rect(ctx, x - 5, y - 3, 12, 8, INK);
        rect(ctx, x + 4, y - 2, 2, 3, GOLD);
        rect(ctx, x - 4, y - 2, 7, 6, '#e38d77');
        rect(ctx, x - 3, y - 2, 5, 1, '#7f504f');
        rect(ctx, x - 2, y - 7, 1, 3, LIGHT);
        rect(ctx, x + 1, y - 6, 1, 2, LIGHT);
    } else {
        const notebook = kind === 'notebook';
        rect(ctx, x - 6, y - 5, 12, 10, INK);
        rect(ctx, x - 4, y - 4, 9, 8, notebook ? '#b0dfb9' : LIGHT);
        rect(ctx, x - 3, y - 4, 1, 8, notebook ? '#427e82' : '#d4ac91');
        rect(ctx, x - 1, y - 2, 4, 1, '#6c7a9b');
        rect(ctx, x - 1, y + 1, 3, 1, '#6c7a9b');
    }
}

function mailbox(ctx, x, floor, locked) {
    rect(ctx, x - 15, floor - 25, 30, 24, INK);
    rect(ctx, x - 12, floor - 31, 24, 12, INK);
    rect(ctx, x - 10, floor - 29, 20, 16, '#bd725f');
    rect(ctx, x - 13, floor - 24, 26, 20, '#ea9578');
    rect(ctx, x - 8, floor - 20, 16, 4, INK);
    rect(ctx, x - 7, floor - 13, 14, 8, locked ? '#bc9a8e' : LIGHT);
    line(ctx, x - 7, floor - 13, x, floor - 9, '#aa6c70');
    line(ctx, x + 7, floor - 13, x, floor - 9, '#aa6c70');
    rect(ctx, x - 23, floor - 48, 46, 12, INK);
    text(ctx, 'JOURNAL', x - 20, floor - 45, locked ? '#c6a3ad' : GOLD);
}

function sign(ctx, value, x, top) {
    const w = value.length * 6 + 7;
    rect(ctx, x + 5, top + 11, 3, 150 - top - 11, INK);
    rect(ctx, x, top, w, 12, INK);
    rect(ctx, x + 1, top + 1, w - 2, 10, '#49667a');
    text(ctx, value, x + 4, top + 3, LIGHT);
}

function world(ctx, s) {
    scenery(ctx, s.level.theme, s.camera);
    terrain(ctx, s);
    const camera = Math.round(s.camera);
    const [goal, floor] = s.level.mailbox;
    const locked = s.enemies.some((enemy) => enemy.kind === 'guru' && enemy.hp);
    if (goal - camera < WIDTH + 24) mailbox(ctx, goal - camera, floor, locked);
    if (camera < 120) sign(ctx, ['FIELD LAB', 'DISTRICT', 'RIDGE ACCESS'][s.levelIndex], 6 - camera, 110);
    if (s.levelIndex === 0 && camera > 75 && camera < 348) sign(ctx, 'OUTREACH', 292 - camera, 129);

    for (const obj of s.items) {
        const x = obj.x - camera;
        if (x < -10 || x > WIDTH + 10) continue;
        if (obj === s.checkpoint) item(ctx, 'flask', x, obj.y, 0, true);
        else if (!obj.taken) item(ctx, obj.kind, x, obj.y, obj.kind === 'flask' ? 0 : s.ticks);
    }
    for (const e of s.enemies) {
        const x = e.x + e.w / 2 - camera;
        if (x < -28 || x > WIDTH + 28 || (e.stagger && s.ticks % 8 < 3)) continue;
        const boss = e.kind === 'guru';
        const walking = e.kind === 'walker' || boss;
        theorist(ctx, x, e.y + (boss ? -3 : 0), e.face, e.kind, e.hp,
            walking ? Math.floor(s.ticks / 8) % 3 - 1 : 0, boss ? 1.65 : 1);
        if (boss && e.hp) {
            for (let i = 0; i < 3; i++) rect(ctx, x - 10 + i * 7, e.y - 18, 6, 2, i < e.hp ? GOLD : INK);
        }
    }

    for (const shot of s.shots) {
        const x = shot.x - camera;
        if (shot.kind === 'paper') {
            rect(ctx, x, shot.y + 1, 8, 4, LIGHT);
            rect(ctx, x + 1, shot.y, 5, 1, MINT);
            rect(ctx, x + 2, shot.y + 2, 4, 1, '#8097a5');
        } else if (shot.kind === 'pamphlet') {
            rect(ctx, x + 1, shot.y + 1, 6, 4, '#d6b0a6');
            rect(ctx, x + 3, shot.y, 3, 3, LIGHT);
            rect(ctx, x + 2, shot.y + 3, 2, 1, '#986980');
        } else {
            pose(ctx, x + 4, shot.y + 6, Math.sign(shot.vx), 1, () => {
                rect(ctx, 3, -4, 1, 8, GOLD);
                rect(ctx, 1, -6, 2, 2, GOLD);
                rect(ctx, 1, 4, 2, 2, GOLD);
                rect(ctx, -2, -2, 1, 4, LIGHT);
            });
        }
    }

    const h = s.hero;
    if (!s.respawnDelay && (h.invincible <= 12 || s.elapsed < 70 || s.ticks % 9 < 6)) {
        const step = Math.abs(h.vx) > 0.25 ? Math.floor(s.ticks / 4) % 4 - 1 : 0;
        scientist(ctx, h.x + 6 - camera, h.y, h.face, step, !h.ground);
        if (h.coffee && Math.abs(h.vx) > 2) {
            rect(ctx, h.x + 6 - camera - h.face * 13, h.y + 12, 4, 1, LIGHT);
            rect(ctx, h.x + 6 - camera - h.face * 17, h.y + 15, 3, 1, GOLD);
        }
    }
    for (const { kind, x, y, age, face } of s.effects) {
        const sx = x - camera;
        if (kind === 'foil') {
            const tx = sx + face * age * 0.72;
            const ty = y - age * 2 + age * age * 0.071;
            rect(ctx, tx - 3, ty, 7, 2, '#d6ded4');
            rect(ctx, tx - 1, ty - 2, 4, 2, LIGHT);
        } else {
            const color = kind === 'dust' || kind === 'mist' ? '#cfa990' : kind === 'spark' ? GOLD : LIGHT;
            for (let i = 0; i < 5; i++) {
                const px = sx + (i - 2) * (1 + age / 5) + (kind === 'dust' ? age * face : 0);
                const py = y - (i % 3 + 1) * age / 4;
                rect(ctx, px, py, i % 3 + 1, 1 + i % 2, color);
            }
        }
    }
}

function hud(ctx, s) {
    rect(ctx, 0, 0, WIDTH, 27, INK);
    rect(ctx, 0, 26, WIDTH, 1, '#608589');
    for (const x of [80, 148, 254]) rect(ctx, x, 5, 1, 16, '#426078');
    text(ctx, 'DATA', 7, 4, MINT);
    item(ctx, 'dataPoint', 12, 18, 0);
    text(ctx, String(s.dataCollected).padStart(2, '0'), 22, 15, LIGHT);
    text(ctx, 'LIVES', 88, 4, MINT);
    for (let i = 0; i < 3; i++) {
        rect(ctx, 89 + i * 8, 16, 5, 5, i < s.lives ? '#e99883' : '#40556b');
        rect(ctx, 90 + i * 8, 15, 3, 2, i < s.lives ? '#e99883' : '#40556b');
    }
    if (s.shield) item(ctx, 'notebook', 135, 17, 0);
    text(ctx, 'LEVEL 0' + (s.levelIndex + 1), 155, 4, MINT);
    text(ctx, s.level.name, 155, 15, LIGHT);
    text(ctx, 'TIME', 263, 4, MINT);
    text(ctx, timeLabel(s.elapsed), 263, 15, LIGHT);
    if (s.papers) {
        rect(ctx, 8, 33, 53, 16, INK);
        item(ctx, 'papers', 17, 41, 0);
        text(ctx, 'X ' + String(s.papers).padStart(2, '0'), 28, 38, LIGHT);
    }
    if (s.messageTime) {
        const width = s.message.length * 6 + 10;
        rect(ctx, Math.floor((WIDTH - width) / 2), 159, width, 15, INK);
        center(ctx, s.message, 163, MINT);
    }
}

function title(ctx, ticks) {
    scenery(ctx, 'campus', 0);
    rect(ctx, 0, 150, WIDTH, 30, '#293c56');
    rect(ctx, 0, 149, WIDTH, 3, '#9eb689');
    rect(ctx, 0, 155, WIDTH, 1, '#708d83');
    for (let x = 4; x < WIDTH; x += 16) rect(ctx, x, 160, 8, 1, '#4b6575');

    // The cover art uses the same sprite drawing routines as the game.
    for (const [x, y, face] of [[218, 68, -1], [277, 50, 1], [207, 103, 1], [299, 86, -1]]) {
        pose(ctx, x, y + Math.round(Math.sin(ticks / 28 + x) * 2), face, 1, () => {
            rect(ctx, -6, 0, 12, 7, '#efe1bb');
            rect(ctx, -5, -1, 8, 1, LIGHT);
            rect(ctx, -3, 2, 6, 1, '#9e8ba1');
            rect(ctx, -1, 4, 4, 1, '#9e8ba1');
        });
    }
    mailbox(ctx, 282, 150, false);
    theorist(ctx, 258, 109, -1, 'walker', 1, 0, 2);
    scientist(ctx, 220, 78 + Math.round(Math.sin(ticks / 25)), 1, 1, true, 3);
    item(ctx, 'flask', 191, 142, 0, true);
    rect(ctx, 17, 15, 130, 15, INK);
    rect(ctx, 17, 15, 3, 15, '#e59479');
    text(ctx, 'THE FIELD JOURNAL', 25, 19, GOLD);
    text(ctx, 'PEER', 22, 40, INK, 4);
    text(ctx, 'REVIEW', 22, 77, INK, 4);
    text(ctx, 'PEER', 18, 36, LIGHT, 4);
    text(ctx, 'REVIEW', 18, 73, LIGHT, 4);
    rect(ctx, 17, 108, 162, 39, INK);
    rect(ctx, 17, 108, 3, 39, '#82b8a6');
    text(ctx, 'THREE LEVELS. ONE PAPER.', 25, 113, LIGHT);
    text(ctx, 'COLLECT EXPERIMENTAL DATA', 25, 125, MINT);
    text(ctx, 'STOMP HATS. SHARE PAPERS.', 25, 137, MINT);
    text(ctx, 'FIELD EDITION', 18, 167, MINT);
    text(ctx, 'CAMPUS / CITY / RIDGE', 177, 167, LIGHT);
}

const panels = {
    paused: ['PAUSED', 'THE DRAFT CAN WAIT'],
    over: ['RETURN TO DRAFT', 'THE JOURNAL IS STILL TAKING SUBMISSIONS'],
    complete: ['LEVEL COMPLETE', 'MANUSCRIPT DELIVERED'],
    win: ['PAPER ACCEPTED', 'THE GURU IS STUDYING THE DATA'],
};

export function render(ctx, state) {
    if (state.phase === 'title') {
        title(ctx, state.ticks);
        return;
    }
    world(ctx, state);
    hud(ctx, state);
    const panel = panels[state.phase];
    if (!panel) return;
    ctx.globalAlpha = 0.55;
    rect(ctx, 0, 27, WIDTH, HEIGHT - 27, INK);
    ctx.globalAlpha = 1;
    rect(ctx, 22, 54, 280, 87, '#10192b');
    rect(ctx, 19, 51, 280, 87, INK);
    rect(ctx, 19, 51, 280, 2, MINT);
    rect(ctx, 33, 64, 254, 1, '#40576d');
    center(ctx, panel[0], 74, LIGHT, 2);
    center(ctx, panel[1], 98, MINT);
    center(ctx, 'EXPERIMENTAL DATA ' + state.dataCollected + ' / TIME ' + timeLabel(state.elapsed), 119, GOLD);
}
