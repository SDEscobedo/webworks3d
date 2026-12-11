<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { catalog, defaultProgram, isEngine, missions, propellantDensity, propellants } from './ascent/parts.mjs';
import { abortLaunch, clamp, compile, COUNTDOWN, createFlight, DT, jettison, RAD, stageFlight, startLaunch, stepFlight, telemetry } from './ascent/physics.mjs';
import { createScene } from './ascent/scene.mjs';

const mission = ref(missions[1]);
const ids = ref([...mission.value.stack]);
const selected = ref(5);
const slot = ref('above');
const filter = ref('Engines');
const program = ref({ ...defaultProgram });
const design = computed(() => compile(ids.value, mission.value.mass));
const categories = ['Engines', 'Tanks', 'Solids', 'Hardware'];
const category = part => ({ engine: 'Engines', tank: 'Tanks', motor: 'Solids' }[part.kind] || 'Hardware');
const inventory = computed(() => catalog.filter(part => category(part) === filter.value));
const rangeHost = ref(null);
const mode = ref('builder');
const view = ref('chase');
const warp = ref(1);
const paused = ref(false);
const flight = shallowRef(null);
const frame = shallowRef(null);
const manual = ref(false);
const graphicsError = ref(false);
const cover = ref(false);

let scene;
let animation;
let last;
let lastHud = 0;
let budget = 0;
let audio;
const held = new Set();
const keyCommands = { ArrowLeft: 'up', ArrowRight: 'down', ArrowUp: 'more', ArrowDown: 'less' };

const fmt = (n, digits = 0) => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '∞';
const km = n => fmt(n / 1000, Math.abs(n) > 1000000 ? 0 : 1);
const timecode = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const waiting = computed(() => frame.value?.status === 'waiting');
const counting = computed(() => frame.value?.status === 'countdown');
const onPad = computed(() => waiting.value || counting.value);
const statusText = computed(() => ({
    waiting: 'On the pad', countdown: 'Countdown', flying: paused.value ? 'Paused' : 'In flight',
    success: 'Mission complete', failed: 'Flight ended',
})[frame.value?.status]);
const remainingStages = computed(() => Math.max(0, design.value.stages.length - (frame.value?.stage ?? 0)));
const selectedId = computed(() => ids.value[selected.value]);
const fuelPercent = computed(() => {
    const t = frame.value?.t;
    return t?.capacity ? clamp(t.fuel / t.capacity * 100, 0, 100) : 0;
});
const currentEngine = computed(() => frame.value && design.value.stages[frame.value.stage].engines[0]);
const solidLit = computed(() => currentEngine.value?.kind === 'motor' && frame.value?.solidLit);
const eventLabel = event => ({
    stage: `Stage ${event.stage + 1} separated`, fairing: event.torn ? 'Fairing torn away' : 'Fairing released',
    success: 'Mission objective met', failure: event.reason,
}[event.type]);

function loadReference() {
    ids.value = [...mission.value.stack];
    selected.value = Math.min(5, ids.value.length - 1);
}

function newStack() {
    ids.value = ['payload'];
    selected.value = 0;
    slot.value = 'below';
}

function snap(part) {
    if (ids.value.length >= 24 || (part.kind === 'fairing' && design.value.fairing)) return;
    if (part.kind === 'fairing') {
        // The two shells snap onto the payload shoulder and enclose it.
        selected.value = ids.value.indexOf('payload') + 1;
    } else {
        selected.value += Number(slot.value === 'above');
    }
    ids.value.splice(selected.value, 0, part.id);
}

function movePart(direction) {
    const from = selected.value;
    const to = from + direction;
    if (to < 0 || to >= ids.value.length) return;
    const [id] = ids.value.splice(from, 1);
    ids.value.splice(to, 0, id);
    selected.value = to;
}

function removePart() {
    if (selectedId.value === 'payload') return;
    ids.value.splice(selected.value, 1);
    selected.value = Math.min(selected.value, ids.value.length - 1);
}

function partDetail(part) {
    if (isEngine(part)) return `${fmt(part.slThrust / 1000, 0)} / ${fmt(part.thrust / 1000, 0)} kN · ${part.slIsp} / ${part.vacIsp} s`;
    if (part.kind === 'tank') return `${fmt(part.volume, 1)} m³ · ${fmt(propellantDensity(part.prop))} kg/m³`;
    if (part.kind === 'ring') return 'Splits the stack into two stages';
    if (part.kind === 'fins') return 'Moves center of pressure aft';
    return `${fmt(part.qLimit / 1000, 1)} kPa · Ø ${fmt(part.radius * 2, 1)} m`;
}


function publish() {
    const f = flight.value;
    if (!f) return;
    frame.value = { t: f.telemetry, time: f.time, stage: f.stage, pitch: f.pitch / RAD, command: f.command / RAD,
        throttle: f.throttle, fairing: f.fairing, phase: f.phase, status: f.status, maxQ: f.maxQ, peakG: f.peakG,
        countdown: f.countdown, released: f.released, stars: f.stars, margin: f.margin, events: [...f.events],
        solidLit: f.ignition[f.stage].some(engine => engine.on) && f.fuel[f.stage].solid > 0,
        ignitions: f.ignition[f.stage][0]?.starts || 0 };
}

function rollOut() {
    held.clear();
    budget = 0;
    paused.value = false;
    warp.value = 1;
    view.value = 'chase';
    mode.value = 'flight';
    flight.value = createFlight(design.value, mission.value);
    publish();
}

