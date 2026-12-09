<template>
    <div class="relative bg-black overflow-hidden select-none" style="width: 100%; height: 100vh;" @pointerdown.capture="unlockAudio" @pointerup.capture="unlockAudio" @touchend.capture="unlockAudio">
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
        <div v-if="hud.mode !== 'start'" class="absolute top-3 left-1/2 -translate-x-1/2 z-10 w-max max-w-[calc(100%-7rem)] flex flex-col items-center gap-2 pointer-events-none">
            <div class="flex flex-wrap justify-center gap-x-3 sm:gap-x-4 gap-y-0 px-3 sm:px-4 py-1 rounded bg-blue-900/40 text-blue-100 text-xs sm:text-base font-mono">
                <span>Score <strong class="text-white">{{ hud.score }}</strong></span>
                <span>Ore <strong class="text-emerald-300">{{ hud.ore }}</strong></span>
                <span>Lives <strong class="text-orange-300">{{ hud.lives }}</strong></span>
                <span>Wave <strong class="text-white">{{ hud.wave }}</strong></span>
                <span>Best <strong class="text-blue-300">{{ hud.best }}</strong></span>
            </div>
            <button v-if="isTouch && hud.mode === 'playing'" class="pointer-events-auto px-3 py-1 rounded bg-blue-900/50 text-blue-100 text-sm" @click.stop="togglePause">Pause</button>
        </div>

        <div v-if="hud.banner && hud.mode === 'playing'" class="absolute top-1/4 left-1/2 -translate-x-1/2 z-10 text-2xl sm:text-3xl font-bold tracking-widest text-blue-200 pointer-events-none">
            {{ hud.banner }}
        </div>

        <!-- start screen -->
        <div v-if="hud.mode === 'start'" class="absolute inset-0 z-10 flex items-center justify-center p-4" @click="start">
            <div class="max-w-md w-full rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 p-6 text-center shadow-2xl shadow-blue-500/20">
                <h1 class="text-3xl font-bold text-white mb-1">Asteroid Miner</h1>
                <p class="text-sm text-blue-200 mb-4">Break up the belt, scoop the glowing ore, keep your tug in one piece.</p>
                <ul v-if="!isTouch" class="text-sm text-left inline-block space-y-1 mb-4 font-mono">
                    <li><span class="text-white">&larr; &rarr; / A D</span> rotate</li>
                    <li><span class="text-white">&uarr; / W</span> thrust</li>
                    <li><span class="text-white">Space</span> mining laser</li>
                    <li><span class="text-white">P</span> pause</li>
                    <li><span class="text-white">M</span> sound on/off</li>
                </ul>
                <p v-else class="text-sm mb-4">Use the on-screen buttons to rotate, thrust and fire.</p>
                <p class="text-xs text-blue-300 mb-4">Best: {{ hud.best }}</p>
                <button class="px-5 py-2 rounded bg-blue-500 hover:bg-blue-400 text-white font-semibold transition" @click.stop="start">
                    {{ isTouch ? 'Tap to start' : 'Press Enter to start' }}
                </button>
            </div>
        </div>

        <!-- paused -->
        <div v-if="hud.mode === 'paused'" class="absolute inset-0 z-10 flex items-center justify-center bg-black/40" @click="togglePause">
            <div class="rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 px-8 py-5 text-center">
                <p class="text-2xl font-bold text-white">Paused</p>
                <p class="text-sm text-blue-200 mt-1">{{ isTouch ? 'Tap to resume' : 'Press P to resume' }}</p>
            </div>
        </div>

        <!-- game over -->
        <div v-if="hud.mode === 'over'" class="absolute inset-0 z-10 flex items-center justify-center p-4" @click="start">
            <div class="max-w-sm w-full rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 p-6 text-center shadow-2xl shadow-blue-500/20">
                <p class="text-3xl font-bold text-white mb-3">Game over</p>
                <p class="font-mono">Score <strong class="text-white">{{ hud.score }}</strong></p>
                <p class="font-mono">Ore mined <strong class="text-emerald-300">{{ hud.ore }}</strong></p>
                <p class="font-mono mb-4">Best <strong class="text-blue-300">{{ hud.best }}</strong></p>
                <button class="px-5 py-2 rounded bg-blue-500 hover:bg-blue-400 text-white font-semibold transition" @click.stop="start">
                    {{ isTouch ? 'Tap to restart' : 'Press Enter to restart' }}
                </button>
            </div>
        </div>

        <!-- touch controls -->
        <template v-if="isTouch && hud.mode === 'playing'">
            <div class="absolute bottom-6 left-4 z-10 flex gap-3">
                <button class="w-16 h-16 rounded-full bg-blue-500/30 border border-blue-300/50 text-blue-100 text-2xl active:bg-blue-400/60"
                    @touchstart.prevent="press('left', true)" @touchend.prevent="press('left', false)" @touchcancel.prevent="press('left', false)">&#8634;</button>
                <button class="w-16 h-16 rounded-full bg-blue-500/30 border border-blue-300/50 text-blue-100 text-2xl active:bg-blue-400/60"
                    @touchstart.prevent="press('right', true)" @touchend.prevent="press('right', false)" @touchcancel.prevent="press('right', false)">&#8635;</button>
            </div>
            <div class="absolute bottom-6 right-4 z-10 flex gap-3">
                <button class="w-16 h-16 rounded-full bg-orange-500/30 border border-orange-300/50 text-orange-100 text-sm font-semibold active:bg-orange-400/60"
                    @touchstart.prevent="press('thrust', true)" @touchend.prevent="press('thrust', false)" @touchcancel.prevent="press('thrust', false)">Thrust</button>
                <button class="w-16 h-16 rounded-full bg-pink-500/30 border border-pink-300/50 text-pink-100 text-sm font-semibold active:bg-pink-400/60"
                    @touchstart.prevent="press('fire', true)" @touchend.prevent="press('fire', false)" @touchcancel.prevent="press('fire', false)">Fire</button>
            </div>
        </template>
    </div>
