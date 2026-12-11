<template>
    <main class="entry" :class="{ clean, cockpit: camera === 'Cockpit' }">
        <div ref="surface" class="viewport" @pointerdown="dragStart" @pointermove="dragMove"
            @pointerup="dragEnd" @pointercancel="dragEnd" @lostpointercapture="dragEnd" @wheel.prevent="wheel"></div>
        <template v-if="!clean">
            <header class="top">
                <div class="identity">
                    <router-link to="/" aria-label="Back to games" title="Back to games">‹</router-link>
                    <h1>ENTRY</h1>
                    <span>Aster / Flight 01</span>
                </div>
                <div class="phase" :class="{ warning: telemetry.blind > 0.15 }">
                    <i></i>{{ telemetry.blind > 0.15 ? 'COMMS BLACKOUT' : telemetry.phase }}
                </div>
                <div class="options">
                    <button @click="changeCamera" title="Switch camera (C)">{{ camera }}</button>
                    <select v-model="qualityChoice" @change="changeQuality" aria-label="Rendering quality">
                        <option>Auto</option><option>Low</option><option>Medium</option><option>High</option>
                    </select>
                    <button @click="help = !help" :aria-expanded="help" aria-label="Flight controls">?</button>
                </div>
            </header>

            <section class="flight-data" aria-label="Flight instruments">
                <div class="reading prominent"><span>ALTITUDE AMSL</span><strong>{{ altitudeText(telemetry.altitude) }}</strong></div>
                <div class="reading prominent"><span>SPEED</span><strong>{{ Math.round(telemetry.speed).toLocaleString() }} <small>m/s</small></strong></div>
                <div class="instrument-grid">
                    <div class="reading"><span>V/S</span><strong>{{ signed(telemetry.vertical, 1) }} <small>m/s</small></strong></div>
                    <div class="reading"><span>MACH</span><strong>{{ telemetry.altitude > 118000 ? '—' : telemetry.mach.toFixed(2) }}</strong></div>
                    <div class="reading"><span>AOA</span><strong>{{ signed(telemetry.aoa, 0) }}°</strong></div>
                    <div class="reading"><span>AGL</span><strong>{{ telemetry.altitude - telemetry.ground > 40000 ? '—' : altitudeText(telemetry.altitude - telemetry.ground) }}</strong></div>
                </div>
            </section>
            <div class="attitude" aria-label="Attitude indicator">
                <div class="horizon" :style="{ transform: 'rotate(' + (-telemetry.bank) + 'deg) translateY(' + (telemetry.pitch * 1.15) + 'px)' }">
                    <div class="pitch-mark above"><span>10</span><i></i><span>10</span></div>
                    <div class="pitch-mark zero"><span>0</span><i></i><span>0</span></div>
                    <div class="pitch-mark below"><span>10</span><i></i><span>10</span></div>
                </div>
                <div class="reference"><b></b><i></i><b></b></div>
            </div>
            <section class="systems" aria-label="Spacecraft systems">
                <div class="reading"><span>PROPELLANT</span><strong>{{ Math.round(telemetry.fuel * 100) }}%</strong></div>
                <div class="level"><i :style="{ width: (telemetry.fuel * 100) + '%' }"></i></div>
                <div class="reading heat" :class="{ warning: telemetry.heat > 0.64 * HEAT_LIMIT }">
                    <span>SHIELD LOAD</span><strong>{{ Math.round(telemetry.heat / HEAT_LIMIT * 100) }}%</strong>
                </div>
                <div class="level thermal"><i :style="{ width: Math.min(100, telemetry.heat / HEAT_LIMIT * 100) + '%' }"></i></div>
                <div class="instrument-grid auxiliary" v-if="telemetry.altitude > 118000">
                    <div class="reading"><span>AP</span><strong>{{ altitudeText(telemetry.ap) }}</strong></div>
                    <div class="reading"><span>PE</span><strong>{{ altitudeText(telemetry.pe) }}</strong></div>
                </div>
                <div v-else class="readout">
                    <span>RUNWAY 09</span><strong>{{ (Math.hypot(telemetry.along, telemetry.across) / 1000).toFixed(1) }} km</strong>
                    <small>{{ telemetry.along > 0 ? 'BEHIND' : signed(telemetry.runwayError, 0) + '° BEARING' }} · {{ Math.abs(telemetry.across / 1000).toFixed(1) }} km XTK</small>
                    <small v-if="telemetry.along < 0 && telemetry.along > -25000">{{ signed(telemetry.glideError, 1) }}° GLIDE</small>
                </div>
            </section>

            <section v-if="help" class="guide">
                <button class="dismiss" @click="help = false" aria-label="Close flight controls">×</button>
                <h2>Flight controls</h2>
                <p>Start the retrograde burn from low orbit. During entry, hold about +40° angle of attack to keep the ceramic belly into the flow. Track Runway 09 and flare before touchdown.</p>
                <dl>
                    <dt>W / S</dt><dd>Pitch up / down</dd><dt>A / D</dt><dd>Bank left / right</dd>
                    <dt>Shift / Ctrl</dt><dd>Increase / decrease throttle</dd><dt>B</dt><dd>Airbrake</dd>
                    <dt>F / G</dt><dd>Flaps / gear</dd><dt>C / R</dt><dd>Change / reset camera</dd>
                    <dt>Drag · wheel / pinch</dt><dd>Look · zoom</dd>
                </dl>
                <p>Assist can fly through touchdown. To take over, switch to Manual at any time.</p>
            </section>
            <section v-if="telemetry.done || error" class="result" role="status">
                <span>{{ error ? 'DISPLAY' : 'FLIGHT COMPLETE' }}</span>
                <h2>{{ telemetry.done || 'WebGL unavailable' }}</h2>
                <p v-if="telemetry.touchdown">Touchdown at {{ Math.abs(telemetry.touchdown.vertical).toFixed(1) }} m/s vertical and {{ Math.round(telemetry.touchdown.speed) }} m/s airspeed.</p>
                <p v-else-if="error">Entry needs hardware-accelerated WebGL.</p>
                <p v-else>The shield exceeded its thermal limit.</p>
                <button @click="resetFlight">Restart in orbit</button>
            </section>
            <footer class="bottom">
                <div class="mission">
                    <span>MISSION</span>
                    <strong>{{ instruction }}</strong>
                </div>
                <div class="controls">
                    <button v-if="telemetry.phase === 'Orbit'" class="primary" @click="deorbit">Deorbit burn</button>
                    <button :class="{ selected: assisted }" @click="toggleAssist" :aria-pressed="assisted">{{ assisted ? 'Assist on' : 'Manual' }}</button>
                    <button @click="togglePause" :aria-label="paused ? 'Resume' : 'Pause'">{{ paused ? 'Resume' : 'Pause' }}</button>
                    <button @click="cycleWarp" aria-label="Time acceleration">{{ warpMode === null ? 'Auto ×' + displayedWarp : '×' + warpMode }}</button>
                </div>
            </footer>
            <div class="touch">
                <div class="stick" aria-label="Virtual flight stick" @pointerdown="stickStart" @pointermove="stickMove"
                    @pointerup="stickEnd" @lostpointercapture="stickEnd" @pointercancel="stickEnd">
                    <div :style="{ transform: 'translate(' + (stickX * 23) + 'px,' + (stickY * -23) + 'px)' }"></div>
                </div>
                <div class="touch-inputs">
                    <label>THR <input v-model.number="throttle" type="range" min="0" max="1" step="0.02" aria-label="Throttle"></label>
                    <div>
                        <button :aria-pressed="brake" @click="brake = !brake">Brake</button>
                        <button :aria-pressed="telemetry.flaps" @click="flaps">Flaps</button>
                        <button :aria-pressed="telemetry.gear" @click="gear">Gear</button>
                    </div>
                </div>
            </div>
            <div class="desktop-trim">
                <button :aria-pressed="brake" @click="brake = !brake">BRAKE</button>
                <button :aria-pressed="telemetry.flaps" @click="flaps">FLAPS {{ telemetry.flaps ? 'ON' : 'OFF' }}</button>
                <button :aria-pressed="telemetry.gear" @click="gear">GEAR {{ telemetry.gear ? 'DOWN' : 'UP' }}</button>
                <label>THR <input v-model.number="throttle" type="range" min="0" max="1" step="0.02" aria-label="Throttle"></label>
            </div>
        </template>
    </main>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { Flight, STEP, HEAT_LIMIT } from './entry/flight.mjs'
