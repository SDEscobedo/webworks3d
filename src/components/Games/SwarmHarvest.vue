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
        <div v-if="inLevel" class="absolute top-3 left-1/2 -translate-x-1/2 z-10 w-max max-w-[calc(100%-6.5rem)] sm:max-w-[calc(100%-8rem)] flex flex-col items-center gap-1 pointer-events-none">
            <div class="flex flex-wrap justify-center items-center gap-x-3 sm:gap-x-4 gap-y-0.5 px-3 sm:px-4 py-1 rounded bg-blue-900/40 text-blue-100 text-xs sm:text-sm font-mono">
                <span>L{{ hud.level }} <strong class="text-white">{{ hud.name }}</strong></span>
                <span>Ore <strong class="text-amber-300">{{ hud.ore }}</strong></span>
                <span title="drones out / docked / in hangar">Drones <strong class="text-cyan-200">{{ hud.out }}</strong>&thinsp;/&thinsp;<strong class="text-white">{{ hud.docked }}</strong>&thinsp;/&thinsp;<span class="text-blue-300">{{ hud.hangar }}</span><span v-if="hud.lost" class="text-red-300"> &minus;{{ hud.lost }}</span></span>
            </div>
            <div class="flex items-center gap-2 px-3 py-0.5 rounded bg-blue-900/40 text-blue-100 text-xs font-mono">
                <span :class="hud.fuelLow ? 'text-red-300 blink' : ''">Fuel</span>
                <span class="block w-20 sm:w-32 h-2 rounded bg-slate-700 overflow-hidden"><span class="block h-full transition-[width] duration-100" :class="hud.fuelLow ? 'bg-red-400' : 'bg-orange-400'" :style="{ width: hud.fuel + '%' }"></span></span>
                <span>Stars</span>
                <span class="relative block w-20 sm:w-32 h-2 rounded bg-slate-700">
                    <span class="block h-full rounded bg-amber-300" :style="{ width: oreBar + '%' }"></span>
                    <span v-for="(t, k) in hud.starsAt" :key="k" class="absolute -top-0.5 w-0.5 h-3 bg-white/80" :style="{ left: (t / starScale * 100) + '%' }"></span>
                </span>
                <span class="text-yellow-300 tracking-widest" :aria-label="`${hud.starsNow} of 3 stars so far`">{{ starText(hud.starsNow) }}</span>
            </div>
            <p v-if="hud.mode === 'play' && !hud.started" class="mt-1 px-3 py-1 rounded bg-black/50 text-blue-200 text-xs sm:text-sm text-center max-w-md">{{ hud.hint }}</p>
            <p v-else-if="hud.recall" class="mt-1 px-3 py-0.5 rounded bg-black/50 text-amber-200 text-xs text-center">Recalled: drones head home{{ hud.canDepart ? ' — all docked' : '' }}</p>
        </div>

        <!-- rules panel -->
        <div v-if="inLevel && (rulesOpen || !compact)" class="rules absolute z-10 right-3 rounded bg-slate-900/75 border border-blue-400/30 text-blue-100 px-3 py-2.5 font-mono text-xs"
            :class="compact ? 'bottom-[5.6rem] left-3' : 'top-24 w-60'">
            <div class="flex items-center justify-between mb-1.5">
                <span class="text-white font-semibold tracking-wide">Swarm rules</span>
                <button class="text-blue-300 hover:text-white underline-offset-2 hover:underline" @click.stop="resetRules">reset</button>
            </div>
            <label v-for="r in ruleDefs" :key="r.key" class="block mb-1.5">
                <span class="flex justify-between"><span :title="r.tip">{{ r.label }}</span><span class="text-yellow-200">{{ ruleValue(r) }}</span></span>
                <input type="range" min="0" max="100" step="1" :value="Math.round(hud.rules[r.key] * 100)" :aria-label="r.label" @input="setRule(r.key, $event.target.value / 100)" />
            </label>
            <div v-if="hud.asteroids > 1" class="mt-1">
                <span class="block mb-1">Focus</span>
                <div class="flex gap-1">
                    <button v-for="f in focusDefs" :key="f.v" class="flex-1 rounded px-1 py-1 border transition" :class="hud.focus === f.v ? 'bg-emerald-500/50 border-emerald-300 text-white' : 'bg-blue-900/40 border-blue-300/30'" :aria-pressed="hud.focus === f.v" @click.stop="setFocus(f.v)">{{ f.label }}</button>
                </div>
            </div>
            <p v-if="!compact" class="mt-1.5 text-[0.65rem] leading-snug text-blue-300/80">Cyan: workers &middot; violet: scouts &middot; amber: cargo &middot; green dots: known ore</p>
        </div>

        <!-- bottom controls -->
        <div v-if="inLevel" class="absolute bottom-3 left-3 z-10 flex flex-wrap gap-2 max-w-[58%]">
            <button class="ctl" title="Level select (L)" @click.stop="openSelect">Levels</button>
            <button class="ctl" title="Pause (P)" @click.stop="togglePause">Pause</button>
            <button class="ctl" :class="hud.speed === 2 ? 'bg-blue-500/60' : ''" title="Speed x2 (F)" :aria-pressed="hud.speed === 2" @click.stop="toggleSpeed">&times;2</button>
            <button class="ctl" :class="hud.recall ? 'bg-amber-500/60' : ''" title="Recall the swarm (R)" :disabled="!hud.started" :aria-pressed="hud.recall" @click.stop="toggleRecall">Recall</button>
            <button v-if="hud.canDepart" class="ctl bg-emerald-600/60" title="Leave now and bank the ore (D)" @click.stop="depart">Depart</button>
            <button v-if="compact" class="ctl" :class="rulesOpen ? 'bg-blue-500/60' : ''" :aria-expanded="rulesOpen" @click.stop="rulesOpen = !rulesOpen">Rules</button>
        </div>
        <div v-if="hud.mode === 'play'" class="absolute bottom-3 right-3 z-10 flex flex-col items-end gap-1">
            <button class="big bg-cyan-400/80 border-cyan-100 text-black" :disabled="hud.hangar === 0" @click.stop="launch">
                Launch<span class="block text-[0.65rem] font-mono normal-case tracking-normal">{{ hud.hangar ? `${Math.min(hud.wave, hud.hangar)} drones · ${hud.hangar} left` : 'hangar empty' }}</span>
            </button>
        </div>
        <p v-if="!isTouch && hud.mode === 'play'" class="absolute bottom-[4.6rem] right-3 z-10 text-[0.7rem] text-blue-300/80 font-mono pointer-events-none text-right">
            drag to orbit &middot; wheel to zoom &middot; Space launch
        </p>

        <!-- level select -->
        <div v-if="hud.mode === 'select'" class="absolute inset-0 z-10 flex items-center justify-center p-4 overflow-y-auto">
            <div class="max-w-xl w-full rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 p-5 sm:p-6 text-center shadow-2xl shadow-cyan-500/20">
                <h1 class="text-3xl font-bold text-white mb-1">Swarm Harvest</h1>
                <p class="text-sm text-blue-200 mb-4">Release mining drones, set the swarm's rules and strip the asteroid before the carrier's fuel runs out.</p>
                <ol class="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
                    <li v-for="(l, i) in hud.levels" :key="i">
                        <button class="w-full h-full rounded border px-2 py-2 text-sm transition"
                            :class="l.unlocked ? 'border-blue-300/50 bg-blue-500/20 hover:bg-blue-400/40 text-white' : 'border-slate-600 bg-slate-800/60 text-slate-500 cursor-not-allowed'"
                            :disabled="!l.unlocked" :aria-label="`Level ${i + 1}: ${l.name}${l.unlocked ? '' : ' (locked)'}`" @click.stop="selectLevel(i)">
                            <span class="block font-mono text-xs text-blue-300">{{ i + 1 }}</span>
                            <span class="block font-semibold leading-tight">{{ l.name }}</span>
                            <span class="block text-yellow-300 tracking-widest" aria-hidden="true">{{ l.unlocked ? starText(l.stars) : '&#128274;' }}</span>
                            <span v-if="l.best" class="block font-mono text-[0.65rem] text-amber-200">best {{ l.best }}</span>
                        </button>
                    </li>
                </ol>
                <ul v-if="!isTouch" class="text-xs text-left inline-block space-y-0.5 font-mono text-blue-200">
                    <li><span class="text-white">Space</span> launch a wave &middot; <span class="text-white">R</span> recall &middot; <span class="text-white">D</span> depart when docked</li>
                    <li><span class="text-white">Sliders</span> spread, cohesion, alignment, return load, scouts</li>
                    <li><span class="text-white">Drag / wheel</span> orbit and zoom the camera</li>
                    <li><span class="text-white">F</span> speed &times;2 &middot; <span class="text-white">P</span> pause &middot; <span class="text-white">L</span> levels &middot; <span class="text-white">M</span> sound</li>
                </ul>
                <p v-else class="text-xs text-blue-200">Tap Launch to release drones, tune them under Rules, drag to orbit and pinch to zoom.</p>
            </div>
        </div>

        <!-- paused -->
        <div v-if="hud.mode === 'paused'" class="absolute inset-0 z-10 flex items-center justify-center bg-black/40" @click="togglePause">
            <div class="rounded bg-slate-900/80 border border-blue-400/40 text-blue-100 px-8 py-5 text-center">
                <p class="text-2xl font-bold text-white">Paused</p>
                <p class="text-sm text-blue-200 mt-1">{{ isTouch ? 'Tap to resume' : 'Press P to resume' }}</p>
            </div>
        </div>

        <!-- result -->
        <div v-if="hud.mode === 'over' && hud.result" class="absolute inset-0 z-10 flex items-center justify-center p-4">
            <div class="max-w-sm w-full rounded bg-slate-900/90 border text-blue-100 p-6 text-center shadow-2xl" :class="hud.result.stars ? 'border-emerald-300/50 shadow-emerald-400/20' : 'border-orange-300/50 shadow-orange-400/20'">
                <p class="text-xs font-mono text-emerald-300 mb-1">Level {{ hud.level }} &middot; {{ hud.name }}</p>
                <p class="text-3xl font-bold text-white mb-1">{{ resultTitle }}</p>
                <p class="text-xs text-blue-300 mb-2">{{ reasonText }}</p>
                <p class="text-4xl tracking-widest text-yellow-300 mb-2" :aria-label="`${hud.result.stars} of 3 stars`">{{ starText(hud.result.stars) }}</p>
                <p class="font-mono text-lg">Ore <strong class="text-amber-300">{{ hud.result.ore }}</strong> <span class="text-xs text-blue-300">/ {{ hud.starsAt.join(' · ') }}</span></p>
                <p v-if="hud.result.isNew" class="text-xs text-yellow-200">New best</p>
                <p v-else class="text-xs text-blue-300">Best {{ hud.result.best }}</p>
                <p class="mt-2 font-mono text-xs text-blue-200">Lost {{ hud.result.lost }} &middot; stranded {{ hud.result.stranded }} &middot; collisions {{ hud.result.collisions }}</p>
                <div class="mt-5 flex flex-wrap justify-center gap-2">
                    <button v-if="hud.result.hasNext && hud.result.nextUnlocked" class="px-5 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-white font-semibold transition" @click.stop="next">Next level</button>
                    <button class="px-4 py-2 rounded bg-blue-500/70 hover:bg-blue-400 text-white transition" @click.stop="retry">Retry</button>
                    <button class="px-4 py-2 rounded bg-blue-500/70 hover:bg-blue-400 text-white transition" @click.stop="openSelect">Levels</button>
                </div>
                <p v-if="!isTouch" class="mt-3 text-xs text-blue-300">{{ hud.result.hasNext && hud.result.nextUnlocked ? 'Enter: next level · ' : '' }}R: retry &middot; L: levels</p>
            </div>
        </div>
    </div>