function launch() {
    const f = flight.value;
    if (!f || !startLaunch(f)) return;
    f.program = {
        enabled: program.value.enabled,
        speed: clamp(Number(program.value.speed) || defaultProgram.speed, 30, 260),
        angle: clamp(Number(program.value.angle) || defaultProgram.angle, 1, 25),
    };
    manual.value = !f.program.enabled;
    held.clear();
    budget = 0;
    paused.value = false;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) {
        audio ??= new Audio();
        audio.resume().then(() => {
            if (flight.value === f && f.status === 'countdown' && Math.ceil(f.countdown) === COUNTDOWN) countdownTone(COUNTDOWN);
        }).catch(() => {});
    }
    publish();
}

function abort() {
    if (!flight.value || !abortLaunch(flight.value)) return;
    budget = 0;
    publish();
}

function countdownTone(second) {
    if (audio?.state !== 'running') return;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    tone.frequency.value = second === 0 ? 1040 : 660;
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    tone.connect(gain).connect(audio.destination);
    tone.start(now);
    tone.stop(now + 0.18);
}

function advanceStep(f) {
    const second = Math.ceil(f.countdown);
    stepFlight(f);
    if (second !== Math.ceil(f.countdown)) countdownTone(Math.ceil(f.countdown));
}

function edit() {
    mode.value = 'builder';
    flight.value = null;
    frame.value = null;
    held.clear();
}

function takeControl() {
    if (flight.value?.status !== 'flying') return false;
    flight.value.program.enabled = false;
    flight.value.phase = 'Manual flight';
    manual.value = true;
    return true;
}

function adjust(command, elapsed) {
    const f = flight.value;
    if (command === 'up' || command === 'down') {
        f.command = clamp(f.command + (command === 'down' ? 1 : -1) * 26 * RAD * elapsed, -180 * RAD, 180 * RAD);
    } else if (!solidLit.value) {
        f.throttle = clamp(f.throttle + (command === 'more' ? 1 : -1) * elapsed * 0.64, 0, 1);
    }
}

function hold(command, event) {
    const padThrottle = flight.value?.status === 'waiting' && (command === 'more' || command === 'less');
    if (!padThrottle && !takeControl()) return;
    held.add(command);
    event?.currentTarget.setPointerCapture?.(event.pointerId);
    adjust(command, 0.12);
    publish();
}

function release(command) {
    held.delete(command);
}

function keyboardPitch(command, event) {
    if (!event.detail && takeControl()) {
        adjust(command, 0.12);
        publish();
    }
}

function throttleTo(value) {
    if (solidLit.value || (flight.value?.status !== 'waiting' && !takeControl())) return;
    flight.value.throttle = clamp(Number(value), 0, 1);
    publish();
}

function separation(action) {
    const f = flight.value;
    if (!f || !(action === 'stage' ? stageFlight(f) : jettison(f))) return;
    f.telemetry = telemetry(f);
    publish();
}

function toggleView() {
    if (flight.value?.released) view.value = view.value === 'orbit' ? 'chase' : 'orbit';
}
function resetView() {
    scene?.resetView();
}
function togglePause() {
    if (flight.value?.status === 'flying') {
        paused.value = !paused.value;
        held.clear();
    }
}

