<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { byId, halls, sources, stops, tour } from './linuxCastle/guide.mjs'
import { blocked, bounds, floorHeight, roomAt, spawn } from './linuxCastle/level.mjs'
import { walkRoute } from './linuxCastle/navigation.mjs'
import { createCastle } from './linuxCastle/scene.js'
import { clearProgress, loadProgress, saveProgress, trials } from './linuxCastle/trials.mjs'
import './linuxCastle/castle.css'

const shell = ref(null)
const canvas = ref(null)
const ready = ref(false)
const touch = ref(false)
const notice = ref('')
const started = ref(false)
const locked = ref(false)
const panel = ref('')
const plaque = ref(null)
const place = ref('town')
const target = ref(null)
const visitCount = ref(0)
const tourIndex = ref(-1)
const touring = ref(false)
const mapPosition = ref({ ...spawn })
const joystick = ref({ x: 0, y: 0 })
const error = ref('')
const seals = ref({})
const trialMisses = ref([])
const trialNote = ref('')
const goal = ref(null)
const visited = new Set()
const keys = new Set()
const player = { ...spawn, yaw: 0, pitch: .04, y: 1.65 }
let world
let animation
let lastFrame
let lastHud = 0
let travel = []
let stickId
let lookGesture
let observer
let audio
let flashTimer
let debugPose = false
let stride = 0
let gait = 0

const allVisited = computed(() => visitCount.value === stops.length)
const sealCount = computed(() => Object.keys(seals.value).length)
const goldCount = computed(() => Object.values(seals.value).filter(kind => kind === 'gold').length)
const allSealed = computed(() => sealCount.value === stops.length)
const trial = computed(() => plaque.value && plaque.value.entry === null ? trials[plaque.value.stop.id] : null)
const tourStop = computed(() => byId[tour[tourIndex.value]])
const currentPlace = computed(() => byId[place.value])
const marker = computed(() => ({
    left: `${100 * (mapPosition.value.x - bounds.left) / (bounds.right - bounds.left)}%`,
    top: `${100 * (mapPosition.value.z - bounds.top) / (bounds.bottom - bounds.top)}%`,
}))

function visit(id) {
    if (visited.has(id)) return
    visited.add(id)
    visitCount.value = visited.size
    saveProgress(visited, seals.value)
}

function restoreProgress() {
    const saved = loadProgress()
    for (const id of saved.visited) if (byId[id]) visited.add(id)
    visitCount.value = visited.size
    seals.value = Object.fromEntries(Object.entries(saved.seals).filter(([id, kind]) => byId[id] && (kind === 'gold' || kind === 'silver')))
}

function resetProgress() {
    clearProgress()
    visited.clear()
    visitCount.value = 0
    seals.value = {}
    for (const stop of stops) world.seal(stop.id, 'empty', true)
    if (started.value && place.value) visit(place.value)
    report('Progress reset. The ledger is blank again.')
}

function answerTrial(index) {
    const { stop } = plaque.value
    const challenge = trials[stop.id]
    if (seals.value[stop.id] || trialMisses.value.includes(index)) return
    if (index !== challenge.answer) {
        trialMisses.value = [...trialMisses.value, index]
        trialNote.value = 'Not quite. Read the plaque above once more and choose again.'
        return
    }
    const kind = trialMisses.value.length ? 'silver' : 'gold'
    seals.value = { ...seals.value, [stop.id]: kind }
    trialNote.value = ''
    saveProgress(visited, seals.value)
    world.seal(stop.id, kind)
    if (allSealed.value) {
        ringBell()
        report('Every seal is yours. The bells ring for the Keeper of the Kernel.')
    } else {
        chime(trialMisses.value.length === 0)
        report(`${trialMisses.value.length ? 'Silver' : 'Gold'} seal of the ${stop.title} · ${sealCount.value} of ${stops.length}`)
    }
}

function report(message) {
    notice.value = message
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => { notice.value = '' }, 5000)
}