</template>

<script>
import { createGame } from './swarmHarvest/game.js';

export default {
    name: "SwarmHarvest",
    data() {
        return {
            isTouch: false,
            compact: false,
            rulesOpen: false,
            muted: false,
            hud: {
                mode: 'select', levels: [], level: 1, name: '', hint: '', started: false, fuel: 100, fuelLow: false,
                ore: 0, oreTotal: 0, starsAt: [1, 2, 3], starsNow: 0, out: 0, docked: 0, hangar: 0, lost: 0, wave: 25,
                recall: false, canDepart: false, speed: 1, rules: { spread: 0.5, cohesion: 0.5, alignment: 0.5, returnAt: 0.5, scouts: 0.5 },
                focus: -1, asteroids: 1, result: null,
            },
            ruleDefs: [
                { key: 'spread', label: 'Spread', tip: 'Separation: how hard drones keep apart' },
                { key: 'cohesion', label: 'Cohesion', tip: 'How strongly drones pull toward their neighbours (and share leads)' },
                { key: 'alignment', label: 'Alignment', tip: 'How much drones match their neighbours’ heading' },
                { key: 'returnAt', label: 'Return at', tip: 'Cargo fill at which a drone heads home', pct: true },
                { key: 'scouts', label: 'Scouts', tip: 'Share of drones that explore instead of following known ore', pct: true },
            ],
            focusDefs: [{ v: -1, label: 'Both' }, { v: 0, label: 'Near' }, { v: 1, label: 'Far' }],
        };
    },
    computed: {
        inLevel() {
            const m = this.hud.mode;
            return m === 'play' || m === 'paused';
        },
        starScale() {
            return this.hud.starsAt[2] * 1.12;
        },
        oreBar() {
            return Math.min(100, (this.hud.ore / this.starScale) * 100);
        },
        resultTitle() {
            const r = this.hud.result;
            if (!r) return '';
            if (r.stars === 3) return 'Superb haul!';
            if (r.stars > 0) return 'Haul banked';
            return 'Not enough ore';
        },
        reasonText() {
            const r = this.hud.result;
            if (!r) return '';
            if (r.reason === 'cleared') return 'Every vein mined out.';
            if (r.reason === 'departed') return 'The carrier left with a full hold.';
            if (r.stranded > 0) return `Out of fuel: ${r.stranded} drones were left behind with their cargo.`;
            return 'Fuel spent, and every drone made it home.';
        },
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        this.updateCompact();
        const lowPower = this.isTouch && Math.min(window.innerWidth, window.innerHeight) < 820;
        // kept off the reactive data on purpose
        this.game = createGame(this.$refs.stage, (hud) => { this.hud = hud; }, { lowPower });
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
        starText(n) {
            return '★'.repeat(n) + '☆'.repeat(3 - n);
        },
        ruleValue(r) {
            const v = this.hud.rules[r.key];
            return r.pct ? Math.round(v * 100) + '%' : v.toFixed(2);
        },
        updateCompact() {
            this.compact = window.innerWidth < 640 || window.innerHeight < 520;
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
        setRule(k, v) { if (this.game) this.game.setRule(k, v); },
        resetRules() { if (this.game) this.game.resetRules(); },
        setFocus(f) { if (this.game) this.game.setFocus(f); },
        toggleRecall() { if (this.game) this.game.toggleRecall(); },
        depart() { if (this.game) this.game.depart(); },
        toggleSpeed() { if (this.game) this.game.toggleSpeed(); },
        retry() { if (this.game) this.game.retry(); },
        next() { if (this.game) this.game.next(); },
        selectLevel(i) { this.rulesOpen = false; if (this.game) this.game.selectLevel(i); },
        openSelect() { if (this.game) this.game.openSelect(); },
        togglePause() { if (this.game) this.game.togglePause(); },
        onKeyDown(e) {
            const g = this.game;
            if (!g || e.target && e.target.tagName === 'INPUT' && e.code.startsWith('Arrow')) return;
            g.unlockAudio();
            if (e.repeat) return;
            switch (e.code) {
                case 'Space': case 'Enter': case 'NumpadEnter':
                    e.preventDefault();
                    g.primary();
                    break;
                case 'KeyR':
                    if (g.mode === 'over') g.retry(); else g.toggleRecall();
                    break;
                case 'KeyD': g.depart(); break;
                case 'KeyL': case 'Escape': g.openSelect(); break;
                case 'KeyN': g.next(); break;
                case 'KeyF': g.toggleSpeed(); break;
                case 'KeyP': g.togglePause(); break;
                case 'KeyM': this.toggleMute(); break;
                default: break;
            }
        },
        onResize() {
            this.updateCompact();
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
.big {
    min-width: 8rem;
    padding: 0.6rem 1.3rem;
    border-radius: 9999px;
    border-width: 2px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    touch-action: manipulation;
    line-height: 1.15;
}
.big:disabled { opacity: 0.4; }
.rules input[type="range"] {
    width: 100%;
    height: 1.5rem;
    accent-color: #67e8f9;
    touch-action: pan-x;
}
.blink { animation: blink 0.8s steps(2, start) infinite; }
@keyframes blink { to { visibility: hidden; } }
</style>
