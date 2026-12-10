<template>
    <div class="absolute inset-0 z-40 bg-black text-blue-100 select-none overflow-hidden">
        <div ref="stage" class="absolute inset-0"></div>
        <p v-if="loading" class="absolute inset-0 flex items-center justify-center text-sm font-mono text-cyan-200/80">Preparing the craft&hellip;</p>

        <!-- overlays: heat, hurt, shutter flash -->
        <div v-if="hud.heat != null" class="absolute inset-0 pointer-events-none heat" :style="{ opacity: Math.max(0, hud.heat - 0.35) * 1.4 }"></div>
        <div v-if="hud.hurt" class="absolute inset-0 pointer-events-none hurt"></div>
        <div v-if="hud.flash" class="absolute inset-0 pointer-events-none bg-white/70"></div>

        <!-- markers: revealed life, the portal, the break in the clouds -->
        <template v-if="!hud.framing && !outcome">
            <div v-for="(m, i) in hud.markers" :key="i" class="marker" :class="[m.kind, m.edge ? 'edge' : '']" :style="{ left: m.x + 'px', top: m.y + 'px', '--c': m.color }">
                <span class="dia"></span><span class="lbl">{{ m.kind === 'site' && !m.edge ? m.label + ' · ' : '' }}{{ m.dist }} m</span>
            </div>
        </template>

        <!-- viewfinder -->
        <div v-if="hud.framing && !outcome" class="absolute inset-0 pointer-events-none vf">
            <div class="thirds"></div>
            <span class="br tl"></span><span class="br tr"></span><span class="br bl"></span><span class="br bri"></span>
            <svg class="vfring" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" :r="8 + (1 - hud.focus) * 34" fill="none" :stroke="hud.focus >= 1 ? '#7dffb2' : '#ffffff'" stroke-width="0.8" stroke-dasharray="3 2" />
                <circle cx="50" cy="50" r="1.2" fill="#fff" />
            </svg>
            <div class="absolute left-1/2 -translate-x-1/2 bottom-[22%] sm:bottom-[18%] text-center font-mono text-xs sm:text-sm">
                <template v-if="hud.preview">
                    <p class="text-white">{{ hud.preview.title }} &middot; {{ hud.preview.dist }} m</p>
                    <p class="text-lg tracking-wider"><span v-for="i in 3" :key="i" :class="i <= hud.preview.stars ? 'text-amber-300' : 'text-slate-500'">&#9733;</span></p>
                    <p class="text-slate-300">{{ vfHint }}</p>
                </template>
                <p v-else class="text-slate-300">No subject in frame</p>
                <p class="text-slate-400">{{ isTouch ? 'Release to shoot' : 'Release Space to shoot' }}</p>
            </div>
        </div>

        <!-- panel: level, mission, meters -->
        <div class="absolute top-2 left-2 z-10 pointer-events-none w-[min(17.5rem,calc(100%-7.5rem))] rounded bg-slate-950/60 px-2 py-1.5">
            <p class="text-[0.62rem] sm:text-xs font-mono tracking-widest text-cyan-200/90">DAY 1-{{ level.part }} &middot; {{ level.title.toUpperCase() }}</p>
            <p class="text-xs sm:text-sm font-semibold leading-tight" :class="phaseClass">{{ phaseLabel }}</p>
            <div class="meter mt-1"><span class="lbl">Hull</span><div class="bar"><div class="fill" :style="{ width: pct(hud.hull), background: hullColor }"></div></div></div>
            <div class="meter mt-1"><span class="lbl">Energy</span><div class="bar"><div class="fill bg-cyan-400" :style="{ width: pct(hud.energy) }"></div></div></div>
            <div class="meter mt-1"><span class="lbl">Lamp<span v-if="hud.light" class="text-amber-300"> on</span></span><div class="bar"><div class="fill bg-amber-200" :style="{ width: pct(hud.battery) }"></div></div></div>
            <div v-if="hud.heat != null" class="meter mt-1"><span class="lbl">Heat</span><div class="bar"><div class="fill" :style="{ width: pct(hud.heat), background: heatColor }"></div></div></div>
            <p class="mt-1 text-[0.68rem] sm:text-xs font-mono text-slate-200">
                Journal {{ hud.entries }}<span v-if="hud.species">/{{ hud.species }}</span><span v-if="hud.remaining > 0" class="text-slate-400"> &middot; {{ hud.remaining }} more for the portal</span>
                <span v-if="hud.heat != null" class="ml-1" :class="hud.wet ? 'text-cyan-300' : hud.shade ? 'text-emerald-300' : 'text-amber-300'">&middot; {{ hud.wet ? 'cooling in water' : hud.shade ? 'in shade' : 'in sun' }}</span>
            </p>
        </div>

        <!-- buttons -->
        <div class="absolute top-2 right-2 z-20 flex gap-1.5">
            <button class="icon" :aria-label="muted ? 'Unmute' : 'Mute'" :title="muted ? 'Sound off (M)' : 'Sound on (M)'" @click.stop="$emit('toggle-mute')">
                <svg class="w-6 fill-blue-300" viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3z"></path><path v-if="!muted" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12z"></path><path v-else d="M14.6 9.4L16 8l2.5 2.5L21 8l1.4 1.4-2.5 2.5 2.5 2.5L21 15.8l-2.5-2.5-2.5 2.5-1.4-1.4 2.5-2.5z"></path></svg>
            </button>
            <button class="icon" aria-label="Pause" title="Pause (Esc)" @click.stop="pause">
                <svg class="w-6 fill-blue-300" viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"></path></svg>
            </button>
        </div>

        <!-- mission line and toasts -->
        <p class="absolute left-1/2 -translate-x-1/2 top-[9.6rem] sm:top-3 z-10 pointer-events-none w-[94%] sm:w-[32rem] text-center text-[0.72rem] sm:text-sm leading-snug rounded px-2 py-1 banner" aria-live="polite">{{ hud.caption }}</p>
        <div class="absolute left-1/2 -translate-x-1/2 top-[12.6rem] sm:top-16 z-10 pointer-events-none flex flex-col items-center gap-1 w-[92%] sm:w-auto">
            <p v-if="hud.result" class="toast" :class="hud.result.stars ? 'ok' : 'bad'">
                <template v-if="hud.result.stars"><span v-for="i in 3" :key="i" :class="i <= hud.result.stars ? 'text-amber-300' : 'text-slate-500'">&#9733;</span> {{ resultTitle }}</template>
                <template v-else>{{ hud.result.id ? 'Too blurry or too far: not usable' : 'Nothing in frame' }}</template>
            </p>
            <p v-if="hud.newEntry" class="toast ok">New Field Journal entry: {{ hud.newEntry.title }}</p>
            <p v-if="hud.disturb" class="toast bad">Observe, don't change: you disturbed life (&minus;120)</p>
            <p v-if="hud.gust" class="toast warn">Gust coming</p>
            <p v-if="hud.heat != null && hud.heat > 0.8" class="toast bad">Overheating: find cloud shadow or dip into the water</p>
        </div>

        <!-- touch controls -->
        <template v-if="isTouch && !paused && !outcome && !loading">
            <div ref="joy" class="joy absolute left-3 bottom-5 z-20" @pointerdown.prevent="joyDown" @pointermove.prevent="joyMove" @pointerup="joyUp" @pointercancel="joyUp">
                <div class="knob" :style="{ transform: `translate(${joy.x * 34}px, ${-joy.y * 34}px)` }"></div>
            </div>
            <div class="absolute right-3 bottom-5 z-20 flex items-end gap-2">
                <div class="flex flex-col gap-2 items-center">
                    <button class="sm" :class="hud.light ? 'on' : ''" aria-label="Searchlight" @pointerdown.prevent="tap('light')">Lamp</button>
                    <button class="sm" :class="hud.sonarReady ? '' : 'dim'" aria-label="Sonar" @pointerdown.prevent="tap('sonar')">Sonar</button>
                    <button class="mid" :class="[btn.boost ? 'on' : '', hud.boostReady ? '' : 'dim']" @pointerdown.prevent="press('boost', true)" @pointerup="press('boost', false)" @pointercancel="press('boost', false)" @pointerleave="press('boost', false)">Boost</button>
                </div>
                <div class="flex flex-col gap-2 items-center">
                    <button class="sm" :class="btn.climbUp ? 'on' : ''" aria-label="Climb" @pointerdown.prevent="press('climbUp', true)" @pointerup="press('climbUp', false)" @pointercancel="press('climbUp', false)" @pointerleave="press('climbUp', false)">&#9650;</button>
                    <button class="sm" :class="btn.climbDown ? 'on' : ''" aria-label="Dive" @pointerdown.prevent="press('climbDown', true)" @pointerup="press('climbDown', false)" @pointercancel="press('climbDown', false)" @pointerleave="press('climbDown', false)">&#9660;</button>
                    <button class="cam" :class="btn.camera ? 'on' : ''" aria-label="Camera: hold to frame, release to shoot" @pointerdown.prevent="press('camera', true)" @pointerup="press('camera', false)" @pointercancel="press('camera', false)" @pointerleave="press('camera', false)">
                        <svg class="w-8 fill-white mx-auto" viewBox="0 0 24 24"><path d="M9 3L7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"/></svg>
                    </button>
                </div>
            </div>
        </template>
        <p v-if="!isTouch && !paused && !outcome" class="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none text-[0.68rem] font-mono text-blue-200/70 whitespace-nowrap">
            W/S speed &middot; A/D steer &middot; E/R climb &middot; Q/F dive &middot; hold Space: camera &middot; Shift/X boost &middot; C sonar &middot; L lamp &middot; Esc pause
        </p>

        <!-- pause menu -->
        <div v-if="paused && !outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/60" role="dialog" aria-label="Paused">
            <div v-if="!showJournal" class="card w-[min(20rem,90%)] text-center">
                <h2 class="text-lg font-semibold text-white">Paused</h2>
                <p class="mt-1 text-xs text-slate-400">Day 1-{{ level.part }} &middot; {{ level.title }}</p>
                <div class="mt-3 flex flex-col gap-2">
                    <button class="btn primary" @click.stop="resume">Resume</button>
                    <button class="btn" @click.stop="showJournal = true">Field Journal</button>
                    <button class="btn" @click.stop="$emit('retry')">Retry</button>
                    <button class="btn" @click.stop="$emit('exit')">Back to the map</button>
                    <button class="btn" @click.stop="$emit('toggle-mute')">Sound: {{ muted ? 'off' : 'on' }}</button>
                </div>
            </div>
            <div v-else class="card w-[min(30rem,94%)] max-h-[90%] overflow-y-auto">
                <journal-page :entries="journalEntries" :run="runEntries" />
                <div class="mt-3 text-center"><button class="btn primary" @click.stop="showJournal = false">Back</button></div>
            </div>
        </div>

        <!-- outcome -->
        <div v-if="outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-2" role="dialog" aria-label="Outcome">
            <div class="card w-[min(30rem,96%)] max-h-full overflow-y-auto">
                <div class="text-center">
                    <p class="text-[0.65rem] font-mono tracking-widest text-cyan-200/90">DAY 1-{{ level.part }} &middot; {{ level.title.toUpperCase() }}</p>
                    <h2 class="text-xl font-semibold" :class="outcome.success ? 'text-emerald-300' : 'text-red-300'">{{ outcome.success ? 'Mission complete' : 'Mission failed' }}</h2>
                    <p class="mt-1 text-sm text-slate-300">{{ hud.caption }}</p>
                    <p class="mt-1 text-3xl tracking-wider" :aria-label="`${outcome.stars} of 3 stars`"><span v-for="i in 3" :key="i" :class="i <= outcome.stars ? 'text-amber-300' : 'text-slate-600'">&#9733;</span></p>
                    <dl class="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm text-left mx-auto w-max">
                        <dt class="text-slate-400">Journal entries</dt><dd class="text-right">{{ outcome.found }} / {{ outcome.of }}</dd>
                        <dt class="text-slate-400">Photo quality</dt><dd class="text-right">{{ outcome.mean.toFixed(1) }} &#9733;</dd>
                        <dt class="text-slate-400">Hull left</dt><dd class="text-right">{{ Math.round(outcome.hull * 100) }}%</dd>
                        <dt class="text-slate-400">Life disturbed</dt><dd class="text-right" :class="outcome.disturbs ? 'text-red-300' : ''">{{ outcome.disturbs }}</dd>
                        <dt class="text-slate-400">Score</dt><dd class="text-right">{{ outcome.score }}<span v-if="newBest" class="text-amber-300"> best!</span></dd>
                    </dl>
                    <p class="mt-1 text-xs text-slate-400">{{ starHint }}</p>
                </div>
                <journal-page class="mt-2" :entries="journalEntries" :run="runEntries" compact />
                <div class="mt-3 flex flex-wrap justify-center gap-2">
                    <button class="btn" @click.stop="$emit('retry')">Retry</button>
                    <button v-if="next && outcome.success" class="btn primary" @click.stop="$emit('next', next.id)">Next: {{ nextLabel }}</button>
                    <button class="btn" :class="next && outcome.success ? '' : 'primary'" @click.stop="$emit('exit')">Map</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { markRaw } from 'vue';