function stopInput() {
    keys.clear()
    stickId = undefined
    joystick.value = { x: 0, y: 0 }
    lookGesture = undefined
    if (document.pointerLockElement === canvas.value) document.exitPointerLock()
}

function openPanel(name) {
    if (panel.value === name) {
        dismiss()
        return
    }
    stopInput()
    panel.value = name
    nextTick(() => shell.value?.querySelector('.castle-panel button')?.focus())
}

function dismiss() {
    panel.value = ''
    canvas.value?.focus({ preventScroll: true })
}

function lockPointer() {
    if (touch.value || document.pointerLockElement === canvas.value) return
    canvas.value?.requestPointerLock?.()?.catch(() => {})
}

function begin() {
    if (!ready.value) return
    started.value = true
    canvas.value?.focus({ preventScroll: true })
    visit('town')
    lockPointer()
}

function tourTo(index) {
    if (!ready.value || index < 0 || index >= tour.length) return
    const path = walkRoute(player, tour[index])
    if (!path.length) {
        report('Move toward the main aisle to resume the tour.')
        return
    }
    started.value = true
    travel = path
    tourIndex.value = index
    touring.value = true
    stopInput()
    dismiss()
}

function haltTour() {
    travel = []
    touring.value = false
    report('Tour paused. You can explore and resume from here.')
}

function lookAt(x, z) {
    return Math.atan2(player.x - x, player.z - z)
}

function compareAngle(a, b) {
    return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

function localTarget() {
    const candidates = []
    for (const stop of stops) {
        const add = (point, entry, title) => {
            const distance = Math.hypot(point.x - player.x, point.z - player.z)
            const angle = Math.abs(compareAngle(lookAt(point.x, point.z), player.yaw))
            if (distance > 3.12 || (distance > 1.65 && angle > 1.08)) return
            if (distance > 1.1 && Math.abs(floorHeight(point.x, point.z) - floorHeight(player.x, player.z)) > .85) return
            candidates.push({ stop, entry, title, rating: distance + angle * .48 })
        }
        add(stop.plaque, null, stop.subsystem)
        stop.exhibitPoints.forEach((point, index) => add(point, index, stop.exhibits[index][0]))
    }
    candidates.sort((a, b) => a.rating - b.rating)
    return candidates[0] ?? null
}

function openPlaque(item) {
    plaque.value = item
    trialMisses.value = []
    trialNote.value = ''
    visit(item.stop.id)
    openPanel('plaque')
}

function read() {
    if (panel.value) {
        dismiss()
        return
    }
    const item = localTarget()
    if (item) openPlaque(item)
}

function play(notes) {
    try {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (!Audio) return
        audio ??= new Audio()
        if (audio.state === 'suspended') audio.resume().catch(() => {})
        for (const [frequency, level, delay = 0, length = 1.5] of notes) {
            const tone = audio.createOscillator()
            const gain = audio.createGain()
            const start = audio.currentTime + delay
            tone.frequency.value = frequency
            gain.gain.setValueAtTime(.0001, start)
            gain.gain.exponentialRampToValueAtTime(level, start + .012)
            gain.gain.exponentialRampToValueAtTime(.001, start + length)
            tone.connect(gain).connect(audio.destination)
            tone.start(start)
            tone.stop(start + length + .1)
        }
    } catch {
        // The scene conveys the same event if audio is unavailable.
    }
}

function ringBell() {
    world.ring()
    play([[312, .11], [503, .065], [761, .042]])
}

function chime(gold) {
    const root = gold ? 523.25 : 440
    play([[root, .05, 0, .7], [root * 1.25, .045, .11, .7], [root * 1.5, .04, .22, 1.1], [root * 2, gold ? .025 : .012, .33, 1.3]])
}

const demoLabel = computed(() => {
    if (!plaque.value) return ''
    const { stop, entry } = plaque.value
    if (stop.id === 'gate' && entry === 1) return 'Ask for the time'
    if (stop.id === 'gate' && entry === 2) return 'Submit read(0, buffer, 4)'
    if (stop.id === 'irq' && (entry === 0 || entry === null)) return 'Ring the bell'
    if (stop.id === 'modules' && (entry === 0 || entry === null)) return 'Toggle the scaffold tower'
    if (stop.id === 'power' && (entry === 1 || entry === null)) return 'Toggle the lamps'
    return ''
})

function runDemo() {
    const { stop, entry } = plaque.value
    dismiss()
    if (stop.id === 'gate' && entry === 1) report(`vDSO window · ${new Date().toLocaleTimeString()} · answered in user space`)
    if (stop.id === 'gate' && entry === 2) report('Example read result · 4 bytes delivered to the caller')
    if (stop.id === 'irq') {
        ringBell()
        report('Hard IRQ runner dispatched. Watch for the deferred worker.')
    }
    if (stop.id === 'modules') report(world.scaffold() ? 'The module tower is in place.' : 'The module tower has been removed.')
    if (stop.id === 'power') report(world.toggleLamps() ? 'Wake event · lamps restored' : 'Suspend exhibit · lamps extinguished')
}

const movementCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function keydown(event) {
    if (!ready.value || event.altKey || event.ctrlKey || event.metaKey) return
    if (!event.repeat) {
        if (event.code === 'KeyM') openPanel('map')
        if (event.code === 'KeyE' && started.value) read()
        if (event.code === 'Escape' && panel.value) dismiss()
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') keys.add(event.code)
    if (started.value && !panel.value && movementCodes.has(event.code)) {
        event.preventDefault()
        if (touring.value) haltTour()
        keys.add(event.code)
    }
}

function keyup(event) {
    keys.delete(event.code)
}

function rotate(dx, dy, sensitivity) {
    player.yaw -= dx * sensitivity
    player.pitch = Math.max(-1.18, Math.min(1.18, player.pitch - dy * sensitivity))
}

function mouseLook(event) {
    if (locked.value && !panel.value && !touring.value) rotate(event.movementX, event.movementY, .00225)
}

function pointerLockChange() {
    locked.value = document.pointerLockElement === canvas.value
}

function canvasDown(event) {
    if (!started.value || panel.value || touring.value) return
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        lookGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: 0 }
        canvas.value.setPointerCapture(event.pointerId)
    } else if (!locked.value) {
        canvas.value.focus()
        lockPointer()
    }
}

