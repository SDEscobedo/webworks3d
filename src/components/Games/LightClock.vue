<template>
    <div class="relative bg-black overflow-hidden select-none" style="width: 100%; height: 100vh; height: 100dvh;" @pointerdown.capture="unlockAudio" @pointerup.capture="unlockAudio" @touchend.capture="unlockAudio">
        <div ref="stage" class="absolute inset-0"></div>

        <!-- layout: the game draws the sky centred on `view` and the three panels into their boxes -->
        <div class="absolute inset-0 z-10 flex flex-col pointer-events-none">
            <div ref="view" class="relative flex-1 min-h-0">
                <div class="absolute top-3 left-14 sm:left-16 flex flex-wrap gap-x-3 gap-y-0.5 px-2.5 py-1 rounded bg-blue-950/80 text-blue-100 text-[0.7rem] sm:text-sm font-mono w-max max-w-[calc(100%-9.5rem)]">
                    <span>&beta; <strong class="text-white">{{ hud.beta }}</strong></span>
                    <span>&gamma; <strong class="text-white">{{ hud.gamma }}</strong></span>
                    <span>1/&gamma; <strong class="text-white">{{ hud.inv }}</strong></span>
                    <span>&tau;/t <strong class="text-white">{{ hud.ratio }}</strong></span>
                </div>

                <!-- heading marker at the centre of the view -->
                <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                    <span class="block w-5 h-5 rounded-full border border-cyan-200/50"></span>
                </div>
                <div class="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-4 text-[0.6rem] sm:text-xs font-mono tracking-widest" :class="hud.back ? 'text-red-300/80' : 'text-sky-300/80'">
                    {{ hud.back ? 'LOOKING BACK' : 'HEADING' }}
                </div>

                <div class="absolute inset-x-2 bottom-1 flex flex-col items-center gap-0.5 text-center text-[0.68rem] sm:text-sm leading-snug">
                    <template v-if="!hud.back">
                        <p class="max-w-3xl px-2 py-0.5 rounded bg-black/80 text-blue-100">
                            <strong class="text-cyan-200">Aberration:</strong> starlight arrives tilted toward your heading, so the sky crowds ahead.
                            <span v-if="hud.grid">The <span class="text-emerald-300">ring</span> that sat 90&deg; to the side is now {{ hud.side }}&deg; from the heading.</span>
                        </p>
                        <p class="max-w-3xl px-2 py-0.5 rounded bg-black/80 text-blue-100">
                            <strong class="text-cyan-200">Doppler:</strong> light ahead is shifted by D = {{ hud.dAhead }} (bluer<template v-if="hud.beaming">, brighter</template>),
                            behind by D = {{ hud.dBehind }} (redder<template v-if="hud.beaming">, dimmer</template>).
                        </p>
                    </template>
                    <template v-else>
                        <p class="max-w-3xl px-2 py-0.5 rounded bg-black/80 text-blue-100">
                            <strong class="text-red-300">Behind:</strong> aberration pulls stars forward, so the sky back here thins out.
                        </p>
                        <p class="max-w-3xl px-2 py-0.5 rounded bg-black/80 text-blue-100">
                            <strong class="text-red-300">Doppler:</strong> light from straight behind is stretched by D = {{ hud.dBehind }}: redder, partly into the infrared<template v-if="hud.beaming">, and dimmed by D&#x2074;; turn Beaming off to see the colour shift alone</template>.
                        </p>
                    </template>
                </div>
            </div>

            <!-- controls -->
            <div class="pointer-events-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-2 pt-1.5 pb-1">
                <label class="flex items-center gap-2 grow sm:grow-0 text-blue-100 text-sm font-mono">
                    <span class="whitespace-nowrap">Speed</span>
                    <input type="range" min="0" max="0.99" step="0.001" :value="hud.target" aria-label="Ship speed as a fraction of the speed of light"
                        class="speed grow sm:w-72" @input="setTarget($event.target.value)" />
                    <span class="w-16 text-right text-white">{{ (+hud.target).toFixed(3) }}c</span>
                </label>
                <div class="flex flex-wrap justify-center gap-1.5">
                    <button class="ctl" :class="hud.cruise ? 'on' : ''" :aria-pressed="hud.cruise" title="Sweep the speed 0 to 0.99c and back (Space)" @click.stop="call('toggleCruise')">Cruise</button>
                    <button class="ctl" :class="hud.back ? 'on' : ''" :aria-pressed="hud.back" title="Look back (B)" @click.stop="call('toggleBack')">Look back</button>
                    <button class="ctl" :class="hud.beaming ? 'on' : ''" :aria-pressed="hud.beaming" title="Brightness beaming, flux x D^4 (E)" @click.stop="call('toggleBeaming')">Beaming</button>
                    <button class="ctl" :class="hud.grid ? 'on' : ''" :aria-pressed="hud.grid" title="Sky grid (G)" @click.stop="call('toggleGrid')">Grid</button>
                    <button class="ctl" title="Reset the clocks (R)" @click.stop="call('resetClocks')">Reset</button>
                    <button v-if="isTouch" class="ctl" @click.stop="call('togglePause')">Pause</button>
                </div>
            </div>

            <!-- panels -->
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-1 px-2 pb-2">
                <section>
                    <div ref="ship" class="panel h-28 sm:h-40">
                        <span class="ptitle">Ship frame</span>
                        <span class="pcount"><i class="lamp bg-yellow-300" :style="{ opacity: 0.3 + 0.7 * hud.flashShip }"></i>&tau; {{ hud.tau }}</span>
                    </div>
                    <p class="cap">The photon goes straight up and down. Each round trip is one tick of the ship's proper time &tau;.</p>
                </section>
                <section>
                    <div ref="rest" class="panel h-28 sm:h-40">
                        <span class="ptitle">Station frame</span>
                        <span class="pcount"><i class="lamp bg-teal-300" :style="{ opacity: 0.3 + 0.7 * hud.flashStation }"></i>t {{ hud.t }}</span>
                    </div>
                    <p class="cap">The same clock, moving: the photon runs a longer diagonal at the same speed c, so each tick takes &gamma; = {{ hud.gamma }} ticks of station time t.</p>
                </section>
                <section class="col-span-2 sm:col-span-1">
                    <div ref="length" class="panel h-20 sm:h-40">
                        <span class="ptitle">Length contraction</span>
                        <span class="pcount text-teal-200">{{ hud.measured }} m</span>
                    </div>
                    <p class="cap">The station is 100 m long at rest (like the ship's ruler); measured from the ship it is 100/&gamma; = {{ hud.measured }} m along the motion. A camera would see it rotated rather than squashed, because of light travel time.</p>
                </section>
            </div>
        </div>

        <a href="https://github.com/SDEscobedo/WebWorks3D" class="absolute top-3 right-3 z-20 transition opacity-70 hover:opacity-50">
            <svg class="w-8 fill-blue-400" role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>GitHub</title><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>
        </a>

        <button class="absolute top-3 right-14 z-20 w-8 h-8 transition opacity-70 hover:opacity-50" :title="muted ? 'Sound off (M)' : 'Sound on (M)'" :aria-label="muted ? 'Unmute' : 'Mute'" :aria-pressed="muted" @click.stop="toggleMute">
            <svg class="w-8 fill-blue-400" viewBox="0 0 24 24">
                <path d="M3 9v6h4l5 5V4L7 9H3z"></path>
                <path v-if="!muted" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"></path>
                <path v-else d="M14.6 9.4L16 8l2.5 2.5L21 8l1.4 1.4-2.5 2.5 2.5 2.5L21 15.8l-2.5-2.5-2.5 2.5-1.4-1.4 2.5-2.5z"></path>
            </svg>
        </button>

        <router-link to="/" class="absolute top-2 left-2 z-20 transition opacity-70 hover:opacity-50">
            <svg class="w-9 fill-blue-400" viewBox="0 0 24 24"><title>Home</title><path d="M10 20v-6h4v6h5v-8h3L12 3L2 12h3v8h5z"></path></svg>
        </router-link>

        <p v-if="!isTouch" class="absolute top-12 right-3 z-10 text-[0.7rem] text-blue-300/70 font-mono pointer-events-none text-right leading-relaxed">
            &larr;&rarr; speed (Shift: fine) &middot; 0&ndash;9 set<br />Space cruise &middot; B look back &middot; E beaming<br />G grid &middot; R reset &middot; P pause &middot; M sound
        </p>

        <!-- paused -->
        <div v-if="hud.paused" class="absolute inset-0 z-30 flex items-center justify-center bg-black/40" @click="call('togglePause')">
            <div class="rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 px-8 py-5 text-center">
                <p class="text-2xl font-bold text-white">Paused</p>
                <p class="text-sm text-blue-200 mt-1">{{ isTouch ? 'Tap to resume' : 'Press P to resume' }}</p>
            </div>
        </div>
    </div>
</template>

<script>
import { createGame } from './lightClock/game.js';

export default {
    name: "LightClock",
    data() {
        return {
            isTouch: false,
            muted: false,
            hud: {
                beta: '0.000', target: 0, gamma: '1.000', inv: '1.000', tau: '0.0', t: '0.0', ratio: '1.000',
                side: '90.0', dAhead: '1.00', dBehind: '1.00', measured: '100.0', flashShip: 0, flashStation: 0,
                cruise: false, back: false, beaming: true, grid: true, paused: false,
            },
        };
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        const r = this.$refs;
        // kept off the reactive data on purpose
        this.game = createGame(r.stage, { view: r.view, ship: r.ship, rest: r.rest, length: r.length }, (hud) => { this.hud = hud; });
        this.muted = this.game.muted;
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('resize', this.onResize);
        document.addEventListener('visibilitychange', this.onVisibility);
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('resize', this.onResize);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.game) {
            this.game.dispose();
            this.game = null;
        }
    },
    methods: {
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
        call(name) { if (this.game) this.game[name](); },
        setTarget(v) { if (this.game) this.game.setTarget(parseFloat(v)); },
        onKeyDown(e) {
            const g = this.game;
            if (!g || e.ctrlKey || e.metaKey || e.altKey) return;
            g.unlockAudio();
            const step = e.shiftKey ? 0.001 : 0.01;
            if (/^Digit[0-9]$/.test(e.code)) {
                const d = +e.code.slice(5);
                g.setTarget(d === 0 ? 0 : d === 9 ? 0.99 : d / 10);
                return;
            }
            switch (e.code) {
                case 'ArrowRight': case 'ArrowUp': case 'KeyD': case 'KeyW': e.preventDefault(); g.nudge(step); break;
                case 'ArrowLeft': case 'ArrowDown': case 'KeyA': case 'KeyS': e.preventDefault(); g.nudge(-step); break;
                case 'Space': e.preventDefault(); if (!e.repeat) g.toggleCruise(); break;
                case 'KeyB': case 'KeyV': if (!e.repeat) g.toggleBack(); break;
                case 'KeyE': if (!e.repeat) g.toggleBeaming(); break;
                case 'KeyG': if (!e.repeat) g.toggleGrid(); break;
                case 'KeyR': if (!e.repeat) g.resetClocks(); break;
                case 'KeyP': case 'Escape': if (!e.repeat) g.togglePause(); break;
                case 'KeyM': if (!e.repeat) this.toggleMute(); break;
                default: break;
            }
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
.panel {
    position: relative;
    border-radius: 0.25rem;
    box-shadow: inset 0 0 0 1px rgba(103, 232, 249, 0.28);
}
.ptitle {
    position: absolute;
    top: 0.2rem;
    left: 0.4rem;
    font-size: 0.68rem;
    font-family: ui-monospace, monospace;
    color: #a5f3fc;
    letter-spacing: 0.04em;
}
.pcount {
    position: absolute;
    top: 0.2rem;
    right: 0.4rem;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    font-family: ui-monospace, monospace;
    color: #fff;
}
.lamp {
    display: inline-block;
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 9999px;
}
.cap {
    margin-top: 0.2rem;
    font-size: 0.66rem;
    line-height: 1.25;
    color: #bfdbfe;
}
@media (min-width: 640px) {
    .ptitle { font-size: 0.78rem; }
    .pcount { font-size: 0.85rem; }
    .cap { font-size: 0.78rem; }
}
.ctl {
    padding: 0.35rem 0.7rem;
    border-radius: 0.25rem;
    background: rgba(30, 58, 138, 0.5);
    border: 1px solid rgba(147, 197, 253, 0.35);
    color: #dbeafe;
    font-size: 0.8rem;
    transition: background 0.15s;
}
.ctl:hover { background: rgba(59, 130, 246, 0.55); }
.ctl.on { background: rgba(8, 145, 178, 0.6); border-color: rgba(103, 232, 249, 0.7); color: #fff; }
.speed {
    accent-color: #67e8f9;
    height: 1.75rem;
    touch-action: pan-y;
    min-width: 8rem;
}
</style>