import { clamp } from './entry/planet.mjs'
import { autoQuality, createView } from './entry/view.js'

const surface = ref(null)
const qualityChoice = ref('Auto')
const assisted = ref(true)
const paused = ref(false)
const help = ref(false)
const clean = ref(false)
const camera = ref('Chase')
const error = ref(false)
const throttle = ref(0)
const brake = ref(false)
const stickX = ref(0), stickY = ref(0)
const warpMode = ref(null)
const displayedWarp = ref(1)
let flight = new Flight()
flight.assist = true
let view
let animation
let last = 0
let inputTime = 0
let hudTime = 0
let accumulator = 0
let started = false
let frozen = false
let activeStick = null
const telemetry = reactive({ ...flight, ap: 185000, pe: 185000, pitch: 0 })
const keys = new Set()
const pointers = new Map()
const frameTimes = []
const submissions = []
const instruction = computed(() => {
    if (telemetry.done) return 'Flight ended'
    if (telemetry.phase === 'Orbit') return 'Lower periapsis with a retrograde burn'
    if (telemetry.phase === 'Deorbit burn') return 'Aligning retrograde and lowering periapsis'
    if (telemetry.phase === 'Coast') return 'Coast to atmospheric interface'
    if (telemetry.blind > 0.15) return 'Hold the heat shield into the flow'
    if (telemetry.phase === 'Entry') return 'Bleed speed before the descent'
    return telemetry.gear ? 'Runway 09 · flare before touchdown' : 'Runway 09 · descend and configure for landing'
})
const altitudeText = value => Number.isFinite(value) ?
    (Math.abs(value) >= 1000 ? (value / 1000).toFixed(value > 100000 ? 0 : 1) + ' km' : Math.round(value) + ' m') : '∞'
