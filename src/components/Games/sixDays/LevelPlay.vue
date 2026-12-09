<template>
    <div class="absolute inset-0 z-40 bg-black text-blue-100 select-none overflow-hidden">
        <div ref="stage" class="absolute inset-0"></div>

        <!-- warnings: UV flicker, the burning front's edge -->
        <div v-if="hud.warn > 0" class="absolute inset-0 pointer-events-none warn" :style="{ opacity: 0.35 + 0.5 * hud.warn }"></div>
        <div v-if="hud.threat > 0" class="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none threat" :style="{ opacity: hud.threat }"></div>

        <!-- title, phase, meters -->
        <div class="absolute top-2 left-2 z-10 pointer-events-none w-[min(19rem,calc(100%-6.5rem))] rounded bg-slate-950/55 px-2 py-1">
            <p class="text-[0.62rem] sm:text-xs font-mono tracking-widest" :style="{ color: level.data.color }">DAY {{ level.day }}<span class="hidden sm:inline"> &middot; {{ level.title.toUpperCase() }}</span></p>
            <p class="text-sm sm:text-base font-semibold leading-tight" :class="phaseClass">{{ phaseLabel }}</p>
            <p class="text-[0.7rem] sm:text-xs font-mono text-slate-300">{{ timerText }}</p>
            <div class="meter mt-1" aria-label="Survival">
                <span class="lbl">Survival</span>
                <div class="bar"><div class="fill" :style="{ width: pct(hud.survival), background: survivalColor }"></div></div>
            </div>
            <div class="meter mt-1" aria-label="Growth">
                <span class="lbl">Growth</span>
                <div class="bar">
                    <div class="fill bg-cyan-400" :style="{ width: pct(hud.growth) }"></div>
                    <span class="mark" style="left: 50%">&#9733;</span><span class="mark" style="left: 85%">&#9733;</span>
                </div>
            </div>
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

        <!-- phase banner: one plain line -->
        <p class="absolute left-1/2 -translate-x-1/2 top-[7rem] sm:top-3 z-10 pointer-events-none w-[94%] sm:w-[34rem] text-center text-[0.72rem] sm:text-sm leading-snug rounded px-2 py-1 banner" :class="hud.phase === 'flourish' ? '' : 'crisis'" aria-live="polite">{{ hud.caption }}</p>

        <!-- the level's gauge (depth, height) -->
        <div v-if="hud.gauge" class="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-10 pointer-events-none flex flex-col items-center gap-1">
            <span class="text-[0.6rem] sm:text-xs font-mono text-slate-300">{{ hud.gauge.label }}</span>
            <div class="gauge">
                <div class="band" :style="{ top: pct(hud.gauge.lo), height: pct(hud.gauge.hi - hud.gauge.lo) }"></div>
                <div class="dot" :style="{ top: pct(hud.gauge.value) }"></div>
            </div>
        </div>

        <!-- touch controls -->
        <template v-if="isTouch && !paused && !outcome">
            <div ref="joy" class="joy absolute left-4 bottom-6 z-20" @pointerdown.prevent="joyDown" @pointermove.prevent="joyMove" @pointerup="joyUp" @pointercancel="joyUp">
                <div class="knob" :style="{ transform: `translate(${joy.x * 34}px, ${-joy.y * 34}px)` }"></div>
            </div>
            <button class="act absolute right-5 bottom-8 z-20" :class="actionDown ? 'on' : ''" @pointerdown.prevent="actDown" @pointerup="actUp" @pointercancel="actUp" @pointerleave="actUp">{{ hud.action }}</button>
        </template>
        <p v-if="!isTouch && !paused && !outcome" class="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none text-[0.7rem] font-mono text-blue-200/70 whitespace-nowrap">
            WASD / arrows or hold the mouse: move &middot; Space or right button: {{ hud.action }} &middot; Esc: pause
        </p>

        <!-- pause menu -->
        <div v-if="paused && !outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/60" role="dialog" aria-label="Paused">
            <div class="card w-[min(20rem,90%)] text-center">
                <h2 class="text-lg font-semibold text-white">Paused</h2>
                <p class="mt-1 text-xs text-slate-400">Day {{ level.day }} &middot; {{ level.title }}</p>
                <div class="mt-3 flex flex-col gap-2">
                    <button class="btn primary" @click.stop="resume">Resume</button>
                    <button class="btn" @click.stop="$emit('retry')">Retry</button>
                    <button class="btn" @click.stop="$emit('exit')">Back to the map</button>
                    <button class="btn" @click.stop="$emit('toggle-mute')">Sound: {{ muted ? 'off' : 'on' }}</button>
                </div>
            </div>
        </div>

        <!-- outcome -->
        <div v-if="outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/55" role="dialog" aria-label="Outcome">
            <div class="card w-[min(22rem,92%)] text-center">
                <p class="text-[0.65rem] font-mono tracking-widest" :style="{ color: level.data.color }">DAY {{ level.day }}</p>
                <h2 class="text-xl font-semibold" :class="outcome.survived ? 'text-emerald-300' : 'text-red-300'">{{ outcome.survived ? 'You survived' : 'You did not survive' }}</h2>
                <p class="mt-1 text-sm text-slate-300">{{ hud.caption }}</p>
                <p class="mt-2 text-3xl tracking-wider" :aria-label="`${outcome.stars} of 3 stars`">
                    <span v-for="i in 3" :key="i" :class="i <= outcome.stars ? 'text-amber-300' : 'text-slate-600'">&#9733;</span>
                </p>
                <dl class="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm text-left mx-auto w-max">
                    <dt class="text-slate-400">Growth before the crisis</dt><dd class="text-right">{{ Math.round(outcome.growth * 100) }}%</dd>
                    <dt class="text-slate-400">Score</dt><dd class="text-right">{{ outcome.score }}<span v-if="newBest" class="text-amber-300"> best!</span></dd>
                    <dt class="text-slate-400">Best</dt><dd class="text-right">{{ best }}</dd>
                </dl>
                <p class="mt-2 text-xs text-slate-400">{{ starHint }}</p>
                <div class="mt-3 flex flex-wrap justify-center gap-2">
                    <button class="btn" @click.stop="$emit('retry')">Retry</button>
                    <button v-if="next && outcome.survived" class="btn primary" @click.stop="$emit('next', next.id)">Next: Day {{ next.day }}</button>
                    <button class="btn" :class="next && outcome.survived ? '' : 'primary'" @click.stop="$emit('exit')">Map</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { createLevelRunner } from './survival/runner.js';