function canvasMove(event) {
    if (lookGesture?.id !== event.pointerId) return
    const dx = event.clientX - lookGesture.x
    const dy = event.clientY - lookGesture.y
    lookGesture.x = event.clientX
    lookGesture.y = event.clientY
    lookGesture.travel += Math.hypot(dx, dy)
    if (lookGesture.travel >= 5) rotate(dx, dy, .005)
}

function canvasUp(event) {
    if (lookGesture?.id !== event.pointerId) return
    if (event.type === 'pointerup' && lookGesture.travel < 9) read()
    lookGesture = undefined
}

function moveStick(event) {
    if (stickId !== event.pointerId) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width * .37)
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height * .37)
    const magnitude = Math.max(1, Math.hypot(x, y))
    joystick.value = { x: x / magnitude, y: y / magnitude }
}

function startStick(event) {
    if (stickId !== undefined) return
    event.currentTarget.setPointerCapture(event.pointerId)
    stickId = event.pointerId
    moveStick(event)
}

function endStick(event) {
    if (event.pointerId !== stickId) return
    stickId = undefined
    joystick.value = { x: 0, y: 0 }
}

function move(dx, dz) {
    const opening = world.doorOpenness
    if (!blocked(player.x + dx, player.z, opening)) player.x += dx
    if (!blocked(player.x, player.z + dz, opening)) player.z += dz
}

function manualMove(dt) {
    const side = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')) + joystick.value.x
    const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown')) - joystick.value.y
    const push = Math.hypot(side, forward)
    const running = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(joystick.value.x, joystick.value.y) > .96
    const speed = (running ? 8.6 : 5.4) * dt / Math.max(push, 1)
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    const x = player.x
    const z = player.z
    move((cos * side - sin * forward) * speed, (-sin * side - cos * forward) * speed)
    const walked = Math.hypot(player.x - x, player.z - z)
    stride += walked
    gait += ((walked > .0005 ? 1 : 0) - gait) * Math.min(1, dt * 8)
}