const signed = (value, decimals) => (value > 0 ? '+' : '') + value.toFixed(decimals)
function publish() {
    const [ap, pe] = flight.altitude > 118000 ? flight.apsides() : [0, 0]
    const pitch = Math.asin(clamp(flight.forward.dot(flight.position) / flight.position.length(), -1, 1)) * 180 / Math.PI
    Object.assign(telemetry, flight, { ap, pe, pitch })
    if (flight.assist && !flight.burn) throttle.value = flight.throttle
}
function changeQuality() {
    view?.quality(qualityChoice.value === 'Auto' ? autoQuality() : qualityChoice.value)
}
function toggleAssist() {
    assisted.value = !assisted.value
    flight.assist = assisted.value
}
function togglePause() { paused.value = !paused.value }
function cycleWarp() {
    const modes = [null, 1, 4, 16, 48]
    warpMode.value = modes[(modes.indexOf(warpMode.value) + 1) % modes.length]
}
function deorbit() {
    flight.deorbit()
    started = true
    paused.value = false
    publish()
}
function gear() {
    if (flight.assist) toggleAssist()
    flight.gear = !flight.gear
    publish()
}
function flaps() {
    if (flight.assist) toggleAssist()
    flight.flaps = !flight.flaps
    publish()
}
function resetFlight() {
    flight = new Flight()
    flight.assist = assisted.value
    started = false
    frozen = false
    accumulator = 0
    throttle.value = 0
    brake.value = false
    paused.value = false
    if (view) {
        view.transitions.length = 0
        view.resetCamera()
    }
    publish()
}
function changeCamera() {
    const modes = ['Chase', 'Cockpit', 'Free']
    camera.value = modes[(modes.indexOf(camera.value) + 1) % modes.length]
    if (view) {
        view.view.mode = camera.value
        view.resetCamera()
    }
}
const controlCodes = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
    'ShiftLeft','ControlLeft','ShiftRight','ControlRight','KeyB','KeyC','KeyR','KeyG','KeyF','Space'])