import { recordOutcome, nextPlayable } from './survival/levels.js';

export default {
    name: 'LevelPlay',
    props: {
        level: { type: Object, required: true },
        sound: { type: Object, default: null },
        muted: { type: Boolean, default: false },
    },
    emits: ['exit', 'retry', 'next', 'toggle-mute'],
    data() {
        return {
            isTouch: false,
            paused: false,
            outcome: null,
            newBest: false,
            best: 0,
            actionDown: false,
            joy: { x: 0, y: 0 },
            hud: { phase: 'flourish', stage: '', caption: '', survival: 1, growth: 0, remaining: 0, gauge: null, threat: 0, warn: 0, action: '' },
        };
    },
    computed: {
        phaseLabel() {
            const p = this.hud.phase;
            if (p === 'flourish') return this.level.flourishLabel;
            if (p === 'crisisWarning') return 'Crisis ahead';
            if (p === 'crisis') return this.level.crisisLabel;
            return this.outcome && this.outcome.survived ? 'Survived' : 'Lost';
        },
        phaseClass() {
            return { flourish: 'text-emerald-200', crisisWarning: 'text-amber-300 blink', crisis: 'text-red-300' }[this.hud.phase] || 'text-white';
        },
        timerText() {
            const s = Math.ceil(this.hud.remaining);
            const t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
            if (this.hud.phase === 'flourish') return `crisis in ${t}`;
            if (this.hud.phase === 'crisisWarning') return `in ${t}`;
            if (this.hud.phase === 'crisis') return `${t} to survive`;
            return '';
        },
        survivalColor() {
            const v = this.hud.survival;
            return v > 0.5 ? '#34d399' : v > 0.25 ? '#fbbf24' : '#f87171';
        },
        next() { return nextPlayable(this.level.id); },
        starHint() {
            if (!this.outcome) return '';
            if (!this.outcome.survived) return 'Survive the crisis for a star; grow before it for more.';
            if (this.outcome.stars < 3) return 'Grow more before the crisis for more stars (half: 2, most: 3).';
            return 'Full growth and a safe passage.';
        },
    },
    mounted() {
        this.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        this.runner = createLevelRunner(this.$refs.stage, this.level, {
            sound: this.sound,
            onHud: (h) => { this.hud = h; },
            onOutcome: (o) => this.onOutcome(o),
        });
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('blur', this.onBlur);
        document.addEventListener('visibilitychange', this.onVisibility);
    },
    beforeUnmount() {
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('blur', this.onBlur);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.runner) { this.runner.dispose(); this.runner = null; }
    },
    methods: {
        pct: (x) => (Math.max(0, Math.min(1, x)) * 100).toFixed(2) + '%',
        pause() { if (this.runner && !this.outcome) { this.runner.pause(); this.paused = true; this.actionDown = false; this.joy = { x: 0, y: 0 }; } },
        resume() { if (this.runner) { this.runner.show(); this.runner.resume(); this.paused = false; } },
        onOutcome(o) {
            this.outcome = o;
            const r = recordOutcome(this.level.id, o);
            this.newBest = r.newBest && o.score > 0;
            this.best = r.progress[this.level.id].best;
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
            if (this.paused || this.outcome) {
                if (e.code === 'KeyR' && !e.repeat) this.$emit('retry');
                return;
            }
            if (this.runner.key(e.code, true)) e.preventDefault();
        },
        onKeyUp(e) { if (this.runner) this.runner.key(e.code, false); },
        onBlur() { this.pause(); },
        onVisibility() {
            if (!this.runner) return;
            if (document.hidden) { this.pause(); this.runner.hide(); } else this.runner.show();
        },
        // virtual joystick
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
        actDown() { this.actionDown = true; if (this.runner) this.runner.setAction(true); },
        actUp() { this.actionDown = false; if (this.runner) this.runner.setAction(false); },
    },
};
</script>

