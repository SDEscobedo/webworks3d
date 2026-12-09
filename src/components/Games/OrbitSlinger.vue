<template>
    <div class="relative bg-black overflow-hidden select-none" style="width: 100%; height: 100vh; height: 100dvh;" @pointerdown.capture="unlockAudio" @pointerup.capture="unlockAudio" @touchend.capture="unlockAudio">
        <div ref="stage" class="absolute inset-0"></div>

        <a href="https://github.com/SDEscobedo/WebWorks3D" class="absolute top-3 right-3 z-20 transition opacity-70 hover:opacity-50">
            <svg class="w-8 fill-blue-400" role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>GitHub</title><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>
        </a>

        <button class="absolute top-14 right-3 sm:top-3 sm:right-14 z-20 w-8 h-8 transition opacity-70 hover:opacity-50" :title="muted ? 'Sound off (M)' : 'Sound on (M)'" :aria-label="muted ? 'Unmute' : 'Mute'" :aria-pressed="muted" @click.stop="toggleMute">
            <svg class="w-8 fill-blue-400" viewBox="0 0 24 24">
                <path d="M3 9v6h4l5 5V4L7 9H3z"></path>
                <path v-if="!muted" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"></path>
                <path v-else d="M14.6 9.4L16 8l2.5 2.5L21 8l1.4 1.4-2.5 2.5 2.5 2.5L21 15.8l-2.5-2.5-2.5 2.5-1.4-1.4 2.5-2.5z"></path>
            </svg>
        </button>

        <router-link to="/" class="absolute top-2 left-2 z-20 transition opacity-70 hover:opacity-50">
            <svg class="w-9 fill-blue-400" viewBox="0 0 24 24"><title>Home</title><path d="M10 20v-6h4v6h5v-8h3L12 3L2 12h3v8h5z"></path></svg>
        </router-link>

        <!-- HUD -->
        <div v-if="inLevel" class="absolute top-3 left-1/2 -translate-x-1/2 z-10 w-max max-w-[calc(100%-7rem)] flex flex-col items-center gap-1 pointer-events-none">
            <div class="flex flex-wrap justify-center gap-x-3 sm:gap-x-4 px-3 sm:px-4 py-1 rounded bg-blue-900/40 text-blue-100 text-xs sm:text-base font-mono">
                <span>L{{ hud.level }} <strong class="text-white">{{ hud.name }}</strong></span>
                <span>Tries <strong class="text-white">{{ hud.attempts }}</strong></span>
                <span>Angle <strong class="text-yellow-200">{{ hud.angle }}&deg;</strong></span>
                <span>Power <strong class="text-yellow-200">{{ hud.power }}%</strong><span v-if="hud.maxPower < 100" class="text-blue-300"> /{{ hud.maxPower }}</span></span>
            </div>
            <div v-if="hud.fuelMax > 0" class="flex items-center gap-2 px-3 py-0.5 rounded bg-blue-900/40 text-blue-100 text-xs font-mono">
                <span>Fuel</span>
                <span class="block w-24 sm:w-32 h-2 rounded bg-slate-700 overflow-hidden"><span class="block h-full transition-[width] duration-100" :class="hud.burning ? 'bg-orange-300' : 'bg-orange-500'" :style="{ width: hud.fuel + '%' }"></span></span>
            </div>
            <p v-if="hud.mode === 'aim' && hud.attempts === 0" class="mt-1 px-3 py-1 rounded bg-black/40 text-blue-200 text-xs sm:text-sm text-center max-w-md">{{ hud.hint }}</p>
        </div>

        <div v-if="hud.mode === 'result'" class="absolute top-1/4 left-1/2 -translate-x-1/2 z-10 px-4 text-center text-xl sm:text-3xl font-bold tracking-wide text-orange-200 pointer-events-none">
            {{ hud.message }}
        </div>

        <!-- bottom controls -->
        <div v-if="inLevel" class="absolute bottom-3 left-3 z-10 flex flex-wrap gap-2 max-w-[60%]">
            <button class="ctl" title="Level select (L)" @click.stop="openSelect">Levels</button>
            <button class="ctl" title="Abort and re-aim (R)" :disabled="!(hud.mode === 'flight' || hud.mode === 'result')" @click.stop="restart">Restart</button>
            <button class="ctl" title="Camera: follow the probe or show the whole system (V)" @click.stop="toggleView">{{ hud.view === 'follow' ? 'Follow' : 'System' }}</button>
            <button v-if="hud.mode === 'flight'" class="ctl" :class="hud.fast ? 'bg-blue-500/60' : ''" title="Fast forward (F)" :aria-pressed="hud.fast" @click.stop="toggleFast">&#9193;</button>
            <button v-if="isTouch" class="ctl" @click.stop="togglePause">Pause</button>
        </div>

        <div v-if="inLevel" class="absolute bottom-3 right-3 z-10 flex flex-col items-end gap-2">
            <div v-if="isTouch && hud.mode === 'aim'" class="grid grid-cols-2 gap-1.5">
                <button class="fine" aria-label="Rotate aim counterclockwise" @click.stop="nudge(0.5, 0)">&#8634;</button>
                <button class="fine" aria-label="Rotate aim clockwise" @click.stop="nudge(-0.5, 0)">&#8635;</button>
                <button class="fine" aria-label="Less power" @click.stop="nudge(0, -0.5)">&minus;</button>
                <button class="fine" aria-label="More power" @click.stop="nudge(0, 0.5)">+</button>
            </div>
            <button v-if="hud.mode === 'aim'" class="big bg-yellow-400/80 border-yellow-200 text-black" @click.stop="launch">Launch</button>
            <button v-else-if="hud.mode === 'flight' && hud.fuelMax > 0" class="big border-orange-200 text-white" :class="hud.burning ? 'bg-orange-500' : 'bg-orange-600/60'"
                @pointerdown.stop.prevent="burn(true)" @pointerup.stop.prevent="burn(false)" @pointercancel.stop.prevent="burn(false)" @pointerleave="burn(false)" @contextmenu.prevent>Burn</button>
        </div>
        <p v-if="!isTouch && hud.mode === 'aim'" class="absolute bottom-16 right-3 z-10 text-[0.7rem] text-blue-300/80 font-mono pointer-events-none text-right">
            drag back to aim &middot; &larr;&rarr; angle &middot; &uarr;&darr; power (Shift: fine) &middot; Space launch
        </p>
        <p v-if="!isTouch && hud.mode === 'flight' && hud.fuelMax > 0" class="absolute bottom-16 right-3 z-10 text-[0.7rem] text-orange-200/80 font-mono pointer-events-none">hold Space to burn</p>

        <!-- level select -->
        <div v-if="hud.mode === 'select'" class="absolute inset-0 z-10 flex items-center justify-center p-4 overflow-y-auto">
            <div class="max-w-xl w-full rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 p-5 sm:p-6 text-center shadow-2xl shadow-blue-500/20">
                <h1 class="text-3xl font-bold text-white mb-1">Orbit Slinger</h1>
                <p class="text-sm text-blue-200 mb-4">Launch a probe and sling it round moons and planets to reach the beacon.</p>
                <ol class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                    <li v-for="(l, i) in hud.levels" :key="i">
                        <button class="w-full h-full rounded border px-2 py-2 text-sm transition"
                            :class="l.unlocked ? 'border-blue-300/50 bg-blue-500/20 hover:bg-blue-400/40 text-white' : 'border-slate-600 bg-slate-800/60 text-slate-500 cursor-not-allowed'"
                            :disabled="!l.unlocked" :aria-label="`Level ${i + 1}: ${l.name}${l.unlocked ? '' : ' (locked)'}`" @click.stop="selectLevel(i)">
                            <span class="block font-mono text-xs text-blue-300">{{ i + 1 }}</span>
                            <span class="block font-semibold leading-tight">{{ l.name }}</span>
                            <span class="block text-yellow-300 tracking-widest" aria-hidden="true">{{ l.unlocked ? starText(l.stars) : '&#128274;' }}</span>
                        </button>
                    </li>
                </ol>
                <ul v-if="!isTouch" class="text-xs text-left inline-block space-y-0.5 font-mono text-blue-200">
                    <li><span class="text-white">Drag back</span> aim like a slingshot</li>
                    <li><span class="text-white">&larr; &rarr; / &uarr; &darr;</span> angle / power (Shift: fine)</li>
                    <li><span class="text-white">Space</span> launch &middot; hold to burn where there is fuel</li>
                    <li><span class="text-white">R</span> restart &middot; <span class="text-white">V</span> camera &middot; <span class="text-white">F</span> fast &middot; <span class="text-white">P</span> pause &middot; <span class="text-white">M</span> sound</li>
                </ul>
                <p v-else class="text-xs text-blue-200">Drag back to aim, fine-tune with the small buttons, then tap Launch.</p>
            </div>
        </div>

        <!-- paused -->
        <div v-if="hud.mode === 'paused'" class="absolute inset-0 z-10 flex items-center justify-center bg-black/40" @click="togglePause">
            <div class="rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 px-8 py-5 text-center">
                <p class="text-2xl font-bold text-white">Paused</p>
                <p class="text-sm text-blue-200 mt-1">{{ isTouch ? 'Tap to resume' : 'Press P to resume' }}</p>
            </div>
        </div>

        <!-- win -->
        <div v-if="hud.mode === 'won'" class="absolute inset-0 z-10 flex items-center justify-center p-4">
            <div class="max-w-sm w-full rounded bg-slate-900/80 border border-emerald-300/50 text-blue-100 p-6 text-center shadow-2xl shadow-emerald-400/20">
                <p class="text-xs font-mono text-emerald-300 mb-1">Level {{ hud.level }} &middot; {{ hud.name }}</p>
                <p class="text-3xl font-bold text-white mb-2">{{ hud.hasNext ? 'Beacon reached!' : 'Grand tour complete!' }}</p>
                <p class="text-4xl tracking-widest text-yellow-300 mb-2" :aria-label="`${hud.winStars} of 3 stars`">{{ starText(hud.winStars) }}</p>
                <p v-if="hud.winNew" class="text-xs text-yellow-200 mb-2">New best</p>
                <p class="font-mono">Tries <strong class="text-white">{{ hud.attempts }}</strong><template v-if="hud.fuelMax > 0"> &middot; Fuel used <strong class="text-orange-300">{{ hud.fuelUsed }} / {{ hud.fuelMax }} s</strong></template></p>
                <div class="mt-5 flex flex-wrap justify-center gap-2">
                    <button v-if="hud.hasNext" class="px-5 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-white font-semibold transition" @click.stop="next">Next level</button>
                    <button class="px-4 py-2 rounded bg-blue-500/70 hover:bg-blue-400 text-white transition" @click.stop="retry">Retry</button>
                    <button class="px-4 py-2 rounded bg-blue-500/70 hover:bg-blue-400 text-white transition" @click.stop="openSelect">Levels</button>
                </div>
                <p v-if="!isTouch" class="mt-3 text-xs text-blue-300">{{ hud.hasNext ? 'Enter: next level' : '' }} &middot; R: retry &middot; L: levels</p>
            </div>
        </div>
    </div>