function keyDown(event) {
    if (event.target?.closest?.('select, input') || (event.code === 'Space' && event.target?.closest?.('button, a'))) return
    if (!controlCodes.has(event.code)) return
    event.preventDefault()
    keys.add(event.code)
    if (event.repeat) return
    if (event.code === 'KeyC') changeCamera()
    if (event.code === 'KeyR') view?.resetCamera()
    if (event.code === 'KeyG') gear()
    if (event.code === 'KeyF') flaps()
    if (event.code === 'Space') togglePause()
}
function keyUp(event) { keys.delete(event.code) }
function blur() { keys.clear() }
function dragStart(event) {
    surface.value.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, [event.clientX,event.clientY])
}
function dragMove(event) {
    const previous = pointers.get(event.pointerId)
    if (!previous || !view) return
    const current = [event.clientX,event.clientY]
    pointers.set(event.pointerId,current)
    if (pointers.size === 2) {
        const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1]
        const previousGap = Math.hypot(previous[0]-other[0],previous[1]-other[1])
        const gap = Math.hypot(current[0]-other[0],current[1]-other[1])
        view.view.zoom = clamp(view.view.zoom * previousGap / Math.max(gap,1),0.46,3.15)
    } else {
        view.view.azimuth -= (current[0]-previous[0])*0.006
        view.view.pitch = clamp(view.view.pitch + (current[1]-previous[1])*0.005,-1.4,1.4)
    }
}
function dragEnd(event) { pointers.delete(event.pointerId) }
function wheel(event) {
    if (view) view.view.zoom = clamp(view.view.zoom * Math.exp(event.deltaY*0.001),0.46,3.15)
}
function stickStart(event) {
    if (activeStick !== null) return
    activeStick = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    stickMove(event)
}
function stickMove(event) {
    if (event.pointerId !== activeStick) return
    const b = event.currentTarget.getBoundingClientRect()
    stickX.value = clamp((event.clientX - b.left - b.width/2)/29,-1,1)
    stickY.value = clamp((b.top+b.height/2-event.clientY)/29,-1,1)
}
function stickEnd(event) {
    if (event.pointerId !== activeStick) return
    activeStick = null
    stickX.value = 0
    stickY.value = 0
}
const down = (...codes) => Number(codes.some(code => keys.has(code)))
function autoWarp() {
    if (flight.rollout) return 4
    if (!started || flight.done) return 1
    if (!flight.assist) return flight.altitude > 118000 ? 70 : 1
    if (flight.phase === 'Deorbit burn') return 12
    if (flight.altitude > 118000) return 105
    if (flight.speed > 205 || flight.altitude > 5000) return 46
    return flight.along < -14_000 ? 24 : 8
}
function tick(now) {
    animation = requestAnimationFrame(tick)
    if (last && !frozen) {
        frameTimes.push(now-last)
        if (frameTimes.length > 300) frameTimes.shift()
    }
    const realDt = last ? Math.min((now-last)/1000,0.1) : 0
    last = now
    if (frozen) return
    const pitch = clamp(stickY.value + down('KeyW','ArrowUp') - down('KeyS','ArrowDown'),-1,1)
    const roll = clamp(stickX.value + down('KeyD','ArrowRight') - down('KeyA','ArrowLeft'),-1,1)
    if (!flight.assist && !flight.burn) {
        throttle.value = clamp(throttle.value + realDt*0.65*(down('ShiftLeft','ShiftRight')-down('ControlLeft','ControlRight')),0,1)
        if (pitch || roll || throttle.value > 0) started = true
    }
    displayedWarp.value = warpMode.value ?? autoWarp()
    if (!paused.value && (!flight.done || flight.rollout) && started) {
        accumulator += realDt*displayedWarp.value
        const input = { pitch, roll, throttle: throttle.value, brake: Number(brake.value || down('KeyB')) }
        while (accumulator >= STEP && (!flight.done || flight.rollout)) {
            flight.step(STEP,input)
            accumulator -= STEP
        }
        inputTime += realDt
    }
    view.render(flight,inputTime)
    submissions.push(view.stats().submitMs)
    if (submissions.length > 300) submissions.shift()
    if (now-hudTime > 88) {
        publish()
        hudTime = now
    }
}

