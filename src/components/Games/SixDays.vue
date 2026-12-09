<template>
    <div class="relative bg-black overflow-hidden select-none flex flex-col text-blue-100" style="width: 100%; height: 100vh; height: 100dvh;" @pointerdown.capture="unlockAudio" @pointerup.capture="unlockAudio" @touchend.capture="unlockAudio">
        <!-- the globe -->
        <div class="relative flex-1 min-h-0">
            <div ref="stage" class="absolute inset-0"></div>

            <div class="absolute top-3 left-14 sm:left-16 z-10 pointer-events-none max-w-[calc(100%-8.5rem)]">
                <p class="text-[0.65rem] sm:text-xs font-mono tracking-widest text-cyan-300/80">SIX DAYS &middot; EARTH HISTORY</p>
                <p class="text-base sm:text-2xl font-semibold text-white leading-tight" aria-live="polite">{{ hud.ago }}</p>
                <p class="text-xs sm:text-sm text-cyan-100/90">{{ epoch.name }}<span v-if="showDays && hud.day >= 0" class="text-slate-300"> &middot; Day {{ hud.day + 1 }}</span></p>
            </div>

            <!-- extinction cue -->
            <div v-if="hud.cue >= 0" class="absolute left-1/2 -translate-x-1/2 top-24 sm:top-28 z-10 pointer-events-none max-w-[92%] w-max rounded border border-red-400/60 bg-red-950/80 px-3 py-1 text-center text-[0.7rem] sm:text-sm text-red-100" :style="{ opacity: 0.35 + 0.65 * hud.cueStrength }">
                <strong class="text-red-300">Mass extinction: {{ extinction.name }}</strong> ({{ short(extinction.T) }})<br class="sm:hidden" />
                <span class="sm:ml-1">{{ extinction.text }}</span>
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
                &larr;&rarr; time (Shift: fine) &middot; Home/End<br />Space play &middot; D six days &middot; 1&ndash;6 a day<br />R rotation &middot; M sound &middot; drag/scroll the globe
            </p>

            <button class="ctl absolute z-20 bottom-2 right-2 sm:right-3" :class="rotate ? 'on' : ''" :aria-pressed="rotate" title="Auto-rotation (R)" @click.stop="toggleRotate">Rotate</button>

            <!-- a day's row from the preprint's table -->
            <section v-if="openDay" role="dialog" :aria-label="`Day ${openDay.n}`" class="absolute z-30 left-2 right-2 bottom-2 sm:left-auto sm:right-3 sm:bottom-3 sm:w-[27rem] max-h-[calc(100%-1rem)] overflow-y-auto rounded border bg-slate-950/95 p-3 text-[0.78rem] sm:text-sm leading-snug shadow-xl" :style="{ borderColor: openDay.color }">
                <button class="absolute top-1.5 right-2 text-slate-300 hover:text-white text-lg leading-none px-1" aria-label="Close" @click.stop="openDayIdx = -1">&times;</button>
                <h2 class="font-semibold text-white text-base pr-6"><span :style="{ color: openDay.color }">Day {{ openDay.n }}</span> &middot; <span class="text-slate-300 font-normal">Genesis {{ openDay.ref }}</span></h2>
                <dl class="mt-1.5 grid grid-cols-[auto,1fr] gap-x-2 gap-y-1">
                    <dt class="lbl">Text</dt><dd>{{ openDay.text }}</dd>
                    <dt class="lbl">Relevant</dt><dd>{{ openDay.relevant }}</dd>
                    <dt class="lbl">Opening</dt><dd>{{ openDay.opening }}</dd>
                    <dt class="lbl">Closing crisis</dt><dd>{{ openDay.crisis }}</dd>
                </dl>
                <p v-if="openDay.hypothesis" class="mt-1.5 text-amber-200/90">Day 1's content is marked as a hypothesis in the preprint. It opens before Earth exists, so on this axis it starts off the left end.</p>
                <p class="mt-1.5 text-slate-400">This is a reading offered by a preprint, not an established scientific result. The preprint reports that the days shorten roughly geometrically, by a ratio close to three, which is why they are drawn on a logarithmic axis.</p>
                <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <a :href="preprint.url" target="_blank" rel="noopener" class="rounded border border-cyan-300/60 px-2 py-0.5 text-cyan-200 hover:bg-cyan-900/50">Read the preprint &#8599;</a>
                    <span class="text-slate-500 text-[0.68rem] sm:text-xs">{{ preprint.credit }}</span>
                </p>
            </section>
        </div>

        <!-- info, controls and the timeline -->
        <div class="relative z-10 border-t border-cyan-400/20 bg-slate-950 px-2 sm:px-4 pt-1.5 pb-2">
            <p class="text-[0.72rem] sm:text-sm leading-snug text-blue-100/90 min-h-[2.6em] sm:min-h-0 max-w-5xl">
                <strong class="text-cyan-200">{{ epoch.name }}</strong> <span class="text-slate-400">({{ short(epoch.from) }}&ndash;{{ short(epoch.to) }})</span>: {{ epoch.text }}
            </p>

            <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <button class="ctl w-[4.6rem]" :class="hud.playing ? 'on' : ''" :aria-pressed="hud.playing" title="Play through time (Space)" @click.stop="call('togglePlay')">{{ hud.playing ? 'Pause' : (hud.u >= 1 ? 'Replay' : 'Play') }}</button>
                <button class="ctl" :class="showDays ? 'on' : ''" :aria-pressed="showDays" title="Show the six days (D)" @click.stop="toggleDays">Six days</button>
                <template v-if="showDays">
                    <button v-for="(d, i) in days" :key="d.n" class="chip" :class="openDayIdx === i ? 'sel' : ''" :style="{ '--c': d.color }" :title="`Day ${d.n} (${i + 1})`" :aria-label="`Day ${d.n}`" @click.stop="selectDay(i)">{{ d.n }}</button>
                </template>
            </div>

            <!-- timeline -->
            <div class="mt-2 grid grid-cols-[3rem,1fr] sm:grid-cols-[3.4rem,1fr] gap-x-1">
                <!-- gutter: day 1 begins off the left end, 13.8 Ga -->
                <div class="relative h-6">
                    <button v-if="showDays" class="absolute inset-y-0 right-0 left-0 rounded-l flex items-center justify-start pl-0.5 text-[0.5rem] sm:text-[0.62rem] font-mono text-slate-900 opacity-80 hover:opacity-100" :style="{ background: `linear-gradient(90deg, transparent, ${days[0].color})` }" aria-label="Day 1, from 13.8 billion years ago" @click.stop="selectDay(0)">&#9666;13.8&nbsp;Ga</button>
                </div>
                <div class="relative h-6">
                    <template v-if="showDays">
                        <button v-for="(sp, i) in spans" :key="sp.n" class="band absolute inset-y-0" :class="hud.day === i ? 'cur' : ''"
                            :style="{ left: pct(sp.u0), width: pct(sp.u1 - sp.u0), '--c': days[i].color }" :aria-label="`Day ${sp.n}`" @click.stop="selectDay(i)">
                            <span class="open absolute inset-y-0 left-0" :style="{ width: sp.u1 > sp.u0 ? ((sp.uOpen - sp.u0) / (sp.u1 - sp.u0) * 100) + '%' : 0 }"></span>
                            <span class="relative whitespace-nowrap text-[0.62rem] sm:text-xs font-semibold text-slate-900">{{ sp.u1 - sp.u0 > 0.05 ? 'Day ' + sp.n : sp.n }}</span>
                        </button>
                        <!-- day 6's closing crisis: the last glacial period -->
                        <span class="crisis absolute inset-y-0" :style="{ left: pct(spans[5].u1), width: pct(spans[5].uCrisisEnd - spans[5].u1), '--c': days[5].color }" title="Day 6's closing crisis: last glacial period"></span>
                    </template>
                </div>

                <div class="text-[0.55rem] sm:text-[0.62rem] font-mono text-slate-500 self-center text-right pr-0.5">log&nbsp;time</div>
                <div ref="track" class="track relative h-9 cursor-pointer" role="slider" tabindex="0" aria-label="Time before present (logarithmic)" :aria-valuetext="hud.ago" aria-valuemin="0" aria-valuemax="1" :aria-valuenow="hud.u.toFixed(3)"
                    @pointerdown="onTrackDown" @pointermove="onTrackMove" @pointerup="onTrackUp" @pointercancel="onTrackUp">
                    <!-- epochs -->
                    <div class="absolute inset-x-0 top-1 h-2.5 overflow-hidden rounded-sm">
                        <span v-for="e in epochs" :key="e.name" class="absolute inset-y-0" :style="{ left: pct(u(e.from)), width: pct(u(e.to) - u(e.from)), background: e.color }" :title="e.name"></span>
                    </div>
                    <!-- extinctions -->
                    <span v-for="(x, i) in extinctions" :key="x.name" class="ext absolute top-0" :class="hud.cue === i ? 'hit' : ''" :style="{ left: pct(u(x.T)) }" :title="`${x.name}, ${short(x.T)}`"></span>
                    <!-- ticks -->
                    <span v-for="t in ticks" :key="t.T" class="absolute top-4 h-1.5 border-l border-slate-500" :class="t.minor ? 'hidden sm:block' : ''" :style="{ left: pct(t.u) }"></span>
                    <span v-for="t in ticks" :key="'l' + t.T" class="absolute top-5 text-[0.55rem] sm:text-[0.65rem] font-mono text-slate-400 whitespace-nowrap" :class="[t.minor ? 'hidden sm:block' : '', t.u < 0.02 ? '' : t.u > 0.98 ? '-translate-x-full' : '-translate-x-1/2']" :style="{ left: pct(t.u) }">{{ t.label }}</span>
                    <!-- playhead -->
                    <span class="head absolute -top-7 bottom-0 pointer-events-none" :style="{ left: pct(hud.u) }"></span>
                </div>
            </div>
            <p class="hidden sm:block mt-0.5 text-[0.65rem] text-slate-500">
                Continents, ice and colours are approximate. Extinctions in red.<template v-if="showDays"> Six days: {{ preprint.credit }}</template>
            </p>
        </div>
    </div>