</template>

<script>
import { createGame } from './orbitSlinger/game.js';

export default {
    name: "OrbitSlinger",
    data() {
        return {
            isTouch: false,
            muted: false,
            hud: { mode: 'select', levels: [], level: 1, name: '', hint: '', attempts: 0, angle: '0.0', power: '0.0', maxPower: 100, fuelMax: 0, fuel: 100 },
        };
    },
    computed: {
        inLevel() {
            const m = this.hud.mode;
            return m === 'aim' || m === 'flight' || m === 'result' || m === 'paused';
        },
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        // kept off the reactive data on purpose
        this.game = createGame(this.$refs.stage, (hud) => { this.hud = hud; });
        this.muted = this.game.muted;
        this.held = { left: false, right: false, up: false, down: false };

        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('resize', this.onResize);
        document.addEventListener('visibilitychange', this.onVisibility);
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('resize', this.onResize);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.game) {
            this.game.dispose();
            this.game = null;
        }
    },
    methods: {
        starText(n) {
            return '★'.repeat(n) + '☆'.repeat(3 - n);
        },
        // Browsers only allow audio after an activating gesture: pointerdown
        // for a mouse, pointerup/touchend for touch and pen, keydown.
        unlockAudio(e) {
            if (e && e.type === 'pointerdown' && e.pointerType !== 'mouse') return;
            if (e && e.type === 'pointerup' && e.pointerType === 'mouse') return;
            if (this.game) this.game.unlockAudio();
        },
        toggleMute() {
            if (!this.game) return;
            this.game.setMuted(!this.game.muted);
            this.muted = this.game.muted;
        },
        launch() { if (this.game) this.game.launch(); },
        burn(on) { if (this.game) this.game.setBurn(on); },
        nudge(da, dp) { if (this.game) this.game.nudge(da, dp); },
        restart() { if (this.game) this.game.restart(); },
        retry() { if (this.game) this.game.retry(); },
        next() { if (this.game) this.game.next(); },
        selectLevel(i) { if (this.game) this.game.selectLevel(i); },
        openSelect() { if (this.game) this.game.openSelect(); },
        toggleView() { if (this.game) this.game.toggleView(); },
        toggleFast() { if (this.game) this.game.toggleFast(); },
        togglePause() { if (this.game) this.game.togglePause(); },
        onKeyDown(e) {
            const g = this.game;
            if (!g) return;
            g.unlockAudio();
            const fine = e.shiftKey ? 0.1 : 1;
            switch (e.code) {
                case 'ArrowLeft': case 'KeyA': e.preventDefault(); g.nudge(fine, 0); break;
                case 'ArrowRight': case 'KeyD': e.preventDefault(); g.nudge(-fine, 0); break;
                case 'ArrowUp': case 'KeyW': e.preventDefault(); g.nudge(0, fine); break;
                case 'ArrowDown': case 'KeyS': e.preventDefault(); g.nudge(0, -fine); break;
                case 'Space': case 'KeyB':
                    e.preventDefault();
                    if (g.mode === 'flight') g.setBurn(true);
                    else if (!e.repeat && e.code === 'Space') g.primary();
                    break;
                case 'Enter': case 'NumpadEnter':
                    e.preventDefault();
                    if (!e.repeat) g.primary();
                    break;
                case 'KeyR': if (!e.repeat) { if (g.mode === 'won') g.retry(); else g.restart(); } break;
                case 'KeyL': case 'Escape': if (!e.repeat) g.openSelect(); break;
                case 'KeyN': if (!e.repeat) g.next(); break;
                case 'KeyV': if (!e.repeat) g.toggleView(); break;
                case 'KeyF': if (!e.repeat) g.toggleFast(); break;
                case 'KeyP': if (!e.repeat) g.togglePause(); break;
                case 'KeyM': if (!e.repeat) this.toggleMute(); break;
                default: break;
            }
        },
        onKeyUp(e) {
            if (this.game && (e.code === 'Space' || e.code === 'KeyB')) this.game.setBurn(false);
        },
        onResize() {
            if (this.game) this.game.resize();
        },
        onVisibility() {
            if (document.hidden && this.game) this.game.pause();
        },
    },
}
</script>

<style scoped>
.ctl {
    padding: 0.35rem 0.75rem;
    border-radius: 0.25rem;
    background: rgba(30, 58, 138, 0.5);
    border: 1px solid rgba(147, 197, 253, 0.35);
    color: #dbeafe;
    font-size: 0.85rem;
    transition: background 0.15s;
}
.ctl:hover:not(:disabled) { background: rgba(59, 130, 246, 0.55); }
.ctl:disabled { opacity: 0.4; }
.fine {
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 9999px;
    background: rgba(59, 130, 246, 0.3);
    border: 1px solid rgba(147, 197, 253, 0.5);
    color: #dbeafe;
    font-size: 1.25rem;
    line-height: 1;
}
.fine:active { background: rgba(96, 165, 250, 0.6); }
.big {
    min-width: 7rem;
    padding: 0.9rem 1.4rem;
    border-radius: 9999px;
    border-width: 2px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    touch-action: none;
}
</style>