onMounted(() => {
    try {
        view = createView(surface.value,autoQuality())
    } catch (failure) {
        console.error(failure)
        error.value = true
        return
    }
    animation = requestAnimationFrame(tick)
    window.addEventListener('keydown',keyDown)
    window.addEventListener('keyup',keyUp)
    window.addEventListener('blur',blur)
    if (import.meta.env.DEV) {
        window.__entry = {
            begin() {
                resetFlight()
                flight.assist = true
                assisted.value = true
                deorbit()
                frozen = true
            },
            advance(marker) {
                frozen = true
                const start = performance.now()
                let steps = 0
                const goals = {
                    plasma: () => flight.blind >= 0.52,
                    switch: () => flight.blind >= 1 && flight.altitude < 90_950,
                    high: () => flight.local && flight.blind < 0.02 && flight.altitude < 46_000,
                    low: () => flight.altitude - flight.ground < 2800 && flight.along > -40_000,
                    landing: () => Boolean(flight.done),
                }
                while (!goals[marker]() && !flight.done && steps < 50_000) {
                    flight.step()
                    steps++
                }
                inputTime = flight.time / 8
                publish()
                return { ms: performance.now()-start, steps, phase: flight.phase, done: flight.done,
                    time: flight.time, altitude: flight.altitude, blind: flight.blind, local: flight.local }
            },
            draw() { view.render(flight,inputTime); publish(); return view.stats() },
            inspect: () => ({ canvas: surface.value.querySelector('canvas').getBoundingClientRect().toJSON(),
                transitions: view.transitions, camera: camera.value, frozen, stats: view.stats(), frameTimes, submissions,
                zoom: view.view.zoom, azimuth: view.view.azimuth,
                quality: qualityChoice.value === 'Auto' ? autoQuality() : qualityChoice.value }),
            cover() { clean.value = true },

        }
    }
})
onBeforeUnmount(() => {
    cancelAnimationFrame(animation)
    window.removeEventListener('keydown',keyDown)
    window.removeEventListener('keyup',keyUp)
    window.removeEventListener('blur',blur)
    view?.dispose()
    if (import.meta.env.DEV) delete window.__entry
})
</script>