import { recordOutcome, nextPlayable } from './survival/levels.js';
import { addToJournal, loadJournal } from './survival/journal.js';
import JournalPage from './JournalPage.vue';

export default {
    name: 'FlightPlay',
    components: { JournalPage },
    props: {
        level: { type: Object, required: true },
        sound: { type: Object, default: null },
        muted: { type: Boolean, default: false },
    },
    emits: ['exit', 'retry', 'next', 'toggle-mute'],
    data() {
        return {
            loading: true, isTouch: false, paused: false, outcome: null, newBest: false, showJournal: false,
            joy: { x: 0, y: 0 }, btn: { camera: false, boost: false, climbUp: false, climbDown: false },
            journalEntries: [], runEntries: [],
            hud: { phase: '', caption: '', hull: 1, energy: 1, battery: 1, light: false, heat: null, entries: 0, species: 0, framing: false, focus: 0, markers: [], preview: null, result: null },
        };
    },
    computed: {
        phaseLabel() {
            const p = this.hud.phase;
            return { explore: 'Find and photograph vent life', portal: 'Reach the time portal', light: 'Life meets the light', crisis: 'Adaptation crisis (hypothesis)', sun: 'Climb to the Sun' }[p] || (this.outcome ? (this.outcome.success ? 'Complete' : 'Failed') : '');
        },
        phaseClass() { return { portal: 'text-cyan-200', crisis: 'text-red-300', sun: 'text-amber-200' }[this.hud.phase] || 'text-emerald-200'; },
        hullColor() { const v = this.hud.hull; return v > 0.5 ? '#34d399' : v > 0.25 ? '#fbbf24' : '#f87171'; },
        heatColor() { const v = this.hud.heat; return v > 0.8 ? '#f87171' : v > 0.5 ? '#fb923c' : '#fde68a'; },
        next() { return nextPlayable(this.level.id); },
        nextLabel() { const n = this.next; return n ? (n.part ? `Day ${n.day}-${n.part}` : `Day ${n.day}`) : ''; },
        vfHint() {
            const p = this.hud.preview && this.hud.preview.parts;
            if (!p || p.inFrame === 0) return 'Turn to frame it';
            if (this.hud.focus < 1) return 'Focusing…';
            if (p.dist < 0.7) return this.hud.preview.dist < 8 ? 'Too close' : 'Get closer';
            if (p.steady < 0.75) return 'Hold steady';
            if (p.centre < 0.75) return 'Centre it';
            if (p.angle < 0.7) return 'Look down on it from higher';
            if (p.light < 0.9) return 'Too dark: use the lamp';
            return 'Good shot';
        },
        resultTitle() { return this.hud.result ? this.hud.result.title : ''; },
        starHint() {
            if (!this.outcome) return '';
            if (!this.outcome.success) return 'Keep the hull up: watch the warning glows and markers.';
            if (this.outcome.stars < 3) return this.level.id === 'day1a' ? 'More stars: more entries with sharp, close, centred photos (all 8 with care for 3).' : 'More stars: more entries and sharper photos, hull above half, no disturbance.';
            return 'A complete, careful record.';
        },
    },
    async mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        this.journalEntries = Object.values(loadJournal().entries);
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('blur', this.onBlur);
        document.addEventListener('visibilitychange', this.onVisibility);
        // day 1's views and effects load only when the level opens
        const { createFlightRunner } = await import('./survival/flight/flightRunner.js');
        if (this.gone) return;
        this.runner = markRaw(createFlightRunner(this.$refs.stage, this.level, {
            sound: this.sound,
            // dev only: a fixed world for reproducible covers and shots
            ...(import.meta.env.DEV && window.__sixDaysSeed ? { seed: window.__sixDaysSeed } : {}),
            onHud: (h) => { this.hud = h; },
            onOutcome: (o) => this.onOutcome(o),
        }));
        this.loading = false;
    },
    beforeUnmount() {
        this.gone = true;
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('blur', this.onBlur);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.runner) { this.runner.dispose(); this.runner = null; }
    },
    methods: {
        pct: (x) => (Math.max(0, Math.min(1, x || 0)) * 100).toFixed(1) + '%',
        pause() {
            if (this.runner && !this.outcome) {
                this.runner.pause(); this.paused = true;
                this.joy = { x: 0, y: 0 };
                for (const k in this.btn) this.btn[k] = false;
                this.runEntries = this.runner.sim.entries.map((e) => ({ ...e }));
                this.journalEntries = Object.values(loadJournal().entries);
            }
        },
        resume() { if (this.runner) { this.runner.show(); this.runner.resume(); this.paused = false; this.showJournal = false; } },
        onOutcome(o) {
            this.outcome = o;
            const r = recordOutcome(this.level.id, o);
            this.newBest = r.newBest && o.score > 0;
            // the journal keeps photos even from a failed run
            const j = addToJournal(o.entries);
            this.journalEntries = Object.values(j.journal.entries);
            this.runEntries = o.entries;
        },
        onKeyDown(e) {
            if (!this.runner || e.ctrlKey || e.metaKey || e.altKey) return;
            if (this.sound) this.sound.unlock();
            if (e.code === 'Escape' || e.code === 'KeyP') {
                e.preventDefault();
                if (this.outcome) return;
                if (this.paused) this.resume(); else this.pause();
                return;
            }
            if (e.code === 'KeyM') { if (!e.repeat) this.$emit('toggle-mute'); return; }
            if (e.code === 'KeyJ' && !this.outcome && !e.repeat) { if (!this.paused) this.pause(); this.showJournal = !this.showJournal; return; }
            if (this.paused || this.outcome) {
                if (e.code === 'KeyR' && !e.repeat && this.outcome) this.$emit('retry');
                return;
            }
            if (e.repeat && (e.code === 'KeyC' || e.code === 'KeyL')) { e.preventDefault(); return; }
            if (this.runner.key(e.code, true)) e.preventDefault();
        },
        onKeyUp(e) { if (this.runner) this.runner.key(e.code, false); },
        onBlur() { this.pause(); },
        onVisibility() {
            if (!this.runner) return;
            if (document.hidden) { this.pause(); this.runner.hide(); } else this.runner.show();
        },
        joyDown(e) {
            this.joyId = e.pointerId;
            try { this.$refs.joy.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            this.joyMove(e);
        },
        joyMove(e) {
            if (e.pointerId !== this.joyId || !this.runner) return;
            const r = this.$refs.joy.getBoundingClientRect();
            let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
            let y = -(e.clientY - (r.top + r.height / 2)) / (r.height / 2);
            const m = Math.hypot(x, y);
            if (m > 1) { x /= m; y /= m; }
            this.joy = { x, y };
            this.runner.setStick(x, y);
        },
        joyUp(e) {
            if (e.pointerId !== this.joyId) return;
            this.joyId = null;
            this.joy = { x: 0, y: 0 };
            if (this.runner) this.runner.setStick(0, 0);
        },
        press(name, down) { if (this.btn[name] === down) return; this.btn[name] = down; if (this.runner) this.runner.setButton(name, down); },
        tap(name) { if (this.sound) this.sound.unlock(); if (this.runner) this.runner.setButton(name, true); },
    },
};
</script>

