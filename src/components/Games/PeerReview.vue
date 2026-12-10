<template>
    <main ref="shell" class="peer-review">
        <header class="topbar">
            <router-link to="/" class="back">← <span>Arcade</span></router-link>
            <h1>Peer Review</h1>
            <button type="button" class="sound" :aria-pressed="muted" @click="toggleSound">
                <span aria-hidden="true" class="sound-light" :class="{ off: muted }"></span>
                {{ muted ? 'Sound off' : 'Sound on' }}
            </button>
        </header>

        <section class="cabinet" :data-phase="phase" aria-label="Peer Review game">
            <div class="stage" :style="stageStyle">
                <canvas ref="canvas" :width="WIDTH" :height="HEIGHT" aria-label="Peer Review game screen">
                    Peer Review requires a browser that supports Canvas.
                </canvas>
            </div>
            <div class="command-bar">
                <div class="scene">
                    <span class="scene-label">{{ phase === 'title' ? 'MANUSCRIPT' : 'FIELD NOTES' }}</span>
                    <p role="status">{{ scene }}</p>
                </div>
                <button v-if="phase !== 'playing'" type="button" class="action" @click="primary">
                    {{ screens[phase][0] }} <span aria-hidden="true">▸</span>
                </button>
                <button v-else type="button" class="action pause" @click="togglePause">
                    Pause <span aria-hidden="true">Ⅱ</span>
                </button>
            </div>
        </section>

        <div class="touch-controls" aria-label="Touch controls">
            <div class="touch-group directions">
                <button v-for="control in touchControls.slice(0, 2)" :key="control.key"
                    type="button" :aria-label="control.label" :class="{ held: active.has(control.key) }"
                    @pointerdown="touchDown($event, control.key)" @lostpointercapture="touchEnd"
                    @pointerup="touchEnd" @pointercancel="touchEnd">
                    <span aria-hidden="true">{{ control.icon }}</span>
                </button>
            </div>
            <div class="touch-group actions">
                <button v-for="control in touchControls.slice(2)" :key="control.key"
                    type="button" :aria-label="control.label" :class="{ held: active.has(control.key) }"
                    @pointerdown="touchDown($event, control.key)" @lostpointercapture="touchEnd"
                    @pointerup="touchEnd" @pointercancel="touchEnd">
                    <span aria-hidden="true">{{ control.icon }}</span>
                    <small aria-hidden="true">{{ control.label }}</small>
                </button>
            </div>
        </div>

        <footer class="key-guide" aria-label="Keyboard controls">
            <span><kbd>←</kbd> <kbd>→</kbd> <em>or</em> <kbd>A</kbd> <kbd>D</kbd> Move</span>
            <span><kbd>Space</kbd> <em>or</em> <kbd>W</kbd> Jump</span>
            <span><kbd>X</kbd> <em>or</em> <kbd>Shift</kbd> Throw</span>
            <span><kbd>Esc</kbd> Pause</span>
        </footer>
    </main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { createAudio } from './peerReview/audio.js';
import { createGame, timeLabel } from './peerReview/engine.js';
import { HEIGHT, WIDTH } from './peerReview/levels.js';
import { render } from './peerReview/pixels.js';

const screens = {
    title: ['Start game', 'Collect experimental data and get your manuscript to the journal.'],
    paused: ['Resume', 'Game paused.'],
    complete: ['Next level', 'Manuscript delivered.'],
    over: ['Try again', 'Game over.'],
    win: ['Play again', 'Paper accepted.'],
};
const bindings = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump',
    KeyW: 'jump', Space: 'jump', KeyX: 'throw', ShiftLeft: 'throw', ShiftRight: 'throw',
};
const touchControls = [
    { key: 'left', label: 'Move left', icon: '◀' },
    { key: 'right', label: 'Move right', icon: '▶' },
    { key: 'throw', label: 'Throw', icon: '▱' },
    { key: 'jump', label: 'Jump', icon: '▲' },
];