</template>

<script>
import { createGame } from './asteroidMiner/game.js';

const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'thrust', KeyW: 'thrust',
    Space: 'fire',
};

export default {
    name: "AsteroidMiner",
    data() {
        return {
            isTouch: false,
            muted: false,
            hud: { mode: 'start', score: 0, ore: 0, lives: 3, wave: 0, best: 0, banner: '' },
        };
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        // kept off the reactive data on purpose
        this.game = createGame(this.$refs.stage, (hud) => { this.hud = hud; });
        this.muted = this.game.muted;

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
        start() {
            if (this.game) this.game.startOrRestart();
        },
        togglePause() {
            if (this.game) this.game.togglePause();
        },
        press(action, down) {
            if (this.game) this.game.input[action] = down;
        },
        releaseAll() {
            if (!this.game) return;
            const i = this.game.input;
            i.left = i.right = i.thrust = i.fire = false;
        },
        onKeyDown(e) {
            if (!this.game) return;
            this.game.unlockAudio();
            const action = KEYMAP[e.code];
            if (action) {
                e.preventDefault();
                this.game.input[action] = true;
            } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
                e.preventDefault();
                this.start();
            } else if (e.code === 'KeyP' && !e.repeat) {
                this.togglePause();
            } else if (e.code === 'KeyM' && !e.repeat) {
                this.toggleMute();
            }
        },
        onKeyUp(e) {
            const action = KEYMAP[e.code];
            if (action && this.game) this.game.input[action] = false;
        },
        onResize() {
            if (this.game) this.game.resize();
        },
        onVisibility() {
            if (document.hidden && this.game) {
                this.game.pause();
                this.releaseAll();
            }
        },
    },
}
</script>