function keydown(event) {
    if (event.code === 'KeyR' && scene && !event.target.closest?.('input, select, textarea, [contenteditable]') &&
        !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        if (!event.repeat) resetView();
        return;
    }
    if (mode.value !== 'flight') return;
    if (event.code === 'Escape' && flight.value?.status === 'countdown') {
        event.preventDefault();
        abort();
        return;
    }
    if (event.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (keyCommands[event.code]) {
        event.preventDefault();
        if (!held.has(keyCommands[event.code])) hold(keyCommands[event.code]);
        return;
    }
    if (['Space', 'Enter'].includes(event.code) && event.target.closest?.('button, a')) return;
    if (!['Space', 'Enter', 'KeyF', 'KeyX', 'KeyM', 'KeyP'].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'Space' || event.code === 'Enter') {
        if (flight.value?.status === 'waiting') launch();
        else if (event.code === 'Space') separation('stage');
    }
    if (event.code === 'KeyF') separation('fairing');
    if (event.code === 'KeyX') throttleTo(0);
    if (event.code === 'KeyM') toggleView();
    if (event.code === 'KeyP') togglePause();
}
const keyup = event => release(keyCommands[event.code]);
const blur = () => held.clear();

function tick(timestamp) {
    const elapsed = last === undefined ? 0 : Math.min(0.08, (timestamp - last) / 1000);
    last = timestamp;
    const f = flight.value;
    if (f?.status === 'waiting' && held.size) {
        for (const command of held) adjust(command, elapsed);
        publish();
    }
    if (f && ['countdown', 'flying'].includes(f.status) && !paused.value) {
        const status = f.status;
        for (const command of held) adjust(command, elapsed);
        budget += elapsed * (status === 'countdown' ? 1 : warp.value);
        while (budget >= DT && ['countdown', 'flying'].includes(f.status)) {
            advanceStep(f);
            budget -= DT;
        }
        if (timestamp - lastHud >= 65 || f.status !== status) {
            lastHud = timestamp;
            if (f.status === 'success' && !f.mission.altitude) view.value = 'orbit';
            publish();
        }
    }
    scene?.draw({ mode: mode.value === 'builder' ? 'builder' : view.value, design: design.value,
        selected: selected.value, flight: f, cover: cover.value, elapsed });
    animation = requestAnimationFrame(tick);
}

onMounted(() => {
    try {
        scene = createScene(rangeHost.value);
    } catch (error) {
        graphicsError.value = true;
        console.warn('Ascent 3D viewport unavailable', error);
    }
    animation = requestAnimationFrame(tick);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    if (import.meta.env.DEV) {
        window.__ascent = {
            advance(seconds) {
                const f = flight.value;
                if (!f) return;
                paused.value = true;
                for (let i = 0; i < Math.round(seconds / DT); i++) advanceStep(f);
                if (f.status === 'success' && !f.mission.altitude) view.value = 'orbit';
                publish();
            },
            cover() { cover.value = true; },
            camera() { return scene?.cameraState(); },
            state() { return frame.value; },
        };
    }
});
onBeforeUnmount(() => {
    cancelAnimationFrame(animation);
    window.removeEventListener('keydown', keydown);
    window.removeEventListener('keyup', keyup);
    window.removeEventListener('blur', blur);
    scene?.dispose();
    audio?.close().catch(() => {});
    if (import.meta.env.DEV) delete window.__ascent;
});
</script>

<template>
    <main class="ascent" :class="{ 'is-cover': cover }">
        <header class="topbar">
            <div class="brand">
                <router-link to="/" class="board-link" aria-label="Back to arcade">← Arcade</router-link>
                <span class="brand-line"></span>
                <h1>Ascent<span>.</span></h1>
            </div>
            <div class="top-mission">
                <label v-if="mode === 'builder'">Mission
                    <select v-model="mission" aria-label="Mission">
                        <option v-for="item in missions" :key="item.id" :value="item">{{ item.name }}</option>
                    </select>
                </label>
                <span v-else>{{ mission.name }}</span>
            </div>
            <button v-if="mode === 'builder'" class="primary main-action" @click="rollOut">To pad <span aria-hidden="true">↗</span></button>
            <button v-else class="secondary main-action" :disabled="counting" @click="edit">← Assembly</button>
        </header>

        <div class="workspace" :class="mode">
            <aside v-if="mode === 'builder'" class="assembly-panel">
                <div class="panel-head">
                    <div><p class="eyebrow">VEHICLE ASSEMBLY</p><h2>Stack</h2></div>
                    <span class="count">{{ ids.length }} parts</span>
                </div>
                <div class="reference">
                    <button class="secondary" @click="loadReference">Load reference</button>
                    <button class="secondary" @click="newStack">New stack</button>
                </div>
                <div class="stack-list" aria-label="Vehicle stack from nose to base">
                    <button v-for="(part, reverse) in [...design.parts].reverse()"
                        :key="ids.length - 1 - reverse" class="stack-part"
                        :class="{ picked: selected === ids.length - 1 - reverse, ring: part.kind === 'ring' }"
                        :aria-pressed="selected === ids.length - 1 - reverse"
                        @click="selected = ids.length - 1 - reverse">
                        <span class="part-mark" :class="part.kind"></span>
                        <span><strong>{{ part.name }}</strong>
                            <small v-if="part.kind === 'payload'">{{ fmt(mission.mass) }} kg</small>
                            <small v-else>{{ part.kind === 'ring' ? 'Stage boundary' : `${fmt(part.mass)} kg dry` }}</small>
                        </span>
                    </button>
                </div>
                <div class="part-actions">
                    <button aria-label="Move selected part up" :disabled="selected >= ids.length - 1" @click="movePart(1)">↑</button>
                    <button aria-label="Move selected part down" :disabled="selected <= 0" @click="movePart(-1)">↓</button>
                    <button :disabled="selectedId === 'payload'" @click="removePart">Remove</button>
                </div>
                <div class="inventory-head">
                    <h2>Parts</h2>
                    <label class="snap-label">Snap
                        <select v-model="slot" aria-label="Snap position"><option value="above">Above selected</option><option value="below">Below selected</option></select>
                    </label>
                </div>
                <div class="categories" aria-label="Part category">
                    <button v-for="item in categories" :key="item" :aria-pressed="filter === item" @click="filter = item">{{ item }}</button>
                </div>
                <div class="catalog">
                    <button v-for="part in inventory" :key="part.id" class="catalog-part"
                        :disabled="ids.length >= 24 || (part.kind === 'fairing' && !!design.fairing)"
                        :aria-label="`Add ${part.name}`" @click="snap(part)">
                        <span class="part-mark" :class="part.kind"></span>
                        <span><strong>{{ part.name }}</strong><small>{{ partDetail(part) }}</small>
                            <small v-if="part.kind === 'engine'">{{ part.nozzle }} · {{ fmt(part.min * 100) }}–100% · {{ part.restarts }} restarts</small>
                            <small v-else-if="part.kind === 'motor'">Fixed thrust · burns to depletion</small>
                            <small v-else-if="part.kind === 'tank'">O/F {{ propellants[part.prop].ratio }} · {{ fmt(part.mass) }} kg dry</small>
                        </span>
                        <span class="add-sign" aria-hidden="true">+</span>
                    </button>
                </div>
            </aside>

            <section class="viewport" :aria-label="mode === 'builder' ? '3D assembly viewport' : '3D flight viewport'">
                <div ref="rangeHost" class="scene-host" :class="{ 'scene-cover': cover }"></div>
                <div v-if="graphicsError" class="graphics-error">3D view requires WebGL.</div>
                <div class="view-header">
                    <div class="view-label"><span></span>{{ mode === 'builder' ? 'Assembly bay' : onPad ? 'Launch pad' : view === 'orbit' ? 'Orbit map' : 'Flight camera' }}</div>
                    <div v-if="!graphicsError" class="view-actions">
                        <button class="secondary" title="Reset view (R)" aria-keyshortcuts="R" @click="resetView">Reset view</button>
                        <template v-if="frame?.released">
                            <button class="secondary" :aria-pressed="view === 'orbit'" @click="toggleView">{{ view === 'orbit' ? 'Chase view' : 'Orbit view' }}</button>
                            <button class="secondary" :disabled="frame.status !== 'flying'" @click="togglePause">{{ paused ? 'Resume' : 'Pause' }}</button>
                        </template>
                    </div>
                </div>
                <div v-if="mode === 'builder'" class="view-floor">
                    <div><span class="eyebrow">SELECTED PART</span><strong>{{ design.parts[selected]?.name }}</strong></div>
                    <div class="view-tip">Drag to rotate · Scroll to zoom</div>
                </div>
                <template v-else-if="frame">
                    <div v-if="frame.status === 'success' || frame.status === 'failed'" class="flight-result" :class="frame.status" role="status">
                        <p class="eyebrow">{{ statusText }}</p>
                        <strong>{{ frame.phase }}</strong>
                        <div v-if="frame.stars" class="score" :aria-label="`${frame.stars} of 3 stars`">
                            <span>{{ '★'.repeat(frame.stars) }}{{ '☆'.repeat(3 - frame.stars) }}</span> {{ fmt(frame.margin) }} m/s reserve
                        </div>
                    </div>
                    <div v-if="onPad" class="view-floor pad-floor">
                        <div>
                            <span class="eyebrow">{{ counting ? 'LAUNCH COUNTDOWN' : 'HOLD-DOWN CLAMPS ENGAGED' }}</span>
                            <strong v-if="counting" class="countdown-clock">T−{{ String(Math.ceil(frame.countdown)).padStart(2, '0') }}</strong>
                            <strong role="status">{{ frame.phase }}</strong>
                        </div>
                        <div class="pad-action">
                            <button v-if="waiting" class="primary" @click="launch">LAUNCH</button>
                            <button v-else class="secondary abort-action" @click="abort">ABORT</button>
                            <small class="keyboard">{{ waiting ? 'Space / Enter' : 'Esc' }}</small>
                        </div>
                    </div>
                    <div v-else class="view-floor" :class="{ 'orbit-floor': view === 'orbit' }">
                        <div><span class="eyebrow">T + {{ timecode(frame.time) }}</span>
                            <strong>{{ frame.status === 'flying' ? frame.phase : mission.name }}</strong>
                        </div>
                        <div v-if="view === 'orbit'" class="orbit-legend"><span>◇ Vehicle</span><span>● Ap</span><span>● Pe</span></div>
                        <label class="warp-label">Time warp
                            <select v-model.number="warp" aria-label="Time warp">
                                <option v-for="rate in [1, 2, 4, 8, 16, 32, 64]" :key="rate" :value="rate">{{ rate }}×</option>
                            </select>
                        </label>
                    </div>
                </template>
            </section>

            <aside class="engineering">
                <template v-if="mode === 'builder'">
                    <div class="panel-head"><div><p class="eyebrow">FLIGHT READINESS</p><h2>Engineering</h2></div></div>
                    <div class="mission-brief">
                        <h3>{{ mission.name }}</h3><p>{{ mission.goal }}</p>
                        <small v-if="mission.budget">Cost star ≤ {{ fmt(mission.budget) }} cr · Reserve star ≥ {{ fmt(mission.margin) }} m/s</small>
                    </div>
                    <dl class="metric-grid">
                        <div><dt>Vacuum Δv</dt><dd>{{ fmt(design.vac) }} <small>m/s</small></dd></div>
                        <div><dt>Sea-level Δv</dt><dd>{{ fmt(design.sea) }} <small>m/s</small></dd></div>
                        <div><dt>Liftoff TWR</dt><dd :class="{ warn: design.twr < 1 }">{{ fmt(design.twr, 2) }}</dd></div>
                        <div><dt>Wet mass</dt><dd>{{ fmt(design.fullMass / 1000, 2) }} <small>t</small></dd></div>
                    </dl>
                    <div class="cost"><span>Stack cost</span><strong>{{ fmt(design.cost) }} <small>cr</small></strong></div>
                    <div v-if="design.warnings.length" class="warnings" role="status">
                        <p v-for="warning in design.warnings" :key="warning">{{ warning }}</p>
                    </div>
                    <div class="stage-table">
                        <table>
                            <caption>Stage estimates</caption>
                            <thead><tr><th>Stage</th><th>Vac Δv</th><th>SL Δv</th><th>Burn</th></tr></thead>
                            <tbody><tr v-for="(stage, i) in design.stages" :key="i">
                                <th scope="row">{{ i + 1 }}</th><td>{{ fmt(stage.vac.dv) }}</td><td>{{ fmt(stage.sea.dv) }}</td>
                                <td>{{ fmt(stage.vac.duration) }} s</td>
                            </tr></tbody>
                        </table>
                        <p class="units">Δv in m/s. Burn times at full thrust.</p>
                    </div>
                </template>
                <template v-else-if="frame">
                    <div class="panel-head">
                        <div><p class="eyebrow">{{ statusText }}</p><h2>Telemetry</h2></div>
                        <span class="count">STG {{ frame.stage + 1 }}/{{ frame.stage + remainingStages }}</span>
                    </div>
                    <dl class="metric-grid flight-metrics">
                        <div><dt>Altitude</dt><dd>{{ km(frame.t.altitude) }} <small>km</small></dd></div>
                        <div><dt>Orbital speed</dt><dd>{{ fmt(frame.t.velocity / 1000, 2) }} <small>km/s</small></dd></div>
                        <div><dt>Apoapsis</dt><dd>{{ km(frame.t.apoapsis) }} <small>km</small></dd></div>
                        <div><dt>Periapsis</dt><dd>{{ km(frame.t.periapsis) }} <small>km</small></dd></div>
                        <div><dt>Dynamic pressure</dt><dd>{{ fmt(frame.t.q / 1000, 1) }} <small>kPa</small></dd></div>
                        <div><dt>Load</dt><dd>{{ fmt(frame.t.g, 2) }} <small>g</small></dd></div>
                        <div><dt>TWR</dt><dd>{{ fmt(frame.t.twr, 2) }}</dd></div>
                        <div><dt>Eccentricity</dt><dd>{{ fmt(frame.t.eccentricity, 3) }}</dd></div>
                    </dl>
                    <div class="fuel">
                        <div><span>Stage propellant</span><strong>{{ fmt(frame.t.fuel) }} kg</strong></div>
                        <progress :value="fuelPercent" max="100" aria-label="Stage propellant"></progress>
                        <small>Peak {{ fmt(frame.maxQ / 1000, 1) }} kPa · {{ fmt(frame.peakG, 2) }} g</small>
                    </div>
                    <div class="event-list" v-if="frame.events.length">
                        <h3>Flight log</h3>
                        <p v-for="(event, i) in [...frame.events].reverse().slice(0, 5)" :key="i">
                            <time>{{ timecode(event.time) }}</time>{{ eventLabel(event) }}
                        </p>
                    </div>
                </template>
                <section v-if="mode === 'builder' || waiting" class="program">
                    <div class="program-title">
                        <h3>{{ mode === 'builder' ? 'Gravity turn' : 'Autopilot' }}</h3>
                        <label class="toggle"><input v-model="program.enabled" type="checkbox" aria-label="Enable guidance"> Guidance</label>
                    </div>
                    <div class="program-fields">
                        <label>Pitch-over speed <span><input v-model.number="program.speed" type="number" min="30" max="260" step="5" :disabled="!program.enabled"> m/s</span></label>
                        <label>Pitch-over angle <span><input v-model.number="program.angle" type="number" min="1" max="25" step="1" :disabled="!program.enabled"> °</span></label>
                    </div>
                </section>
            </aside>

            <section v-if="mode === 'flight' && frame" class="controls" aria-label="Flight controls">
                <div class="control-title">
                    <div><p class="eyebrow">{{ onPad ? (program.enabled ? 'Guidance queued' : 'Manual input') : manual ? 'Manual input' : 'Guidance active' }}</p><h2>{{ onPad ? 'Launch controls' : 'Flight controls' }}</h2></div>
                    <button v-if="!onPad && !manual" class="secondary" :disabled="frame.status !== 'flying'" @click="takeControl">Take control</button>
                </div>
                <div class="pilot" :class="{ 'pad-pilot': onPad }">
                    <div v-if="!onPad" class="pitch-controls">
                        <label>Pitch from vertical <strong>{{ fmt(frame.pitch, 0) }}°</strong></label>
                        <div>
                            <button aria-label="Pitch toward vertical" :disabled="frame.status !== 'flying'" @pointerdown="hold('up', $event)" @pointerup="release('up')" @pointercancel="release('up')" @lostpointercapture="release('up')" @click="keyboardPitch('up', $event)">−</button>
                            <button aria-label="Pitch toward horizon" :disabled="frame.status !== 'flying'" @pointerdown="hold('down', $event)" @pointerup="release('down')" @pointercancel="release('down')" @lostpointercapture="release('down')" @click="keyboardPitch('down', $event)">+</button>
                        </div>
                    </div>
                    <div class="throttle-controls">
                        <label for="ascent-throttle">Throttle <strong>{{ solidLit ? 'SOLID' : `${fmt(frame.throttle * 100)}%` }}</strong></label>
                        <input id="ascent-throttle" type="range" min="0" max="1" step="0.01" :value="frame.throttle" :disabled="(!waiting && frame.status !== 'flying') || solidLit" @input="throttleTo($event.target.value)">
                        <button class="secondary" :disabled="(!waiting && frame.status !== 'flying') || solidLit" @click="throttleTo(0)">Cutoff</button>
                    </div>
                    <div v-if="!onPad" class="separation">
                        <button class="secondary" :disabled="!frame.fairing || frame.status !== 'flying'" @click="separation('fairing')">Jettison fairing</button>
                        <button class="primary" :disabled="remainingStages < 2 || solidLit || frame.status !== 'flying'" @click="separation('stage')">Separate stage</button>
                    </div>
                </div>
                <p v-if="!onPad && currentEngine && frame.ignitions" class="engine-state">{{ currentEngine.name }} · {{ Math.max(0, currentEngine.restarts + 1 - frame.ignitions) }} restarts left</p>
                <p v-if="!onPad" class="keyboard">← / → Pitch · ↑ / ↓ Throttle · X Cutoff · Space Stage · F Fairing · M Orbit · P Pause · R Reset view</p>
            </section>
        </div>
    </main>
</template>

<style scoped>
.ascent {
    --bg: #0b101a;
    --panel: #131c29;
    --panel-alt: #101925;
    --line: #303e50;
    --text: #f1ede3;
    --muted: #abb8c7;
    --accent: #f3bd77;
    --ice: #8be0e1;
    min-height: 100vh;
    background: radial-gradient(ellipse at 50% 45%, #182536, var(--bg) 74%);
    color: var(--text);
    font-family: "Instrument Sans", "Helvetica Neue", Arial, sans-serif;
    padding: 0 28px 27px;
    font-variant-numeric: tabular-nums;
}
.topbar {
    min-height: 86px;
    max-width: 1670px;
    margin: auto;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 18px;
}
.brand { display: flex; align-items: center; gap: 18px; }
.brand-line { width: 1px; height: 28px; background: var(--line); }
.board-link { color: var(--muted); text-decoration: none; font-size: 13px; white-space: nowrap; }
.board-link:hover { color: var(--text); }
h1, h2, h3, p, dl, dd { margin: 0; }
h1 { font-size: clamp(32px, 4.1vw, 49px); line-height: 0.95; font-weight: 800; letter-spacing: -0.075em; }
h1 span { color: var(--accent); }
h2 { font-size: 24px; line-height: 1.08; font-weight: 650; letter-spacing: -0.035em; }
h3 { font-size: 14px; font-weight: 650; }
.top-mission { white-space: nowrap; font-size: 14px; }
.top-mission label, .warp-label, .snap-label { color: var(--muted); font-size: 12px; }
.top-mission select { margin-left: 9px; min-width: 157px; }
select, input[type=number] {
    background: #161f2c;
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 5px;
    min-height: 35px;
    padding: 5px 9px;
    font: inherit;
}
button { cursor: pointer; touch-action: manipulation; }
button, a, input, select { outline-offset: 3px; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--ice); }
button:disabled { opacity: 0.43; cursor: default; }
.primary, .secondary {
    min-height: 39px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: 5px;
    font-size: 12px;
    font-weight: 650;
    white-space: nowrap;
}
.primary { background: var(--accent); border-color: var(--accent); color: #20180f; }
.primary:hover:enabled { background: #ffce8f; }
.secondary { background: #1a2636; color: var(--text); }
.secondary:hover:enabled { background: #26384a; }
.main-action { justify-self: end; min-width: 114px; min-height: 43px; font-size: 13px; }
.main-action span { margin-left: 9px; }
.workspace {
    display: grid;
    grid-template-columns: minmax(224px, 0.90fr) minmax(330px, 2.68fr) minmax(257px, 1fr);
    grid-template-areas: "assembly viewport engineering";
    align-items: stretch;
    gap: 13px;
    margin: auto;
    max-width: 1670px;
}
.assembly-panel, .engineering, .controls {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 9px;
    min-width: 0;
}
.assembly-panel { grid-area: assembly; padding: 16px 14px 12px; height: clamp(706px, calc(100vh - 114px), 960px); display: flex; flex-direction: column; }
.engineering { grid-area: engineering; padding: 16px; }
.eyebrow {
    display: block;
    margin: 0 0 6px;
    font: 600 10px/1.35 ui-monospace, SFMono-Regular, Consolas, monospace;
    color: var(--ice);
    text-transform: uppercase;
    letter-spacing: 0.125em;
}
.panel-head, .inventory-head, .program-title, .fuel > div, .control-title { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.count { color: var(--muted); font: 11px ui-monospace, monospace; white-space: nowrap; }
.reference { display: flex; gap: 5px; margin: 12px 0 9px; }
.reference > button { flex: 1; padding-inline: 6px; }
.stack-list { min-height: 92px; max-height: 44%; flex-shrink: 0; overflow: auto; padding: 1px 2px; scrollbar-color: #536579 #141e2c; }
.stack-part, .catalog-part {
    display: flex;
    align-items: center;
    width: 100%;
    gap: 8px;
    min-height: 41px;
    text-align: left;
    border: 1px solid #324152;
    border-radius: 5px;
    margin-bottom: 3px;
    padding: 5px 7px;
    background: #182333;
}
.stack-part:hover, .catalog-part:hover:enabled { background: #223248; }
.stack-part.picked { border-color: var(--accent); background: #332a25; }
.stack-part.ring { border-style: dashed; }
.stack-part strong, .catalog-part strong { display: block; font-size: 12px; line-height: 1.18; font-weight: 640; }
.stack-part small, .catalog-part small { display: block; font: 10px/1.3 ui-monospace, monospace; color: var(--muted); margin-top: 2px; }
.part-mark { width: 13px; height: 18px; border: 1px solid #94a8b8; border-radius: 3px; flex: 0 0 13px; background: linear-gradient(90deg, #899ca8, #4c6575); }
.part-mark.engine { clip-path: polygon(25% 0, 75% 0, 100% 100%, 0 100%); background: #9faebb; border-radius: 0; }
.part-mark.tank { background: linear-gradient(#bfc8ba 0 20%, #c78860 20% 36%, #bfc8ba 36% 100%); }
.part-mark.motor { background: linear-gradient(#e3ab66 0 74%, #7c8692 74%); }
.part-mark.payload { background: #d6ac6f; height: 13px; }
.part-mark.fairing { clip-path: polygon(50% 0, 86% 26%, 100% 49%, 100% 100%, 0 100%, 0 49%, 14% 26%); background: #d8dbcf; }
.part-mark.ring { height: 6px; background: #b48758; }
.part-mark.fins { background: #bb815b; clip-path: polygon(25% 100%, 75% 15%, 100% 100%); }
.part-actions { display: flex; gap: 4px; margin: 5px 0 13px; }
.part-actions button { flex: 1; min-height: 32px; border: 1px solid var(--line); border-radius: 4px; font-size: 12px; }
.part-actions button:hover:enabled { background: #26384a; }
.inventory-head { border-top: 1px solid var(--line); padding-top: 11px; }
.inventory-head h2 { font-size: 20px; }
.snap-label { display: flex; align-items: center; gap: 3px; white-space: nowrap; }
.snap-label select { min-height: 30px; padding: 4px; }
.categories { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; margin: 9px 0; }
.categories button {
    padding: 5px 1px;
    border: 1px solid var(--line);
    border-radius: 4px;
    min-height: 33px;
    color: var(--muted);
    font-size: 11px;
}
.categories button[aria-pressed=true] { color: var(--text); background: #26384a; }
.catalog { overflow: auto; min-height: 92px; scrollbar-color: #536579 #141e2c; padding: 1px 2px; }
.catalog-part { min-height: 52px; }
.add-sign { color: var(--accent); font-size: 19px; margin-left: auto; }
.viewport {
    grid-area: viewport;
    position: relative;
    min-width: 0;
    min-height: 450px;
    overflow: hidden;
    isolation: isolate;
    border-radius: 9px;
    border: 1px solid #425062;
    background: #171f2e;
}
.scene-host { position: absolute; inset: 0; touch-action: none; cursor: grab; }
.scene-host:active { cursor: grabbing; }
.scene-host :deep(canvas) { width: 100%; height: 100%; display: block; }
.graphics-error { position: absolute; inset: 45% 10% auto; text-align: center; }
.view-header, .view-floor { position: absolute; left: 16px; right: 16px; display: flex; justify-content: space-between; gap: 9px; align-items: center; pointer-events: none; }
.view-header { top: 15px; }
.view-floor { bottom: 15px; align-items: end; text-shadow: 0 1px 8px #05080e; }
.view-floor > div:first-child { padding: 5px 8px; border-radius: 4px; background: #101a28b8; }
.view-floor strong { display: block; font-size: 14px; }
.view-label {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #c6dce7;
    background: #101a28dd;
    padding: 7px 9px;
    border: 1px solid #5f83946b;
    border-radius: 4px;
    font: 11px ui-monospace, monospace;
    text-transform: uppercase;
    letter-spacing: 0.06em;
}
.view-label span { width: 6px; height: 6px; border-radius: 50%; background: var(--ice); box-shadow: 0 0 10px #79ceecaa; }
.view-tip { color: #c3cbd5; font-size: 11px; text-align: right; }
.view-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.view-actions button, .warp-label { pointer-events: auto; }
.mission-brief { margin-top: 16px; border-left: 2px solid var(--accent); padding: 1px 0 1px 9px; }
.mission-brief p { color: #ccd6e0; font-size: 13px; line-height: 1.4; margin-top: 5px; }
.mission-brief small { display: block; color: var(--muted); font-size: 11px; line-height: 1.45; margin-top: 6px; }
.metric-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin-top: 15px; background: var(--line); border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
.metric-grid > div { padding: 10px 8px; min-width: 0; background: var(--panel-alt); }
.metric-grid dt { color: var(--muted); font-size: 11px; line-height: 1.1; white-space: nowrap; }
.metric-grid dd { font: 600 clamp(16px, 1.34vw, 23px)/1.1 ui-monospace, monospace; margin-top: 6px; letter-spacing: -0.075em; white-space: nowrap; }
.metric-grid small, .cost small { color: var(--muted); font-size: 10px; font-weight: 500; letter-spacing: 0; }
.metric-grid .warn { color: #ffb599; }
.cost { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); margin-top: 10px; }
.cost strong { font: 600 15px ui-monospace, monospace; color: var(--text); }
.warnings { margin-top: 11px; padding: 7px 9px; background: #332721; color: #ffd5ad; border-radius: 4px; border: 1px solid #a76e4870; font-size: 11px; }
.warnings p + p { margin-top: 5px; }
.stage-table, .program, .event-list { margin-top: 17px; border-top: 1px solid var(--line); padding-top: 13px; }
table { width: 100%; text-align: right; border-collapse: collapse; font: 11px/1.25 ui-monospace, monospace; }
caption { font: 650 14px "Instrument Sans", Arial, sans-serif; text-align: left; margin-bottom: 8px; }
th, td { padding: 6px 1px; border-bottom: 1px solid #273544; }
th { font-weight: 500; }
tr > th:first-child { text-align: left; }
thead { color: var(--muted); }
.units { color: var(--muted); font-size: 10px; margin-top: 6px; }
.toggle { display: inline-flex; gap: 4px; align-items: center; font-size: 11px; color: var(--muted); white-space: nowrap; }
input[type=checkbox], input[type=range] { accent-color: var(--accent); }
.program-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-top: 10px; }
.program-fields label { font-size: 11px; color: var(--muted); }
.program-fields span { display: block; margin-top: 5px; white-space: nowrap; }
.program-fields input { width: 53px; }
.workspace.flight { grid-template-columns: minmax(360px, 3.4fr) minmax(256px, 1fr); grid-template-areas: "viewport engineering" "controls engineering"; }
.flight .viewport { min-height: clamp(400px, calc(100vh - 272px), 830px); }
.flight-result { position: absolute; top: 68px; left: 16px; color: var(--text); background: #111c2df4; border: 1px solid #4c657c; border-radius: 5px; padding: 10px 13px; max-width: calc(100% - 32px); pointer-events: none; }
.flight-result.failed { border-color: #c87566; }
.flight-result.failed .eyebrow { color: #ffa992; }
.flight-result strong { font-size: 16px; }
.score { font-size: 12px; margin-top: 6px; }
.score span { color: var(--accent); margin-right: 5px; letter-spacing: 2px; }
.warp-label { display: flex; align-items: center; gap: 5px; white-space: nowrap; color: var(--text); }
.orbit-legend { display: flex; gap: 8px; color: #fff0b5; font-size: 11px; }
.orbit-legend span:nth-child(2) { color: var(--accent); }
.orbit-legend span:nth-child(3) { color: var(--ice); }
.fuel { margin-top: 15px; color: var(--muted); font-size: 12px; }
.fuel strong { color: var(--text); font-family: ui-monospace, monospace; }
.fuel progress { width: 100%; height: 8px; appearance: none; margin: 8px 0 4px; border-radius: 8px; overflow: hidden; background: #263344; }
.fuel progress::-webkit-progress-bar { background: #263344; }
.fuel progress::-webkit-progress-value { background: var(--ice); }
.fuel progress::-moz-progress-bar { background: var(--ice); }
.fuel small { display: block; }
.event-list p { display: flex; gap: 7px; font-size: 11px; margin-top: 8px; }
.event-list time { color: var(--muted); font-family: ui-monospace, monospace; }
.controls { grid-area: controls; padding: 13px 16px 10px; }
.control-title h2 { font-size: 19px; }
.control-title .eyebrow { margin-bottom: 3px; }
.pilot { display: grid; grid-template-columns: 1fr 1.34fr auto; align-items: end; gap: 13px; margin-top: 9px; }
.pilot.pad-pilot { grid-template-columns: minmax(0, 340px); }
.pad-floor { align-items: end; }
.pad-floor .countdown-clock { font: 700 clamp(26px, 5vw, 40px)/1 ui-monospace, monospace; color: var(--accent); }
.pad-action { display: grid; flex: none; text-align: center; gap: 4px; pointer-events: auto; }
.pad-action button { min-width: 96px; min-height: 44px; }
.pad-action .keyboard { margin-top: 0; }
.abort-action { color: #ffb8a8; border-color: #f0927f; }
.pitch-controls label, .throttle-controls label { display: flex; justify-content: space-between; gap: 6px; font-size: 11px; color: var(--muted); margin-bottom: 4px; }
.pitch-controls strong, .throttle-controls strong { font-family: ui-monospace, monospace; color: var(--text); }
.pitch-controls > div { display: flex; gap: 4px; }
.pitch-controls button { height: 39px; flex: 1; background: #243245; border-radius: 4px; border: 1px solid #3e526b; touch-action: none; }
.pitch-controls button:active { background: #3c556a; }
.throttle-controls { display: grid; grid-template-columns: 1fr auto; gap: 0 5px; }
.throttle-controls label { grid-column: span 2; }
.throttle-controls input { width: 100%; min-width: 55px; }
.separation { display: flex; gap: 4px; }
.keyboard, .engine-state { color: var(--muted); margin-top: 8px; font: 10px/1.3 ui-monospace, monospace; }
.engine-state { color: #c7d6e7; }
.is-cover { padding: 0; }
.is-cover .topbar, .is-cover .assembly-panel, .is-cover .engineering, .is-cover .controls, .is-cover .view-header, .is-cover .view-floor, .is-cover .flight-result { display: none; }
.is-cover .workspace { display: block; max-width: none; }
.is-cover .viewport { width: 100vw; height: 100vh; border: 0; border-radius: 0; }
@media (max-width: 1050px) {
    .ascent { padding-inline: 13px; }
    .workspace { gap: 8px; grid-template-columns: minmax(198px, 0.9fr) minmax(260px, 2fr) minmax(231px, 1fr); }
    .assembly-panel, .engineering { padding-inline: 10px; }
}
@media (max-width: 790px) {
    .ascent { padding: 0 9px 13px; }
    .topbar { min-height: 68px; gap: 7px; }
    .brand { gap: 7px; }
    .brand-line { display: none; }
    .board-link { font-size: 11px; }
    .top-mission label { font-size: 0; }
    .top-mission select { margin: 0; min-width: 0; width: 116px; font-size: 11px; }
    .main-action { min-width: 74px; padding-inline: 7px; min-height: 39px; font-size: 11px; }
    .main-action span { margin-left: 1px; }
    .workspace { grid-template-columns: 1fr 1fr; grid-template-areas: "viewport viewport" "assembly engineering"; }
    .workspace.flight { grid-template-columns: 1fr 1fr; grid-template-areas: "viewport viewport" "controls controls" "engineering engineering"; }
    .viewport, .flight .viewport { min-height: clamp(330px, 54vh, 530px); }
    .assembly-panel { height: 715px; }
    .flight-metrics { grid-template-columns: repeat(4, 1fr); }
}
@media (max-width: 510px) {
    .workspace { grid-template-columns: minmax(0, 1fr); grid-template-areas: "viewport" "assembly" "engineering"; }
    .workspace.flight { grid-template-columns: minmax(0, 1fr); grid-template-areas: "viewport" "controls" "engineering"; }
    .assembly-panel, .engineering { padding: 13px; }
    .assembly-panel { height: auto; }
    .stack-list { max-height: 192px; }
    .catalog { max-height: 145px; }
    .view-header, .view-floor { left: 9px; right: 9px; }
    .view-header { top: 9px; }
    .view-floor { bottom: 9px; }
    .view-actions { gap: 4px; }
    .view-actions button { min-height: 34px; padding-inline: 7px; }
    .view-tip { max-width: 100px; }
    .flight .viewport { min-height: clamp(285px, 42vh, 420px); }
    .flight-metrics { grid-template-columns: repeat(2, 1fr); }
    .pilot { grid-template-columns: 1fr 1.2fr; }
    .separation { grid-column: 1 / -1; }
    .separation button { flex: 1; }
    .pitch-controls button, .separation button { min-height: 44px; }
    .keyboard { display: none; }
    .orbit-legend { display: none; }
}
</style>