<style scoped>
.meter { display: grid; grid-template-columns: 3.4rem 1fr; align-items: center; gap: 0.3rem; }
.meter .lbl { font-size: 0.6rem; text-transform: uppercase; letter-spacing: 0.05em; color: #cbd5e1; text-shadow: 0 1px 2px #000; white-space: nowrap; }
.bar { position: relative; height: 0.5rem; border-radius: 9999px; background: rgba(2, 6, 23, 0.7); border: 1px solid rgba(148, 163, 184, 0.45); overflow: hidden; }
.fill { position: absolute; inset: 0 auto 0 0; transition: width 0.12s linear; }
.banner { background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(103, 232, 249, 0.22); color: #e0f2fe; text-shadow: 0 1px 2px #000; }
.toast { border-radius: 0.3rem; padding: 0.15rem 0.6rem; font-size: 0.78rem; background: rgba(2, 6, 23, 0.75); text-shadow: 0 1px 2px #000; text-align: center; }
.toast.ok { border: 1px solid rgba(110, 231, 183, 0.6); color: #d1fae5; }
.toast.bad { border: 1px solid rgba(248, 113, 113, 0.7); color: #fee2e2; }
.toast.warn { border: 1px solid rgba(251, 191, 36, 0.7); color: #fef3c7; }
.icon { width: 2.4rem; height: 2.4rem; display: flex; align-items: center; justify-content: center; border-radius: 0.4rem; background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(147, 197, 253, 0.3); }
.heat { background: radial-gradient(ellipse at center, transparent 45%, rgba(255, 110, 20, 0.55) 100%); }
.hurt { box-shadow: inset 0 0 110px 40px rgba(255, 40, 30, 0.55); }
.marker { position: absolute; transform: translate(-50%, -50%); pointer-events: none; display: flex; flex-direction: column; align-items: center; transition: left 0.08s linear, top 0.08s linear; }
.marker .dia { width: 0.8rem; height: 0.8rem; transform: rotate(45deg); border: 2px solid var(--c); box-shadow: 0 0 8px var(--c); background: rgba(2, 6, 23, 0.35); }
.marker.portal .dia { width: 1.1rem; height: 1.1rem; border-radius: 9999px; transform: none; }
.marker.done .dia { opacity: 0.5; }
.marker .lbl { margin-top: 0.15rem; font-size: 0.62rem; font-family: ui-monospace, monospace; color: #e2e8f0; text-shadow: 0 1px 2px #000; white-space: nowrap; }
.marker.edge .lbl { font-size: 0.58rem; }
.vf .thirds { position: absolute; inset: 12% 10%; background:
    linear-gradient(to right, transparent 33.2%, rgba(255,255,255,0.18) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.18) 66.6%, transparent 66.8%),
    linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,0.18) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.18) 66.6%, transparent 66.8%); }
.vf { box-shadow: inset 0 0 120px 30px rgba(0, 0, 0, 0.6); }
.vf .br { position: absolute; width: 2.2rem; height: 2.2rem; border-color: rgba(255, 255, 255, 0.85); border-style: solid; border-width: 0; }
.vf .tl { left: 10%; top: 12%; border-left-width: 2px; border-top-width: 2px; }
.vf .tr { right: 10%; top: 12%; border-right-width: 2px; border-top-width: 2px; }
.vf .bl { left: 10%; bottom: 12%; border-left-width: 2px; border-bottom-width: 2px; }
.vf .bri { right: 10%; bottom: 12%; border-right-width: 2px; border-bottom-width: 2px; }
.vf .vfring { position: absolute; left: 50%; top: 50%; width: min(48vw, 48vh); height: min(48vw, 48vh); transform: translate(-50%, -50%); }
.joy { width: 8.5rem; height: 8.5rem; border-radius: 9999px; background: rgba(15, 23, 42, 0.45); border: 2px solid rgba(147, 197, 253, 0.35); touch-action: none; display: flex; align-items: center; justify-content: center; }
.knob { width: 3.6rem; height: 3.6rem; border-radius: 9999px; background: rgba(147, 197, 253, 0.45); border: 2px solid rgba(219, 234, 254, 0.7); pointer-events: none; }
.sm, .mid, .cam { touch-action: none; color: #ecfeff; font-weight: 600; border-radius: 9999px; border: 2px solid rgba(103, 232, 249, 0.6); background: rgba(8, 47, 73, 0.55); }
.sm { width: 3.1rem; height: 3.1rem; font-size: 0.7rem; }
.mid { width: 4.2rem; height: 4.2rem; font-size: 0.8rem; }
.cam { width: 5.4rem; height: 5.4rem; background: rgba(8, 145, 178, 0.5); }
.sm.on, .mid.on, .cam.on { background: rgba(34, 211, 238, 0.75); }
.dim { opacity: 0.45; }
.card { background: rgba(2, 6, 23, 0.94); border: 1px solid rgba(103, 232, 249, 0.35); border-radius: 0.5rem; padding: 1rem; }
.btn { padding: 0.45rem 0.9rem; border-radius: 0.3rem; background: rgba(30, 58, 138, 0.55); border: 1px solid rgba(147, 197, 253, 0.4); color: #dbeafe; font-size: 0.9rem; }
.btn:hover { background: rgba(59, 130, 246, 0.55); }
.btn.primary { background: rgba(8, 145, 178, 0.7); border-color: rgba(103, 232, 249, 0.8); color: #fff; }
</style>