const shell = ref(null);
const canvas = ref(null);
const phase = ref('title');
const muted = ref(false);
const active = shallowRef(new Set());
const scene = ref(screens.title[1]);
const scale = ref(1);
const stageStyle = computed(() => ({ width: WIDTH * scale.value + 'px', height: HEIGHT * scale.value + 'px' }));
const audio = createAudio();
const game = createGame(audio.effect);
const sources = new Map();
let context;
let frameId;
let resizeObserver;
let lastPhase = 'title';

function refreshScene() {
    const { state } = game;
    phase.value = state.phase;
    if (phase.value === 'playing') {
        scene.value = state.level.name;
    } else if (phase.value === 'complete' || phase.value === 'win' || phase.value === 'over') {
        scene.value = screens[phase.value][1] + ' Experimental data collected: ' + state.dataCollected + ' · ' + timeLabel(state.elapsed);
    } else {
        scene.value = screens[phase.value][1];
    }
    if (phase.value !== lastPhase) {
        clearInputs();
        lastPhase = phase.value;
    }
}

function animate(now) {
    game.frame(now);
    refreshScene();
    render(context, game.state);
    audio.update(phase.value === 'playing', game.state.levelIndex);
    frameId = requestAnimationFrame(animate);
}

function primary() {
    audio.activate();
    game.action();
    refreshScene();
}

function togglePause() {
    audio.activate();
    game.pause();
    refreshScene();
}

function toggleSound() {
    muted.value = !audio.toggle();
}

function setSource(source, control) {
    const previous = active.value;
    if (control) sources.set(source, control);
    else sources.delete(source);
    const current = new Set(sources.values());
    for (const key of previous) {
        if (!current.has(key)) game.input(key, false);
    }
    for (const key of current) {
        if (!previous.has(key)) game.input(key, true);
    }
    active.value = current;
}

function clearInputs() {
    sources.clear();
    active.value = new Set();
    game.clearInput();
}

function keyDown(event) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const control = bindings[event.code];
    const onButton = event.target instanceof Element && event.target.closest('button, a');
    if (event.code === 'Enter' || (event.code === 'Space' && phase.value !== 'playing')) {
        if (onButton && phase.value !== 'playing') return;
        event.preventDefault();
        if (!event.repeat) primary();
    } else if (event.code === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        if (!event.repeat) togglePause();
    } else if (control && phase.value === 'playing') {
        event.preventDefault();
        if (!event.repeat) setSource(event.code, control);
    }
}

function keyUp(event) {
    if (sources.has(event.code)) setSource(event.code, null);
}

function touchDown(event, control) {
    if (phase.value !== 'playing') return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSource(event.pointerId, control);
}

function touchEnd(event) {
    setSource(event.pointerId, null);
}

function blur() {
    clearInputs();
    if (game.state.phase === 'playing') {
        game.pause();
        refreshScene();
    }
}

function visibility() {
    if (document.hidden) blur();
}

function resize() {
    const width = shell.value.clientWidth;
    const height = window.innerHeight;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const short = coarse && width > height && height < 540 && width >= 670;
    const reservedWidth = short ? 170 : width >= 480 ? 40 : 0;
    const reservedHeight = short ? 30 : coarse ? 215 : 182;
    const fit = Math.floor(Math.min((width - reservedWidth) / WIDTH, (height - reservedHeight) / HEIGHT));
    scale.value = width < WIDTH ? width / WIDTH : Math.max(1, Math.min(4, fit));
}

onMounted(() => {
    context = canvas.value.getContext('2d', { alpha: false });
    context.imageSmoothingEnabled = false;
    render(context, game.state);
    frameId = requestAnimationFrame(animate);
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(shell.value);
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
});

onBeforeUnmount(() => {
    cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    window.removeEventListener('blur', blur);
    document.removeEventListener('visibilitychange', visibility);
    audio.destroy();
});
</script>