<style scoped>
.entry {
    position: fixed; inset: 0; overflow: hidden; background: #050b15; color: #e8f2f4;
    font-family: 'Geist Mono', 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px;
    --edge: rgba(178, 219, 227, .24); --muted: #a4c3ca; --accent: #baf2e5;
}
.viewport { position: absolute; inset: 0; touch-action: none; cursor: grab; }
.viewport:active { cursor: grabbing; }
.viewport :deep(canvas) { display: block; width: 100%; height: 100%; }
.top, .bottom { pointer-events: none; position: absolute; display: flex; align-items: center; justify-content: space-between; left: 0; right: 0; }
.top { top: 0; min-height: 62px; padding: 11px 23px; gap: 8px; background: linear-gradient(180deg, #030912e3, #03091200); }
.identity, .options, .controls { display: flex; align-items: center; gap: 7px; }
.identity a, button, select { pointer-events: auto; }
.identity a { color: var(--accent); text-decoration: none; font-size: 26px; padding: 0 9px 3px; line-height: 1; }
.identity h1 { margin: 0; font: 700 22px/1 ui-sans-serif, system-ui, sans-serif; letter-spacing: .25em; }
.identity span { color: var(--muted); margin-left: 10px; }
button, select { color: #e5f4f2; border: 1px solid var(--edge); background: #0c1b26c9; border-radius: 4px; padding: 7px 10px; line-height: 1.2; }
button:hover, select:hover, button:focus-visible, select:focus-visible { border-color: #c7faf0; }
[aria-pressed='true'], button.selected { color: var(--accent); border-color: #65b9ac; }
button.primary { color: #07221e; background: #afeada; border-color: #d0fff0; font-weight: 700; }
.phase { text-transform: uppercase; letter-spacing: .17em; display: flex; align-items: center; gap: 8px; color: var(--accent); text-shadow: 0 1px 4px #07131e; }
.phase i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; box-shadow: 0 0 9px currentColor; }
.warning { color: #ffb78e !important; }
.flight-data, .systems { pointer-events: none; position: absolute; top: 80px; min-width: 144px; padding: 12px 13px; background: #071421b8; border: 1px solid var(--edge); border-radius: 4px; box-shadow: 0 6px 28px #03091229; }
.flight-data { left: 22px; }
.systems { right: 22px; min-width: 158px; }
.reading { display: flex; flex-direction: column; gap: 1px; }
.reading span, .readout span, .mission span, .result span { color: var(--muted); font-size: 9px; letter-spacing: .13em; }
.reading strong { color: #f5fbfb; font-weight: 500; font-variant-numeric: tabular-nums; }
.reading small { font-size: .65em; color: var(--muted); }
.prominent { margin-bottom: 8px; }
.prominent strong { font-size: 18px; }
.instrument-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 12px; padding-top: 8px; border-top: 1px solid var(--edge); }
.systems > .reading { flex-direction: row; align-items: center; justify-content: space-between; gap: 12px; }
.level { width: 100%; height: 3px; background: #3a5363; margin: 4px 0 9px; border-radius: 2px; overflow: hidden; }
.level i { display: block; height: 100%; background: #95d6d1; }
.level.thermal i { background: #ff9a62; }
.readout { display: grid; gap: 2px; padding-top: 5px; border-top: 1px solid var(--edge); }
.readout small { color: var(--muted); font-size: 8px; }
.attitude { pointer-events: none; position: absolute; width: 146px; height: 110px; left: 50%; top: 50%; transform: translate(-50%,-50%); color: #baffec; opacity: .58; overflow: hidden; text-shadow: 0 1px 4px #081b29; }
.horizon { position: absolute; inset: 0; transform-origin: center; }
.pitch-mark { position: absolute; left: 50%; transform: translate(-50%,-50%); display: flex; align-items: center; gap: 5px; font-size: 8px; }
.pitch-mark i { display: block; height: 1px; width: 34px; background: currentColor; }
.pitch-mark.zero i { width: 60px; }
.above { top: 28px; } .zero { top: 55px; } .below { top: 82px; }
.reference { display: flex; gap: 12px; align-items: center; justify-content: center; position: absolute; inset: 0; color: #d8fff4; }
.reference b { width: 19px; height: 5px; border-bottom: 1px solid currentColor; }
.reference b:first-child { border-right: 1px solid currentColor; }
.reference b:last-child { border-left: 1px solid currentColor; }
.reference i { width: 5px; height: 5px; border: 1px solid currentColor; transform: rotate(45deg); }
.cockpit .attitude { opacity: .95; }
.bottom { bottom: 0; gap: 10px; padding: 20px 23px 17px; background: linear-gradient(0deg,#030912ed,#03091200); }
.mission { display: grid; gap: 3px; text-shadow: 0 1px 5px #000; }
.mission strong { font-weight: 500; }
.desktop-trim { position: absolute; right: 23px; bottom: 67px; display: flex; align-items: center; gap: 5px; font-size: 9px; }
.desktop-trim button { padding: 5px 7px; }
.desktop-trim label, .touch-inputs label { display: flex; gap: 5px; align-items: center; border: 1px solid var(--edge); background: #0c1b26dd; border-radius: 4px; padding: 3px 7px; }
input[type=range] { width: 70px; accent-color: #9be4d6; }
.guide, .result { position: absolute; width: min(88%, 410px); padding: 22px; border: 1px solid var(--edge); border-radius: 6px; background: #081825f5; box-shadow: 0 18px 90px #01050d85; }
.guide { right: 22px; top: 72px; z-index: 1; }
.result { left: 50%; bottom: 89px; transform: translateX(-50%); text-align: center; }
.guide h2, .result h2 { font: 650 22px/1.25 ui-sans-serif, system-ui, sans-serif; letter-spacing: -.025em; margin: 3px 0 11px; }
.guide p, .result p { line-height: 1.55; color: var(--muted); margin-bottom: 10px; }
.guide dl { display: grid; grid-template-columns: auto 1fr; gap: 5px 13px; margin-bottom: 12px; }
.guide dd { color: var(--muted); }
.dismiss { position: absolute; right: 12px; top: 12px; }
.touch { display: none; }
@media (pointer: coarse) {
    .desktop-trim { display: none; }
    .touch { display: flex; justify-content: space-between; align-items: flex-end; position: absolute; left: 13px; right: 13px; bottom: 83px; pointer-events: none; }
    .stick { display: grid; place-items: center; width: 83px; height: 83px; touch-action: none; pointer-events: auto; border-radius: 50%; border: 1px solid #9dbcbf69; background: #081a2b7d; }
    .stick > div { width: 31px; height: 31px; border-radius: 50%; background: #b4e8ea69; border: 1px solid #c5f6f5; }
    .touch-inputs { display: grid; gap: 6px; pointer-events: auto; }
    .touch-inputs > div { display: flex; justify-content: flex-end; gap: 4px; }
    .touch-inputs button { min-height: 34px; }
}
@media (max-width: 650px) {
    .top { padding: 8px 9px; min-height: 47px; }
    .identity h1 { font-size: 15px; letter-spacing: .17em; }
    .identity span { display: none; }
    .identity a { padding: 0 4px 3px; }
    .phase { letter-spacing: .065em; font-size: 9px; gap: 4px; }
    .phase i { width: 4px; height: 4px; }
    .options { gap: 3px; }
    .options button, .options select { padding: 5px; font-size: 10px; }
    .flight-data, .systems { top: 52px; padding: 7px 8px; min-width: 104px; }
    .flight-data { left: 9px; }
    .systems { right: 9px; }
    .reading span { font-size: 8px; letter-spacing: .07em; }
    .reading strong { font-size: 11px; }
    .prominent strong { font-size: 15px; }
    .prominent { margin-bottom: 4px; }
    .instrument-grid { gap: 3px 7px; padding-top: 5px; }
    .bottom { padding: 7px 9px max(9px, env(safe-area-inset-bottom)); align-items: flex-start; flex-direction: column; gap: 5px; }
    .mission { font-size: 10px; }
    .mission span { font-size: 8px; }
    .controls { gap: 4px; }
    .controls button { padding: 6px 7px; font-size: 10px; min-height: 33px; }
    .guide { right: 9px; top: 55px; }
    .result { bottom: 178px; }
    .desktop-trim { right: 9px; bottom: 74px; }
}
</style>