<style scoped>
.meter { display: grid; grid-template-columns: 3.6rem 1fr; align-items: center; gap: 0.3rem; }
.meter .lbl { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.05em; color: #cbd5e1; text-shadow: 0 1px 2px #000; }
.bar { position: relative; height: 0.6rem; border-radius: 9999px; background: rgba(2, 6, 23, 0.7); border: 1px solid rgba(148, 163, 184, 0.45); overflow: hidden; }
.fill { position: absolute; inset: 0 auto 0 0; transition: width 0.15s linear; }
.mark { position: absolute; top: 50%; transform: translate(-50%, -50%); font-size: 0.55rem; color: #fde68a; text-shadow: 0 0 2px #000; }
.banner { background: rgba(2, 6, 23, 0.62); border: 1px solid rgba(103, 232, 249, 0.25); color: #e0f2fe; text-shadow: 0 1px 2px #000; }
.banner.crisis { border-color: rgba(248, 113, 113, 0.5); color: #fee2e2; }
.blink { animation: blink 0.8s steps(2, start) infinite; }
@keyframes blink { to { visibility: hidden; } }
.icon { width: 2.4rem; height: 2.4rem; display: flex; align-items: center; justify-content: center; border-radius: 0.4rem; background: rgba(2, 6, 23, 0.55); border: 1px solid rgba(147, 197, 253, 0.3); }
.icon:hover { background: rgba(30, 58, 138, 0.6); }
.gauge { position: relative; width: 1.1rem; height: min(14rem, 38vh); border-radius: 0.5rem; background: linear-gradient(#ffe9b0, #3a7bd5 35%, #061226); border: 1px solid rgba(203, 213, 225, 0.5); }
.gauge .band { position: absolute; left: -0.2rem; right: -0.2rem; background: rgba(52, 211, 153, 0.35); border: 2px solid #34d399; border-radius: 0.3rem; transition: top 0.1s linear, height 0.1s linear; }
.gauge .dot { position: absolute; left: 50%; width: 1.5rem; height: 1.5rem; margin: -0.75rem 0 0 -0.75rem; border-radius: 9999px; background: #6ff2c0; border: 2px solid #fff; box-shadow: 0 0 8px #6ff2c0; }
.warn { box-shadow: inset 0 0 90px 30px rgba(167, 89, 255, 0.7); }
.threat { background: linear-gradient(to top, rgba(255, 80, 20, 0.65), transparent); }
.joy { width: 8.5rem; height: 8.5rem; border-radius: 9999px; background: rgba(15, 23, 42, 0.45); border: 2px solid rgba(147, 197, 253, 0.35); touch-action: none; display: flex; align-items: center; justify-content: center; }
.knob { width: 3.6rem; height: 3.6rem; border-radius: 9999px; background: rgba(147, 197, 253, 0.45); border: 2px solid rgba(219, 234, 254, 0.7); pointer-events: none; }
.act { width: 6rem; height: 6rem; border-radius: 9999px; background: rgba(8, 145, 178, 0.5); border: 2px solid rgba(103, 232, 249, 0.7); color: #ecfeff; font-weight: 600; font-size: 0.85rem; touch-action: none; padding: 0.3rem; line-height: 1.1; }
.act.on { background: rgba(34, 211, 238, 0.75); }
.card { background: rgba(2, 6, 23, 0.94); border: 1px solid rgba(103, 232, 249, 0.35); border-radius: 0.5rem; padding: 1rem; }
.btn { padding: 0.45rem 0.9rem; border-radius: 0.3rem; background: rgba(30, 58, 138, 0.55); border: 1px solid rgba(147, 197, 253, 0.4); color: #dbeafe; font-size: 0.9rem; }
.btn:hover { background: rgba(59, 130, 246, 0.55); }
.btn.primary { background: rgba(8, 145, 178, 0.7); border-color: rgba(103, 232, 249, 0.8); color: #fff; }
</style>