</template>

<script>
import { createGame } from './sixDays/game.js';
import { EPOCHS, EXTINCTIONS, DAYS, PREPRINT, TICKS, daySpans, uOf, formatShort } from './sixDays/timeline.js';

const MINOR_TICKS = new Set([4e9, 2e9, 500e6, 200e6, 50e6, 20e6]);

export default {
    name: "SixDays",
    data() {
        return {
            isTouch: false,
            muted: false,
            showDays: true,
            rotate: true,
            openDayIdx: -1,
            hud: { u: 0, T: 4e9, ago: '', epoch: 1, day: 0, cue: -1, cueStrength: 0, playing: false },
        };
    },
    created() {
        // static data, not reactive
        this.epochs = EPOCHS;
        this.extinctions = EXTINCTIONS;
        this.days = DAYS;
        this.preprint = PREPRINT;
        this.spans = daySpans();
        this.ticks = TICKS.map((T) => ({ T, u: uOf(T), label: formatShort(T), minor: MINOR_TICKS.has(T) }));
    },
    computed: {
        epoch() { return EPOCHS[this.hud.epoch]; },
        extinction() { return EXTINCTIONS[Math.max(0, this.hud.cue)]; },
        openDay() { return this.openDayIdx >= 0 && this.showDays ? DAYS[this.openDayIdx] : null; },
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        // kept off the reactive data on purpose
        this.game = createGame(this.$refs.stage, (hud) => { this.hud = hud; });
        this.muted = this.game.muted;
        window.addEventListener('keydown', this.onKeyDown);
        document.addEventListener('visibilitychange', this.onVisibility);
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.onKeyDown);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.game) {
            this.game.dispose();
            this.game = null;
        }
    },
    methods: {
        u: uOf,
        short: formatShort,
        pct: (x) => (x * 100).toFixed(3) + '%',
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
        toggleDays() { this.showDays = !this.showDays; },
        toggleRotate() { if (this.game) this.rotate = this.game.toggleAutoRotate(); },
        // open a day's row and move to its breakthrough (day 1: the axis start)
        selectDay(i) {
            if (!this.showDays) this.showDays = true;
            if (this.openDayIdx === i) { this.openDayIdx = -1; return; }
            this.openDayIdx = i;
            if (this.game) {
                this.game.stopPlay();
                this.game.setU(i === 0 ? 0 : this.spans[i].uOpen);
            }
        },
        trackU(e) {
            const r = this.$refs.track.getBoundingClientRect();
            return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        },
        onTrackDown(e) {
            if (!this.game) return;
            this.dragging = true;
            try { this.$refs.track.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            this.game.stopPlay();
            this.game.setU(this.trackU(e));
        },
        onTrackMove(e) {
            if (this.dragging && this.game) this.game.setU(this.trackU(e));
        },
        onTrackUp(e) {
            this.dragging = false;
            try { this.$refs.track.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        },
        onKeyDown(e) {
            const g = this.game;
            if (!g || e.ctrlKey || e.metaKey || e.altKey) return;
            g.unlockAudio();
            if (/^Digit[1-6]$/.test(e.code)) { if (!e.repeat) this.selectDay(+e.code.slice(5) - 1); return; }
            const step = e.shiftKey ? 0.002 : 0.01;
            switch (e.code) {
                case 'ArrowRight': case 'ArrowUp': e.preventDefault(); g.nudge(step); break;
                case 'ArrowLeft': case 'ArrowDown': e.preventDefault(); g.nudge(-step); break;
                case 'Home': e.preventDefault(); g.stopPlay(); g.setU(0); break;
                case 'End': e.preventDefault(); g.stopPlay(); g.setU(1); break;
                case 'Space': e.preventDefault(); if (!e.repeat) g.togglePlay(); break;
                case 'KeyD': if (!e.repeat) this.toggleDays(); break;
                case 'KeyR': if (!e.repeat) this.toggleRotate(); break;
                case 'KeyM': if (!e.repeat) this.toggleMute(); break;
                case 'Escape': this.openDayIdx = -1; break;
                default: break;
            }
        },
        onVisibility() {
            if (!this.game) return;
            if (document.hidden) this.game.pause(); else this.game.resume();
        },
    },
}
</script>

<style scoped>
.ctl {
    padding: 0.3rem 0.65rem;
    border-radius: 0.25rem;
    background: rgba(30, 58, 138, 0.5);
    border: 1px solid rgba(147, 197, 253, 0.35);
    color: #dbeafe;
    font-size: 0.8rem;
    transition: background 0.15s;
}
.ctl:hover { background: rgba(59, 130, 246, 0.55); }
.ctl.on { background: rgba(8, 145, 178, 0.6); border-color: rgba(103, 232, 249, 0.7); color: #fff; }
.chip {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 9999px;
    border: 1px solid var(--c);
    color: var(--c);
    font-size: 0.8rem;
    font-weight: 600;
    background: rgba(15, 23, 42, 0.8);
}
.chip:hover, .chip.sel { background: var(--c); color: #0f172a; }
.band {
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: var(--c);
    opacity: 0.55;
    border-right: 1px solid #020617;
    min-width: 3px;
}
.band:hover, .band.cur { opacity: 0.95; }
/* the opening range: hatched */
.open { background: repeating-linear-gradient(135deg, rgba(2, 6, 23, 0.35) 0 3px, transparent 3px 6px); }
.crisis {
    background: repeating-linear-gradient(135deg, var(--c) 0 3px, transparent 3px 6px);
    opacity: 0.45;
}
.track { touch-action: none; outline: none; }
.track:focus-visible { box-shadow: 0 0 0 2px rgba(103, 232, 249, 0.6); border-radius: 0.2rem; }
.ext {
    width: 0;
    height: 0;
    margin-left: -4px;
    border-left: 4px solid transparent;
    border-right: 4px solid transparent;
    border-top: 7px solid #f87171;
}
.ext.hit { border-top-color: #fecaca; filter: drop-shadow(0 0 3px #ef4444); }
.head {
    width: 2px;
    margin-left: -1px;
    background: #fff;
    box-shadow: 0 0 6px rgba(255, 255, 255, 0.8);
}
.head::after {
    content: '';
    position: absolute;
    bottom: -0.25rem;
    left: -0.4rem;
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 9999px;
    background: #fff;
    border: 2px solid #22d3ee;
}
.lbl {
    color: #94a3b8;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding-top: 0.1rem;
}
</style>