function tourMove(dt) {
    const waypoint = travel[0]
    if (!waypoint) {
        touring.value = false
        const stop = tourStop.value
        if (stop.plaque.x < player.x - .1 || stop.plaque.x > player.x + .1 || Math.abs(stop.plaque.z - player.z) > .1) {
            player.yaw = lookAt(stop.plaque.x, stop.plaque.z)
        }
        openPlaque({ stop, entry: null, title: stop.subsystem })
        return
    }
    const dx = waypoint.x - player.x
    const dz = waypoint.z - player.z
    const distance = Math.hypot(dx, dz)
    if (distance < .08) {
        travel.shift()
        return
    }
    const stride = Math.min(distance, dt * 8.2)
    player.yaw += compareAngle(lookAt(waypoint.x, waypoint.z), player.yaw) * Math.min(1, dt * 4.7)
    player.pitch += (.015 - player.pitch) * dt * 4
    move(dx * stride / distance, dz * stride / distance)
}

function simulate(dt) {
    if (!panel.value && started.value && !debugPose) {
        if (touring.value) tourMove(dt)
        else manualMove(dt)
    }
    if (!debugPose) {
        const eye = floorHeight(player.x, player.z) + 1.65
        player.y += (eye - player.y) * Math.min(1, dt * 13)
    }
    player.bob = debugPose || touring.value ? 0 : (Math.abs(Math.sin(stride * 1.15)) - .5) * .06 * gait
}

function nextGoal() {
    let best = null
    for (const stop of stops) {
        if (seals.value[stop.id]) continue
        const distance = Math.hypot(stop.plaque.x - player.x, stop.plaque.z - player.z)
        if (!best || distance < best.distance) best = { stop, distance }
    }
    if (!best) return null
    const turn = compareAngle(lookAt(best.stop.plaque.x, best.stop.plaque.z), player.yaw)
    return { title: best.stop.title, here: place.value === best.stop.id, distance: Math.round(best.distance), turn }
}

function tick(now) {
    animation = requestAnimationFrame(tick)
    const dt = Math.min(.044, (now - (lastFrame ?? now)) / 1000)
    lastFrame = now
    simulate(dt)
    if (now - lastHud > 98) {
        lastHud = now
        mapPosition.value = { x: player.x, z: player.z }
        place.value = roomAt(player.x, player.z)
        if (started.value && place.value) visit(place.value)
        target.value = started.value ? localTarget() : null
        goal.value = started.value ? nextGoal() : null
    }
    world.update(player, dt)
}