<style scoped>
.peer-review {
    --shell: #111b2b;
    --edge: #344959;
    --paper: #f4ead1;
    --mint: #b0e8ce;
    --muted: #aabbbb;
    box-sizing: border-box;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 22px 0 24px;
    color: var(--paper);
    background: radial-gradient(ellipse at 50% 32%, #23394a, #141f31 68%, #101928);
    font: 500 13px/1.35 ui-monospace, 'Courier New', monospace;
}
.topbar {
    width: min(100% - 40px, 1120px);
    min-height: 42px;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    letter-spacing: .09em;
    text-transform: uppercase;
}
.topbar h1 { font-size: 15px; font-weight: 800; letter-spacing: .18em; }
.topbar .back { color: var(--muted); justify-self: start; }
.sound { justify-self: end; color: var(--mint); text-transform: inherit; }
.sound-light {
    display: inline-block;
    width: 7px;
    height: 7px;
    background: #8ce0b6;
    box-shadow: 0 0 9px #6ce9ba7a;
    margin-right: 5px;
}
.sound-light.off { background: #8b99a4; box-shadow: none; }
.cabinet {
    margin-top: 23px;
    background: var(--shell);
    border: 1px solid var(--edge);
    padding: 8px;
    box-shadow: 0 21px 55px #080d17a3;
}
.stage { background: #18223b; }
canvas { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
.command-bar {
    min-height: 71px;
    padding: 12px 11px 4px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
}
.scene-label { font-size: 10px; letter-spacing: .18em; color: var(--mint); }
.scene p { margin-top: 3px; color: var(--paper); }
.action {
    flex: 0 0 auto;
    padding: 9px 15px;
    border: 1px solid #a4e4c8;
    background: #a4e4c8;
    color: #172938;
    box-shadow: 3px 3px #476e72;
    font-weight: 800;
    text-transform: uppercase;
}
.action span { margin-left: 6px; }
.action:hover { background: #d3f3de; color: #172938; }
.action.pause { background: #1c2d3d; color: var(--mint); border-color: #62867e; }
.action.pause:hover { background: #314950; }
.peer-review :is(button, a):focus-visible { outline: 2px solid #ffd78b; outline-offset: 4px; }

.key-guide {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px 24px;
    margin: 21px 16px 0;
    color: var(--muted);
}
.key-guide em { font-style: normal; font-size: 11px; }
kbd {
    display: inline-block;
    min-width: 19px;
    color: var(--paper);
    border: 1px solid #465d69;
    background: #1d2c3c;
    padding: 1px 4px;
    text-align: center;
}
.touch-controls { display: none; }

@media (max-width: 479px) {
    .peer-review { padding-top: 22px; }
    .topbar { width: calc(100% - 28px); letter-spacing: 0; }
    .topbar h1 { font-size: 13px; letter-spacing: .08em; }
    .cabinet { margin-top: 22px; padding: 0; }
    .command-bar { min-height: 68px; padding: 10px 9px; font-size: 11px; }
    .action { padding: 8px; font-size: 11px; }
}
@media (max-width: 321px) {
    .cabinet { border-inline: 0; }
}
@media (pointer: coarse) {
    .key-guide { display: none; }
    .touch-controls {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        width: min(100% - 28px, 640px);
        margin-top: 26px;
        touch-action: none;
        user-select: none;
    }
    .touch-group { display: flex; gap: 8px; }
    .touch-group button {
        display: grid;
        place-content: center;
        gap: 2px;
        width: clamp(48px, 15vw, 68px);
        height: 58px;
        background: #213446;
        border: 1px solid #4a6873;
        border-bottom: 3px solid #46626f;
        color: var(--paper);
        font-size: 18px;
        touch-action: none;
    }
    .touch-group button small { font-size: 9px; text-transform: uppercase; letter-spacing: .06em; }
    .touch-group button.held { background: #9bd7be; color: var(--shell); }
    .touch-group.actions button:last-child { border-color: #77aa9b; }
}
@media (pointer: coarse) and (orientation: landscape) and (max-height: 539px) and (min-width: 670px) {
    .peer-review { padding: 0; }
    .topbar { min-height: 28px; }
    .cabinet { margin: 0; padding: 0; position: relative; }
    .command-bar { position: absolute; inset: auto 0 0; min-height: 34px; padding: 0 7px 4px; pointer-events: none; }
    .scene { display: none; }
    .action { margin-left: auto; pointer-events: auto; padding: 3px 7px; font-size: 11px; }
    .touch-controls { position: fixed; inset: auto 7px 13px; width: auto; margin: 0; pointer-events: none; }
    .touch-group { flex-direction: column; gap: 5px; }
    .touch-group button { width: 53px; height: 49px; pointer-events: auto; }
}
</style>
