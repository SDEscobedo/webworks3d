<template>
    <section aria-label="Field Journal" class="text-left">
        <h3 class="text-sm font-semibold text-amber-100 tracking-wide">FIELD JOURNAL <span class="font-normal text-slate-400">&middot; Day {{ day }}</span></h3>
        <div v-for="g in list" :key="g.level" class="mt-1.5">
            <p class="text-[0.68rem] font-mono text-cyan-200/80">{{ g.label }} &middot; {{ g.items.length }} / {{ g.of }}</p>
            <p v-if="!g.items.length" class="text-xs text-slate-500">No entries yet.</p>
            <ul class="mt-1 grid gap-1" :class="compact ? 'sm:grid-cols-2' : ''">
                <li v-for="e in g.items" :key="e.id" class="entry" :class="isNew(e) ? 'new' : ''">
                    <span class="swatch" :style="{ '--c': e.color || '#ccc' }" aria-hidden="true"></span>
                    <div class="min-w-0">
                        <p class="text-xs text-white leading-tight">
                            {{ e.title }}
                            <span class="tag" :class="e.tag">{{ e.tag }}</span>
                            <span class="text-amber-300 whitespace-nowrap"><span v-for="i in 3" :key="i" :class="i <= e.stars ? '' : 'text-slate-600'">&#9733;</span></span>
                        </p>
                        <p v-if="!compact" class="text-[0.68rem] text-slate-300 leading-snug">{{ e.caption }}</p>
                    </div>
                </li>
            </ul>
            <ul v-if="hintsFor(g.level).length" class="mt-1 grid gap-0.5">
                <li v-for="h in hintsFor(g.level)" :key="h.id" class="hint">
                    <span class="q" :style="{ '--c': h.color }" aria-hidden="true">?</span>
                    <span class="text-[0.68rem] text-slate-300"><span class="text-slate-100">{{ h.title }}</span>: {{ h.hint }}</span>
                </li>
            </ul>
        </div>
        <p v-if="note" class="mt-1.5 text-[0.62rem] text-slate-500">{{ note }}</p>
        <p v-else-if="day === 2" class="mt-1.5 text-[0.62rem] text-slate-500">Scenes are stylized and time is compressed: the oxygen rise and the Huronian ice took hundreds of millions of years. Captions describe what is known today.</p>
        <p v-else class="mt-1.5 text-[0.62rem] text-slate-500">Scenes are stylized. Captions describe such life as it is known today; The Clearing shows a hypothesis, not established fact.</p>
    </section>
</template>

<script>
export default {
    name: 'JournalPage',
    props: {
        entries: { type: Array, default: () => [] },
        run: { type: Array, default: () => [] },
        compact: { type: Boolean, default: false },
        day: { type: Number, default: 1 },
        // still to find this run: [{ id, level, title, hint, color }]
        hints: { type: Array, default: () => [] },
        // a day's own journal: { groups: [{ level, label, of }], note }
        groups: { type: Object, default: null },
    },
    computed: {
        // saved entries plus this run's photos (the better of each)
        merged() {
            const m = new Map(this.entries.map((e) => [e.id, e]));
            for (const r of this.run) if (r && r.stars > 0 && (!m.has(r.id) || r.q > m.get(r.id).q)) m.set(r.id, r);
            return [...m.values()];
        },
        note() { return this.groups ? this.groups.note : ''; },
        list() {
            const g = (level, label, of) => ({ level, label, of, items: this.merged.filter((e) => e.level === level).sort((a, b) => (a.time || 0) - (b.time || 0)) });
            if (this.groups) return this.groups.groups.map((q) => g(q.level, q.label, q.of));
            if (this.day === 2) return [g('day2a', 'The Tidal Flats', 10), g('day2b', 'The Blue Sky and the Ice', 6)];
            return [g('day1a', 'Dark Waters', 8), g('day1b', 'The Clearing', 13)];
        },
    },
    methods: {
        hintsFor(level) { const have = new Set(this.merged.map((e) => e.id)); return this.hints.filter((h) => h.level === level && !have.has(h.id)); },
        isNew(e) { return this.run.some((r) => r.id === e.id && r.stars > 0); },
    },
};
</script>

<style scoped>
.entry { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.3rem 0.4rem; border-radius: 0.3rem; background: rgba(30, 41, 59, 0.55); border: 1px solid rgba(148, 163, 184, 0.18); }
.entry.new { border-color: rgba(252, 211, 77, 0.55); }
.swatch { flex: none; width: 1.6rem; height: 1.6rem; border-radius: 9999px; background: radial-gradient(circle at 40% 35%, #fff 0, var(--c) 30%, rgba(0, 0, 0, 0.6) 100%); box-shadow: 0 0 6px var(--c); }
.hint { display: flex; gap: 0.4rem; align-items: center; padding: 0 0.4rem; }
.hint .q { flex: none; width: 1.1rem; height: 1.1rem; border-radius: 9999px; border: 1px dashed var(--c); color: var(--c); font: 700 0.65rem ui-monospace, monospace; display: flex; align-items: center; justify-content: center; }
.tag { font-size: 0.58rem; padding: 0 0.3rem; border-radius: 0.2rem; border: 1px solid rgba(148, 163, 184, 0.5); color: #cbd5e1; text-transform: uppercase; letter-spacing: 0.04em; }
.tag.survivor { border-color: #34d399; color: #a7f3d0; }
.tag.lost { border-color: #f87171; color: #fecaca; }
.tag.hypothesis { border-color: #fbbf24; color: #fde68a; }
</style>