onMounted(() => {
    touch.value = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
    try {
        restoreProgress()
        world = createCastle(canvas.value, touch.value)
        for (const [id, kind] of Object.entries(seals.value)) world.seal(id, kind, true)
        observer = new ResizeObserver(() => world.resize(shell.value.clientWidth, shell.value.clientHeight))
        observer.observe(shell.value)
        world.resize(shell.value.clientWidth, shell.value.clientHeight)
        world.update(player, 0)
        ready.value = true
    } catch (cause) {
        console.error(cause)
        error.value = 'The castle needs a browser with WebGL enabled.'
        return
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', stopInput)
    document.addEventListener('mousemove', mouseLook)
    document.addEventListener('pointerlockchange', pointerLockChange)
    animation = requestAnimationFrame(tick)
    if (import.meta.env.DEV) {
        window.__linuxCastle = {
            state: () => ({ ...player, place: place.value, tour: tourStop.value?.id, touring: touring.value, visited: [...visited], seals: { ...seals.value }, goal: goal.value, panel: panel.value, locked: locked.value }),
            info: world.info,
            visibility: world.visibility,
            finishTourLeg() {
                for (let i = 0; i < 2200 && touring.value && !panel.value; i++) {
                    simulate(.025)
                    world.update(player, .025, false)
                }
            },
            pose(position) {
                debugPose = position.y !== undefined
                Object.assign(player, { y: floorHeight(position.x, position.z) + 1.65, pitch: 0, ...position })
                mapPosition.value = { x: player.x, z: player.z }
            },
        }
    }
})

onBeforeUnmount(() => {
    if (import.meta.env.DEV) delete window.__linuxCastle
    clearTimeout(flashTimer)
    cancelAnimationFrame(animation)
    observer?.disconnect()
    window.removeEventListener('keydown', keydown)
    window.removeEventListener('keyup', keyup)
    window.removeEventListener('blur', stopInput)
    document.removeEventListener('mousemove', mouseLook)
    document.removeEventListener('pointerlockchange', pointerLockChange)
    stopInput()
    audio?.close()
    world?.dispose()
})
</script>

<template>
    <main ref="shell" class="castle" :class="{ 'castle-touch': touch }">
        <canvas ref="canvas" class="castle-view" tabindex="0" aria-label="First-person view of Linux Castle"
            @pointerdown="canvasDown" @pointermove="canvasMove" @pointerup="canvasUp" @pointercancel="canvasUp" />
        <div class="castle-vignette" aria-hidden="true"></div>

        <header class="castle-top">
            <div class="castle-brand">
                <RouterLink to="/" class="castle-back" aria-label="Back to the game board">‹ <span>Arcade</span></RouterLink>
                <span class="castle-crest" aria-hidden="true">♜</span>
                <div>
                    <h1>Linux Castle</h1>
                    <p>A walking atlas of the kernel</p>
                </div>
            </div>
            <nav class="castle-tools" aria-label="Castle tools">
                <button type="button" @click="openPanel('map')" :aria-pressed="panel === 'map'">Map <kbd v-if="!touch">M</kbd></button>
                <button type="button" @click="openPanel('visits')" :aria-pressed="panel === 'visits'">{{ visitCount }}/{{ stops.length }} <span>Visited</span></button>
                <button type="button" @click="openPanel('about')" :aria-pressed="panel === 'about'">About</button>
            </nav>
        </header>

        <div v-if="!started && !panel" class="castle-intro">
            <div class="castle-intro-rule">❖</div>
            <h2>Beyond the<br>Wicket Gate</h2>
            <p>Cross from user space into the Linux kernel. The halls, towers and their inhabitants show how Linux works.</p>
            <div class="castle-actions">
                <button type="button" class="castle-primary" :disabled="!ready" @click="begin">Explore the castle <span>→</span></button>
                <button type="button" :disabled="!ready" @click="tourTo(0)">Take the guided tour</button>
            </div>
            <p v-if="error" role="alert">{{ error }}</p>
            <div v-else class="castle-instruction">
                {{ touch ? 'Left stick to walk  ·  Drag to look  ·  Tap to read' : 'WASD to walk  ·  Shift to run  ·  Mouse to look  ·  E to read' }}
            </div>
        </div>

        <template v-if="started && !panel">
            <div class="castle-location">
                <span aria-hidden="true">{{ currentPlace?.symbol ?? '✧' }}</span>
                <div><strong>{{ currentPlace?.title ?? 'Inner Ward' }}</strong><small>{{ currentPlace?.subsystem ?? 'Kernel space' }}</small></div>
            </div>
            <div class="castle-quest" aria-live="polite">
                <span class="castle-quest-seal" aria-hidden="true">✦</span>
                <div>
                    <strong>{{ sealCount }}/{{ stops.length }} seals</strong>
                    <small v-if="allSealed">Keeper of the Kernel</small>
                    <small v-else-if="goal?.here">Read this hall’s plaque for its trial</small>
                    <small v-else-if="goal">Next: {{ goal.title }} · {{ goal.distance }} m
                        <i class="castle-quest-arrow" aria-hidden="true" :style="{ transform: `rotate(${-goal.turn}rad)` }">↑</i></small>
                </div>
            </div>
            <div class="castle-reticle" aria-hidden="true"></div>
            <div v-if="touring" class="castle-tour-progress">
                <span>Walking to {{ tourStop.title }}</span><button type="button" @click="haltTour">Pause tour</button>
            </div>
            <div v-else-if="tourIndex >= 0" class="castle-tour-progress">
                <button type="button" @click="tourTo(tourIndex)">Resume tour</button>
            </div>
            <button v-else type="button" class="castle-tour-progress castle-tour-launch" @click="tourTo(0)">Guided tour</button>
            <button v-if="target && !touring" type="button" class="castle-read" @click="read">
                <kbd v-if="!touch">E</kbd><span>Read {{ target.title }}</span>
            </button>
            <div v-if="touch && !touring" class="castle-joystick" role="group" aria-label="Movement joystick"
                @pointerdown="startStick" @pointermove="moveStick" @pointerup="endStick" @pointercancel="endStick" @lostpointercapture="endStick">
                <i :style="{ transform: `translate(${joystick.x * 32}px, ${joystick.y * 32}px)` }"></i>
            </div>
            <div v-if="!touch && !locked && !touring && !target" class="castle-control-note">Click the view for mouse look</div>
        </template>

        <div v-if="notice" class="castle-notice" role="status">{{ notice }}</div>

        <div v-if="panel" class="castle-shade" @click.self="dismiss">
            <section class="castle-panel" :class="`castle-panel-${panel}`" role="dialog" aria-modal="true" :aria-label="panel === 'plaque' ? plaque.title : panel">
                <button type="button" class="castle-close" aria-label="Close panel" @click="dismiss">×</button>

                <template v-if="panel === 'plaque'">
                    <div class="castle-kicker">{{ plaque.stop.title }}</div>
                    <h2>{{ plaque.entry === null ? plaque.stop.subsystem : plaque.title }}</h2>
                    <code>{{ plaque.stop.source }}</code>
                    <p>{{ plaque.entry === null ? plaque.stop.text : plaque.stop.exhibits[plaque.entry][1] }}</p>
                    <ul v-if="plaque.entry === null" class="castle-exhibits" aria-label="Exhibits in this hall">
                        <li v-for="exhibit in plaque.stop.exhibits" :key="exhibit[0]">{{ exhibit[0] }}</li>
                    </ul>
                    <section v-if="trial" class="castle-trial" :class="{ 'trial-sealed': seals[plaque.stop.id] }" aria-label="Seal trial">
                        <div class="castle-trial-head">
                            <span class="castle-seal" :class="`seal-${seals[plaque.stop.id] ?? 'empty'}`" aria-hidden="true">{{ plaque.stop.symbol }}</span>
                            <div>
                                <strong>{{ seals[plaque.stop.id] ? `${seals[plaque.stop.id] === 'gold' ? 'Gold' : 'Silver'} seal earned` : 'Seal trial' }}</strong>
                                <small>{{ seals[plaque.stop.id] ? trial.why : trial.question }}</small>
                            </div>
                        </div>
                        <div v-if="!seals[plaque.stop.id]" class="castle-trial-options">
                            <button v-for="(option, index) in trial.options" :key="option" type="button"
                                :class="{ 'trial-miss': trialMisses.includes(index) }" :disabled="trialMisses.includes(index)"
                                @click="answerTrial(index)">{{ option }}</button>
                        </div>
                        <p v-if="trialNote" class="castle-trial-note" role="status">{{ trialNote }}</p>
                    </section>
                    <div class="castle-actions">
                        <button v-if="demoLabel" type="button" class="castle-primary" @click="runDemo">{{ demoLabel }}</button>
                        <button v-if="tourStop?.id === plaque.stop.id && tourIndex < tour.length - 1" type="button" class="castle-primary" @click="tourTo(tourIndex + 1)">
                            Walk to {{ byId[tour[tourIndex + 1]].title }} <span>→</span>
                        </button>
                        <button type="button" @click="dismiss">{{ tourIndex === tour.length - 1 && allVisited ? 'Finish tour' : 'Keep exploring' }}</button>
                    </div>
                </template>

                <template v-if="panel === 'map'">
                    <div class="castle-kicker">Ground plan</div>
                    <h2>Castle map</h2>
                    <div class="castle-map">
                        <div class="castle-map-wall"></div>
                        <div class="castle-map-spine"></div>
                        <div class="castle-map-north" aria-label="North">↑ N</div>
                        <div v-for="hall in halls" :key="hall.id" class="castle-map-room"
                            :class="{ 'map-east': hall.side > 0, 'map-west': hall.side < 0, 'map-visited': visitCount && visited.has(hall.id), 'map-sealed': seals[hall.id] }"
                            :style="{ '--row': hall.row, '--hall-color': hall.color }">
                            <strong>{{ seals[hall.id] ? '✦ ' : '' }}{{ hall.title }}</strong><small>{{ hall.subsystem }}</small>
                        </div>
                        <div class="castle-map-gate"><strong>Wicket Gate</strong><small>System call interface</small></div>
                        <div class="castle-map-town"><strong>Market Town</strong><small>User space</small></div>
                        <span class="castle-map-marker" :style="marker" title="You are here" aria-label="You are here"></span>
                    </div>
                    <div class="castle-map-key"><span><i></i> You are here</span><span>Center avenue · Inner Ward</span></div>
                </template>

                <template v-if="panel === 'visits'">
                    <div class="castle-kicker">Visitor ledger</div>
                    <h2>{{ allSealed ? 'Keeper of the Kernel' : allVisited ? 'Castle Surveyor' : 'Halls visited' }}</h2>
                    <p v-if="allSealed" class="castle-badge">✦ Every seal earned · {{ goldCount }} gold on the first try</p>
                    <p v-if="allVisited" class="castle-badge">✥ Completion badge · All {{ stops.length }} stops visited</p>
                    <p v-else>{{ visitCount }} of {{ stops.length }} stops visited</p>
                    <p v-if="!allSealed">{{ sealCount }} of {{ stops.length }} seals earned. Read a hall’s main plaque and answer its trial to win the seal, gold on the first try.</p>
                    <ul class="castle-checklist">
                        <li v-for="id in tour" :key="id" :class="{ 'visit-done': visitCount && visited.has(id) }">
                            <span :aria-label="visited.has(id) ? 'Visited' : 'Unvisited'">{{ visitCount && visited.has(id) ? '✓' : '○' }}</span>
                            <div><strong>{{ byId[id].title }}</strong><small>{{ byId[id].subsystem }}</small></div>
                            <i v-if="seals[id]" class="castle-seal castle-seal-small" :class="`seal-${seals[id]}`" :aria-label="`${seals[id]} seal`">{{ byId[id].symbol }}</i>
                        </li>
                    </ul>
                </template>

                <template v-if="panel === 'about'">
                    <div class="castle-kicker">Field notes</div>
                    <h2>About Linux Castle</h2>
                    <p>The castle represents Linux 6.x. Its paths trace examples of how subsystems cooperate, including a block-backed file read and an outbound packet. Kernel components also interact across these paths.</p>
                    <p>On desktop use WASD or arrows, hold Shift to run, click for mouse look, E to read, and M for the map. On touch screens use the left stick (push it to the rim to run), drag to look, and tap to read a nearby plaque.</p>
                    <p>Each hall’s main plaque holds a seal trial. Answer it to win the hall’s seal, gold if you get it on the first try. Your visits and seals are saved in this browser.</p>
                    <h3>Fact sources</h3>
                    <ul class="castle-sources">
                        <li v-for="[label, url] in sources" :key="url"><a :href="url" target="_blank" rel="noopener noreferrer">{{ label }} ↗</a></li>
                    </ul>
                    <div class="castle-actions"><button type="button" @click="resetProgress">Reset saved progress</button></div>
                </template>
            </section>
        </div>

        <footer class="castle-footer">Linux is a registered trademark of Linus Torvalds. Educational project, not affiliated with the Linux Foundation.</footer>
    </main>
</template>
