<template>
    <div class="absolute inset-0 z-40 bg-black text-blue-100 select-none overflow-hidden">
        <div ref="stage" class="absolute inset-0"></div>
        <p v-if="loading" class="absolute inset-0 flex items-center justify-center text-sm font-mono text-cyan-200/80">Preparing the craft&hellip;</p>

        <!-- overlays: heat, hurt, shutter flash -->
        <div v-if="hud.heat != null" class="absolute inset-0 pointer-events-none heat" :style="{ opacity: Math.max(0, hud.heat - 0.35) * 1.4 }"></div>
        <div v-if="hud.ice != null" class="absolute inset-0 pointer-events-none frost" :style="{ opacity: Math.max(0, hud.ice - 0.3) * 1.3 }"></div>
        <div v-if="hud.hurt" class="absolute inset-0 pointer-events-none hurt"></div>
        <div v-if="hud.flash" class="absolute inset-0 pointer-events-none bg-white/70"></div>
        <!-- the time jump: a burst of light, then the new era -->
        <div v-if="extra && extra.jump > 0" class="absolute inset-0 pointer-events-none timejump" :style="{ opacity: Math.min(1, extra.jump * 1.6) }"></div>
        <p v-if="extra && extra.jump > 0.15 && extra.yearsAgo" class="absolute inset-x-0 top-1/3 text-center pointer-events-none timejump-text" :style="{ opacity: Math.min(1, extra.jump * 2) }">{{ extra.yearsAgo }}</p>

        <!-- markers: revealed life, the portal, the break in the clouds -->
        <template v-if="!outcome">
            <div v-for="(m, i) in hud.markers" v-show="!hud.framing || (m.kind === 'sun' && m.edge)" :key="i" class="marker" :class="[m.kind, m.edge ? 'edge' : '']" :style="{ left: m.x + 'px', top: m.y + 'px', '--c': m.color }">
                <span class="dia"></span><span class="lbl">{{ m.kind === 'sun' ? m.label : (m.kind === 'site' && !m.edge ? m.label + ' · ' : '') + m.dist + ' m' }}</span>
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
                    <p class="chips"><span v-for="f in vfFactors" :key="f.k" :class="f.ok ? 'ok' : 'no'">{{ f.ok ? '✓' : '✗' }} {{ f.k }}</span></p>
                </template>
                <p v-else class="text-slate-300">No subject in frame</p>
                <p class="text-slate-400">Release to shoot</p>
            </div>
        </div>

        <!-- panel: level, mission, meters -->
        <div class="absolute top-2 left-2 z-10 pointer-events-none w-[min(17.5rem,calc(100%-7.5rem))] rounded bg-slate-950/60 px-2 py-1.5">
            <p class="text-[0.62rem] sm:text-xs font-mono tracking-widest text-cyan-200/90">DAY {{ level.day }} &middot; {{ actTitle.toUpperCase() }}</p>
            <p class="text-xs sm:text-sm font-semibold leading-tight" :class="phaseClass">{{ phaseLabel }}</p>
            <div class="meter mt-1"><span class="lbl">Hull</span><div class="bar"><div class="fill" :style="{ width: pct(hud.hull), background: hullColor }"></div></div></div>
            <div class="meter mt-1"><span class="lbl">Energy</span><div class="bar"><div class="fill bg-cyan-400" :style="{ width: pct(hud.energy) }"></div></div></div>
            <div v-if="hasLamp" class="meter mt-1"><span class="lbl">Lamp<span v-if="hud.light" class="text-amber-300"> on</span></span><div class="bar"><div class="fill bg-amber-200" :style="{ width: pct(hud.battery) }"></div></div></div>
            <div v-if="hud.ice != null" class="meter mt-1"><span class="lbl">Ice<span v-if="hud.thawing" class="text-amber-300"> thaw</span><span v-else-if="hud.icing > 0.02" class="text-sky-300"> +</span></span><div class="bar"><div class="fill" :style="{ width: pct(hud.ice), background: iceColor }"></div></div></div>
            <div v-if="hud.blue != null && hud.phase === 'oxidation'" class="meter mt-1"><span class="lbl">Sky</span><div class="bar"><div class="fill skyfill" :style="{ width: pct(hud.blue) }"></div></div></div>
            <div v-if="hud.heat != null" class="meter mt-1"><span class="lbl">Heat</span><div class="bar"><div class="fill" :style="{ width: pct(hud.heat), background: heatColor }"></div></div></div>
            <div v-if="gauge" class="meter mt-1"><span class="lbl">{{ gauge.label }}<span v-if="gauge.note" class="text-slate-300"> &middot; {{ gauge.note }}</span></span><div class="bar"><div class="fill" :style="{ width: pct(gauge.value), background: gauge.color }"></div><span v-if="gauge.mark != null" class="gmark" :style="{ left: pct(gauge.mark) }"></span></div></div>
            <div v-if="hud.signal" class="meter mt-1"><span class="lbl">Life<span v-if="hud.signal.warmer" class="text-amber-300"> warmer</span><span v-else-if="hud.signal.colder" class="text-sky-300"> colder</span></span><div class="bar"><div class="fill signal" :style="{ width: pct(hud.signal.k) }"></div></div></div>
            <p class="mt-1 text-[0.68rem] sm:text-xs font-mono text-slate-200">
                <span title="Crafts left">Crafts <span v-for="i in (hud.maxCrafts || 3)" :key="i" :class="i <= hud.crafts ? 'text-cyan-300' : 'text-slate-600'">&#9650;</span></span> &middot;
                Journal {{ hud.entries }}<span v-if="hud.species">/{{ hud.species }}</span><span v-if="hud.remaining > 0" class="text-slate-400"> &middot; {{ hud.remaining }} more to go</span>
                <span v-if="extra && extra.timeLeft != null" :class="extra.timeLeft < 30 ? 'text-red-300' : 'text-slate-300'"> &middot; {{ clock(extra.timeLeft) }}</span>
                <span v-if="hud.heat != null" class="ml-1" :class="hud.wet ? 'text-cyan-300' : hud.shade ? 'text-emerald-300' : 'text-amber-300'">&middot; {{ hud.wet ? 'cooling in water' : hud.shade ? 'in shade' : 'in sun' }}</span>
            </p>
        </div>

        <!-- the craft destroyed -->
        <div v-if="hud.dead && !outcome" class="absolute inset-0 z-20 pointer-events-none flex flex-col items-center justify-center destroyed" role="alert">
            <p class="big">CRAFT DESTROYED</p>
            <p class="sub">{{ hud.dead.water ? 'It hit the sea too hard.' : 'It hit the ground too hard.' }}</p>
            <p class="sub mt-2">
                <template v-if="hud.dead.last">No crafts left.</template>
                <template v-else>Crafts left: {{ hud.dead.left }} &middot; rewarping a new craft&hellip;</template>
            </p>
        </div>

        <!-- flight instruments: attitude, altitude, throttle; radar -->
        <div v-if="!outcome && !loading" class="instr absolute z-10 pointer-events-none" :class="isTouch ? 'touch' : 'desk'">
            <div class="adi" :title="'Pitch ' + deg(hud.pitch) + '°'">
                <div class="horizon" :style="{ transform: `rotate(${-(hud.bank || 0) * 57.3}deg) translateY(${(hud.pitch || 0) * 46}px)` }"><div class="sky"></div><div class="ground"></div></div>
                <span class="wings"></span>
                <span class="pitchlbl">{{ deg(hud.pitch) > 0 ? '+' : '' }}{{ deg(hud.pitch) }}°</span>
            </div>
            <div class="radar" aria-hidden="true">
                <span class="ring"></span><span v-if="hud.radar && hud.radar.ping >= 0 && hud.radar.ping < 1" class="pulse" :style="{ width: hud.radar.ping * 100 + '%', height: hud.radar.ping * 100 + '%' }"></span>
                <span v-for="(q, i) in (hud.storms || [])" :key="'s' + i" class="storm" :class="q.stage" :style="{ left: 50 + q.x * 46 + '%', top: 50 + q.y * 46 + '%', width: q.r * 92 + '%', height: q.r * 92 + '%', opacity: 0.25 + 0.6 * q.k }"></span>
                <span class="me"></span>
                <span v-for="(b, i) in (hud.radar ? hud.radar.blips : [])" :key="i" class="blip" :style="{ left: 50 + b.x * 46 + '%', top: 50 + b.y * 46 + '%', opacity: b.a, '--c': b.color }"></span>
            </div>
            <div class="readout font-mono">
                <p><span class="k">ALT</span> {{ hud.altitude }} m</p>
                <p><span class="k">GND</span> <span :class="hud.clearance < 6 ? 'text-red-300' : ''">{{ hud.clearance }}</span> m</p>
                <p><span class="k">SPD</span> {{ hud.speed }} <span class="k">THR</span> {{ Math.round((hud.throttle || 0) * 100) }}%</p>
                <p v-if="hud.climbHold" class="text-emerald-300">CLIMB HOLD</p>
            </div>
        </div>
        <div v-if="tutorialText && !outcome && !paused && !hud.framing" class="tutor absolute left-1/2 -translate-x-1/2 z-10 pointer-events-none text-center" :class="isTouch ? 'bottom-[19rem]' : 'bottom-24'">
            <p class="step">{{ tutorialStep }}</p>
            <p class="text-sm sm:text-base">{{ tutorialText }}</p>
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
        <!-- mission counter: photos for the objective, one slot each -->
        <div v-if="hud.objective && !outcome" class="counter absolute left-1/2 -translate-x-1/2 top-[9.5rem] sm:top-2 z-10 pointer-events-none" :class="hud.objective.state">
            <template v-if="hud.objective.state === 'portal'">
                <p class="ctitle portal">&#9673; Portal open &rarr; follow the portal marker<span v-if="hud.objective.dist"> &middot; {{ hud.objective.dist }} m</span></p>
            </template>
            <template v-else>
                <p class="ctitle">{{ hud.objective.title }} <b>{{ hud.objective.have }} / {{ hud.objective.need }}</b></p>
            </template>
            <div class="slots">
                <span v-for="i in hud.objective.need" :key="i + ':' + (hud.objective.slots[i - 1] ? hud.objective.slots[i - 1].id : '')" class="slot" :class="hud.objective.slots[i - 1] ? 'full' : ''" :style="hud.objective.slots[i - 1] ? { '--c': hud.objective.slots[i - 1].color } : {}" :title="hud.objective.slots[i - 1] ? hud.objective.slots[i - 1].title : 'Still needed'">
                    <template v-if="hud.objective.slots[i - 1]"><span class="dot"></span><span class="st"><span v-for="k in 3" :key="k" :class="k <= hud.objective.slots[i - 1].stars ? 'on' : ''">&#9733;</span></span></template>
                    <template v-else>?</template>
                </span>
                <span class="jr">Journal {{ hud.objective.total }}/{{ hud.objective.of }}</span>
            </div>
        </div>
        <p class="absolute left-1/2 -translate-x-1/2 top-[13.9rem] sm:top-[5.5rem] z-10 pointer-events-none w-[94%] sm:w-[32rem] text-center text-[0.7rem] sm:text-[0.8rem] leading-snug rounded px-2 py-1 banner" aria-live="polite">{{ hud.caption }}</p>
        <!-- a photo recorded: the snapshot flies into the counter; a banner -->
        <div v-if="photo && photo.img" :key="'p' + photo.n" class="polaroid absolute z-30 pointer-events-none"><img :src="photo.img" alt=""><p>{{ photo.title }}</p></div>
        <div v-if="photo && (photo.kind === 'new' || photo.kind === 'better')" :key="'b' + photo.n" class="recorded absolute left-1/2 -translate-x-1/2 z-30 pointer-events-none text-center" role="status">
            <p class="head">{{ photoHead }}</p>
            <p class="name">{{ photo.title }} <span class="stars"><span v-for="k in 3" :key="k" :class="k <= photo.stars ? 'on' : ''">&#9733;</span></span></p>
        </div>
        <p v-if="photo && (photo.kind === 'fail' || photo.kind === 'dup')" :key="'f' + photo.n" class="nogood absolute left-1/2 -translate-x-1/2 z-30 pointer-events-none text-center" role="status">{{ failText }}</p>
        <div class="absolute left-1/2 -translate-x-1/2 top-[17.2rem] sm:top-[8.8rem] z-10 pointer-events-none flex flex-col items-center gap-1 w-[92%] sm:w-auto">
            <p v-if="hud.disturb" class="toast bad">Observe, don't change: you disturbed life (&minus;120)</p>
            <p v-if="hud.gust" class="toast warn">{{ hud.ice != null ? 'Ice wind coming off the ice' : 'Gust coming' }}</p>
            <p v-if="hud.burst" class="toast bad">Downburst: get out sideways</p>
            <p v-else-if="hud.inStorm === 'mature'" class="toast warn">Inside a thunderstorm: lightning and turbulence</p>
            <p v-if="hud.stall" class="toast bad">Stall: the air is thin, nose down for speed</p>
            <p v-if="hud.ice != null && hud.ice > 0.7 && !hud.thawing" class="toast bad">Icing up: fly into warm steam to thaw</p>
            <p v-if="hud.thawing" class="toast ok">Thawing in the warm {{ hud.thawing === 'volcano' ? 'plume' : 'steam' }}</p>
            <p v-if="hud.inSnow" class="toast warn">Snow squall: the craft ices fast here</p>
            <p v-for="(t, i) in (extra ? extra.toasts : [])" :key="'x' + i" class="toast" :class="t.kind">{{ t.text }}</p>
            <p v-if="hud.grace" class="toast ok">New craft: a few seconds of grace</p>
            <p v-if="hud.high > 0" class="toast warn">{{ level.id === 'day2' ? 'Ultraviolet up here: little ozone yet. Take your photos, then descend.' : 'High haze: debris and lightning find you up here. Descend.' }}</p>
            <p v-if="hud.overLand && hud.clearance < 5 && hud.speed > 12 && !hud.dead" class="toast warn">Terrain: pull up</p>
            <p v-if="hud.heat != null && hud.heat > 0.8" class="toast bad">Overheating: find cloud shadow or dip into the water</p>
        </div>

        <!-- touch controls -->
        <template v-if="isTouch && !paused && !outcome && !loading">
            <div ref="joy" class="joy absolute left-3 bottom-5 z-20" @pointerdown.prevent="joyDown" @pointermove.prevent="joyMove" @pointerup="joyUp" @pointercancel="joyUp">
                <span class="jl up">climb</span><span class="jl dn">dive</span>
                <div class="knob" :style="{ transform: `translate(${joy.x * 34}px, ${-joy.y * 34}px)` }"></div>
            </div>
            <div class="absolute right-3 bottom-5 z-20 flex items-end gap-2">
                <div class="flex flex-col gap-2 items-center">
                    <button v-if="hasClimb" class="sm" :class="hud.climbHold ? 'on' : ''" aria-label="Climb hold: a steady climb until you push down" @pointerdown.prevent="tap('climb')">Climb</button>
                    <button v-else class="sm" :class="hud.light ? 'on' : ''" aria-label="Searchlight" @pointerdown.prevent="tap('light')">Lamp</button>
                    <button class="sm" :class="hud.sonarReady ? '' : 'dim'" aria-label="Sonar" @pointerdown.prevent="tap('sonar')">Sonar</button>
                    <button class="mid" :class="[btn.boost ? 'on' : '', hud.boostReady ? '' : 'dim']" @pointerdown.prevent="press('boost', true)" @pointerup="press('boost', false)" @pointercancel="press('boost', false)" @pointerleave="press('boost', false)">Boost</button>
                </div>
                <div class="flex flex-col gap-2 items-center">
                    <button class="sm" :class="btn.faster ? 'on' : ''" aria-label="Faster (throttle up)" @pointerdown.prevent="press('faster', true)" @pointerup="press('faster', false)" @pointercancel="press('faster', false)" @pointerleave="press('faster', false)">Fast</button>
                    <button class="sm" :class="btn.slower ? 'on' : ''" aria-label="Slower (throttle down)" @pointerdown.prevent="press('slower', true)" @pointerup="press('slower', false)" @pointercancel="press('slower', false)" @pointerleave="press('slower', false)">Slow</button>
                    <button class="cam" :class="btn.camera ? 'on' : ''" aria-label="Camera: hold to frame, release to shoot" @pointerdown.prevent="press('camera', true)" @pointerup="press('camera', false)" @pointercancel="press('camera', false)" @pointerleave="press('camera', false)">
                        <svg class="w-8 fill-white mx-auto" viewBox="0 0 24 24"><path d="M9 3L7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"/></svg>
                    </button>
                </div>
            </div>
        </template>
        <p v-if="!isTouch && !paused && !outcome" class="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none text-[0.68rem] font-mono text-blue-200/70 whitespace-nowrap">
            <template v-if="hud.mouse">Mouse: fly toward the pointer, hold click: camera &middot; </template>W/S nose up/down &middot; A/D turn &middot; R/F or wheel: throttle &middot; hold Space: camera &middot; Shift boost &middot; C sonar &middot; {{ hasClimb ? 'V climb hold' : 'L lamp' }} &middot; G mouse {{ hud.mouse ? 'off' : 'on' }} &middot; Esc pause
        </p>

        <!-- pause menu -->
        <div v-if="paused && !outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/60" role="dialog" aria-label="Paused">
            <div v-if="!showJournal" class="card w-[min(20rem,90%)] text-center">
                <h2 class="text-lg font-semibold text-white">Paused</h2>
                <p class="mt-1 text-xs text-slate-400">Day {{ level.day }} &middot; {{ level.title }}</p>
                <div class="mt-3 flex flex-col gap-2">
                    <button class="btn primary" @click.stop="resume">Resume</button>
                    <button class="btn" @click.stop="showJournal = true">Field Journal</button>
                    <button class="btn" @click.stop="$emit('retry')">Retry</button>
                    <button class="btn" @click.stop="$emit('exit')">Back to the map</button>
                    <button class="btn" @click.stop="$emit('toggle-mute')">Sound: {{ muted ? 'off' : 'on' }}</button>
                </div>
            </div>
            <div v-else class="card w-[min(30rem,94%)] max-h-[90%] overflow-y-auto">
                <journal-page :day="level.day" :groups="journalGroups" :entries="journalEntries" :run="runEntries" :hints="hints" />
                <div class="mt-3 text-center"><button class="btn primary" @click.stop="showJournal = false">Back</button></div>
            </div>
        </div>

        <!-- outcome -->
        <div v-if="outcome" class="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-2" role="dialog" aria-label="Outcome">
            <div class="card w-[min(30rem,96%)] max-h-full overflow-y-auto">
                <div class="text-center">
                    <p class="text-[0.65rem] font-mono tracking-widest text-cyan-200/90">DAY {{ level.day }} &middot; {{ level.title.toUpperCase() }}</p>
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
                <journal-page :day="level.day" :groups="journalGroups" class="mt-2" :entries="journalEntries" :run="runEntries" compact />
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
            joy: { x: 0, y: 0 }, btn: { camera: false, boost: false, faster: false, slower: false },
            journalEntries: [], runEntries: [], hints: [], photo: null,
            hud: { phase: '', caption: '', hull: 1, energy: 1, battery: 1, light: false, heat: null, entries: 0, species: 0, framing: false, focus: 0, markers: [], preview: null, result: null },
        };
    },
    computed: {
        extra() { return this.hud.extra || null; },
        gauge() { return this.extra && this.extra.gauge; },
        journalGroups() { return (this.level.ui && this.level.ui.journal) || null; },
        hasLamp() { return !(this.level.controls && this.level.controls.lamp === false); },
        hasClimb() { return !!(this.level.controls && this.level.controls.climbHold); },
        iceColor() { const v = this.hud.ice || 0; return v > 0.7 ? '#f87171' : v > 0.4 ? '#7dd3fc' : '#e0f2fe'; },
        phaseLabel() {
            const p = this.hud.phase;
            if (this.extra && !this.outcome) return this.extra.phaseLabel;
            if (this.level.id === 'day2') return { flats: 'Photograph the oxygen makers', oxidation: 'The Great Oxidation Event', climb: 'Climb above the storms', freeze: 'The Huronian ice closes in', portal: 'Reach the time portal' }[p] || (this.outcome ? (this.outcome.success ? 'Complete' : 'Failed') : '');
            return { explore: 'Find and photograph vent life', clearing: 'The Great Clearing', portal: 'Reach the time portal', light: 'Life meets the light', crisis: 'Adaptation crisis (hypothesis)', sun: 'Climb to the Sun' }[p] || (this.outcome ? (this.outcome.success ? 'Complete' : 'Failed') : '');
        },
        // the part of the day the player is in
        actTitle() {
            if (this.extra) return this.extra.actTitle || this.level.title;
            if (this.level.id === 'day2') return { flats: 'The Tidal Flats', oxidation: 'The Tidal Flats', climb: 'The Blue Sky', freeze: 'The Ice', portal: 'The Ice' }[this.hud.phase] || this.level.title;
            return { explore: 'Dark Waters', clearing: 'The Great Clearing', light: 'The Clearing', crisis: 'The Clearing', sun: 'The Clearing', portal: 'The Clearing' }[this.hud.phase] || this.level.title;
        },
        phaseClass() { return { oxidation: 'text-sky-300', climb: 'text-sky-200', freeze: 'text-blue-100', clearing: 'text-amber-200', portal: 'text-cyan-200', crisis: 'text-red-300', sun: 'text-amber-200' }[this.hud.phase] || 'text-emerald-200'; },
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
            if (p.light < 0.9) return this.hasLamp ? 'Too dark: use the lamp' : 'Too dark: wait for the storm to pass';
            return 'Good shot';
        },
        tutorialStep() {
            const steps = ['fly', 'sonar', 'lamp', 'frame', 'shoot'].filter((k) => k !== 'lamp' || this.hasLamp);
            const i = steps.indexOf(this.hud.tutorial);
            return i < 0 ? '' : `Field training ${i + 1}/${steps.length}`;
        },
        tutorialText() {
            const t = this.hud.tutorial, touch = this.isTouch, mouse = this.hud.mouse;
            if (!t) return '';
            return {
                fly: touch ? 'Fly to the glowing column ahead: stick up = climb, down = dive, sideways = turn.'
                    : mouse ? 'Fly to the glowing column ahead: move the mouse to steer (up = climb, down = dive), or W/S and A/D.'
                        : 'Fly to the glowing column ahead: W/S nose up and down, A/D turn.',
                sonar: touch ? 'Tap Sonar: it shows where unrecorded life is, on the radar and the screen edges.' : 'Press C for a sonar ping: it shows where unrecorded life is, on the radar and the screen edges.',
                lamp: touch ? 'Tap Lamp: photos in the dark need light.' : 'Press L for the searchlight: photos in the dark need light.',
                frame: touch ? 'Hold the camera button over the life until the focus ring turns green.' : (mouse ? 'Hold the mouse button or Space over the life until the focus ring turns green.' : 'Hold Space over the life until the focus ring turns green.'),
                shoot: touch ? 'Release to take the photo.' : 'Release to take the photo.',
            }[t] || '';
        },
        vfFactors() {
            const p = this.hud.preview && this.hud.preview.parts;
            if (!p || p.inFrame === 0) return [];
            return [
                { k: 'focus', ok: this.hud.focus >= 1 }, { k: 'distance', ok: p.dist >= 0.8 }, { k: 'angle', ok: p.angle >= 0.8 },
                { k: 'centre', ok: p.centre >= 0.8 }, { k: 'steady', ok: p.steady >= 0.85 }, { k: 'light', ok: p.light >= 0.9 },
            ];
        },
        photoHead() {
            const ph = this.photo;
            if (!ph) return '';
            if (ph.id === 'sun') return 'THE SUN, FIRST LIGHT';
            if (ph.id === 'sky-blue' && ph.kind === 'new') return 'THE FIRST BLUE SKY';
            if (ph.kind === 'better') return 'BETTER PHOTO';
            return ph.tag === 'stylized' ? 'NEW SPECIES RECORDED' : 'NEW JOURNAL RECORD';
        },
        failText() {
            const ph = this.photo;
            if (!ph) return '';
            const why = {
                empty: 'No life in frame: turn until the subject is inside the frame',
                'sun-turn': 'No Sun in frame: turn toward the Sun',
                'sun-climb': 'Under the clouds: climb through the break first',
                focus: 'Out of focus: hold until the ring turns green',
                'dist-near': 'Too close: back off a little',
                'dist-far': 'Too far: get closer',
                centre: 'Off-centre: put the subject in the middle',
                angle: 'Flat angle: look down on it from higher',
                steady: 'Shaky: hold the craft steady',
                light: this.hasLamp ? 'Too dark: turn on the lamp (L)' : 'Too dark: wait for the storm shadow to pass',
                'pearls-shade': 'No pearls in storm shade: they show only in sunlight, wait for the storm to pass',
                'refuge-wait': 'Not open water yet: the last open water shows once the ice closes in',
                'glacier-wait': 'No glacier yet: it reaches the sea a little into the freeze',
                'sky-climb': 'Too low: climb above the storms first',
                'sky-turn': 'No sky subject in frame: follow the markers (blue sky up high, haze band, the layers below)',
            };
            if (ph.kind === 'dup') {
                const st = '★'.repeat(ph.had) + '☆'.repeat(3 - ph.had);
                const hint = ph.had >= 3 ? 'nothing more to gain here' : (why[ph.why] || (ph.why && ph.why.includes(' ') ? ph.why : '') || 'this photo was not better').replace(/^[^:]*: /, '') + ' for more stars';
                return `Already recorded ${st} (${ph.title}): ${hint}`;
            }
            // a level's own reason, already in words
            return why[ph.why] || (ph.why && ph.why.includes(' ') ? ph.why : 'Not usable');
        },
        resultTitle() { return this.hud.result ? this.hud.result.title : ''; },
        starHint() {
            if (!this.outcome) return '';
            if (!this.outcome.success) return 'Keep the hull up: watch the warning glows and markers.';
            const ui = this.level.ui || {};
            if (this.outcome.stars < 3 && ui.stars) return this.outcome.stars < 2 ? ui.stars[0] : ui.stars[1];
            if (this.outcome.stars < 3 && this.level.id === 'day2') return this.outcome.stars < 2 ? 'For 2 stars: 11 or more journal entries with a mean of 2 stars.' : 'For 3 stars: 13 or more entries with a mean of 2.4 stars, 40% hull left, nothing disturbed.';
            if (this.outcome.stars < 3) return 'More stars: more journal entries with sharp, close, centred photos; for 3, keep the hull up and disturb nothing.';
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
            onPhoto: (ph) => this.onPhoto(ph),
        }));
        this.loading = false;
    },
    beforeUnmount() {
        this.gone = true;
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('blur', this.onBlur);
        document.removeEventListener('visibilitychange', this.onVisibility);
        clearTimeout(this.photoTimer);
        if (this.runner) { this.runner.dispose(); this.runner = null; }
    },
    methods: {
        clock: (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
        pct: (x) => (Math.max(0, Math.min(1, x || 0)) * 100).toFixed(1) + '%',
        deg: (r) => Math.round((r || 0) * 57.3),
        pause() {
            if (this.runner && !this.outcome) {
                this.runner.pause(); this.paused = true;
                this.joy = { x: 0, y: 0 };
                for (const k in this.btn) this.btn[k] = false;
                this.runEntries = this.runner.sim.entries.map((e) => ({ ...e }));
                this.hints = (this.runner.sim.allSites || this.runner.sim.sites).filter((q) => q.hint).map((q) => ({ id: q.id, level: q.level || this.level.id, title: q.title, hint: q.hint, color: q.color }));
                this.journalEntries = Object.values(loadJournal().entries);
            }
        },
        resume() { if (this.runner) { this.runner.show(); this.runner.resume(); this.paused = false; this.showJournal = false; } },
        onPhoto(ph) {
            this.photoN = (this.photoN || 0) + 1;
            this.photo = { ...ph, n: this.photoN };
            clearTimeout(this.photoTimer);
            this.photoTimer = setTimeout(() => { this.photo = null; }, ph.kind === 'new' || ph.kind === 'better' ? 2600 : 2400);
        },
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
            if (e.repeat && (e.code === 'KeyC' || e.code === 'KeyL' || e.code === 'KeyV')) { e.preventDefault(); return; }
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
.gmark { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 3px #000; }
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
.frost { box-shadow: inset 0 0 140px 50px rgba(220, 240, 255, 0.75); background: radial-gradient(ellipse at center, transparent 55%, rgba(225, 240, 255, 0.35) 100%); }
.fill.skyfill { background: linear-gradient(90deg, #d2b27a, #3f78c8); }
.radar .storm { position: absolute; transform: translate(-50%, -50%); border-radius: 9999px; background: radial-gradient(circle, rgba(148, 163, 184, 0.75), rgba(148, 163, 184, 0.15) 70%, transparent); }
.radar .storm.mature { background: radial-gradient(circle, rgba(250, 204, 21, 0.75), rgba(248, 113, 113, 0.35) 60%, transparent); }
.hurt { box-shadow: inset 0 0 110px 40px rgba(255, 40, 30, 0.55); }
.timejump { background: radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.95), rgba(127, 246, 255, 0.75) 35%, rgba(30, 64, 175, 0.45) 75%); }
.timejump-text { font-family: ui-monospace, monospace; font-size: 1.1rem; letter-spacing: 0.25em; color: #0f172a; text-transform: uppercase; }
.marker { position: absolute; transform: translate(-50%, -50%); pointer-events: none; display: flex; flex-direction: column; align-items: center; transition: left 0.08s linear, top 0.08s linear; }
.marker .dia { width: 0.8rem; height: 0.8rem; transform: rotate(45deg); border: 2px solid var(--c); box-shadow: 0 0 8px var(--c); background: rgba(2, 6, 23, 0.35); }
.marker.portal .dia, .marker.sun .dia { width: 1.1rem; height: 1.1rem; border-radius: 9999px; transform: none; }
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
.counter { background: rgba(2, 6, 23, 0.72); border: 1px solid rgba(252, 211, 77, 0.45); border-radius: 0.45rem; padding: 0.25rem 0.6rem 0.35rem; text-align: center; max-width: 94vw; }
.counter.portal { border-color: rgba(103, 232, 249, 0.85); box-shadow: 0 0 14px rgba(34, 211, 238, 0.45); animation: glowp 1.2s ease-in-out infinite alternate; }
@keyframes glowp { from { box-shadow: 0 0 6px rgba(34, 211, 238, 0.3); } to { box-shadow: 0 0 20px rgba(34, 211, 238, 0.75); } }
.ctitle { font-size: 0.78rem; color: #fef3c7; text-shadow: 0 1px 2px #000; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ctitle b { color: #fde68a; font-size: 0.95rem; margin-left: 0.2rem; }
.ctitle.portal { color: #a5f3fc; font-weight: 700; font-size: 0.85rem; }
.slots { display: flex; gap: 0.3rem; justify-content: center; align-items: center; margin-top: 0.2rem; }
.slot { width: 2.2rem; height: 2.2rem; border-radius: 0.35rem; border: 1.5px dashed rgba(148, 163, 184, 0.55); color: rgba(148, 163, 184, 0.7); font: 600 0.8rem ui-monospace, monospace; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.slot.full { border: 1.5px solid var(--c); background: rgba(15, 23, 42, 0.85); box-shadow: 0 0 8px var(--c); animation: pop 0.45s cubic-bezier(0.2, 1.6, 0.4, 1); }
@keyframes pop { 0% { transform: scale(0.4); } 100% { transform: scale(1); } }
.slot .dot { width: 0.85rem; height: 0.85rem; border-radius: 9999px; background: radial-gradient(circle at 40% 35%, #fff 0, var(--c) 35%, rgba(0,0,0,0.6) 100%); }
.slot .st { font-size: 0.58rem; letter-spacing: -0.02em; color: #475569; line-height: 1; margin-top: 0.12rem; }
.slot .st .on, .recorded .stars .on { color: #fcd34d; }
.jr { margin-left: 0.3rem; font: 0.66rem ui-monospace, monospace; color: #cbd5e1; white-space: nowrap; }
.instr.touch ~ .counter .slot { width: 1.9rem; height: 1.9rem; }
.polaroid { left: 50%; top: 42%; width: 10.5rem; background: #f8fafc; padding: 0.35rem 0.35rem 0.2rem; border-radius: 0.15rem; box-shadow: 0 8px 24px rgba(0,0,0,0.7); animation: fly 2.2s ease-in forwards; }
.polaroid img { width: 100%; display: block; }
.polaroid p { font: 600 0.62rem ui-monospace, monospace; color: #0f172a; text-align: center; margin-top: 0.15rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@keyframes fly { 0% { transform: translate(-50%, -50%) scale(0.6) rotate(-10deg); opacity: 0; } 12% { transform: translate(-50%, -50%) scale(1.08) rotate(-4deg); opacity: 1; } 55% { transform: translate(-50%, -50%) scale(1) rotate(-3deg); opacity: 1; } 100% { transform: translate(-50%, -38vh) scale(0.18) rotate(0deg); opacity: 0.2; } }
.recorded { top: 62%; animation: rise 2.6s ease-out forwards; }
.recorded .head { font: 800 clamp(1rem, 4.6vw, 1.7rem) ui-monospace, monospace; letter-spacing: 0.1em; color: #bbf7d0; text-shadow: 0 0 14px rgba(52, 211, 153, 0.9), 0 2px 3px #000; }
.recorded .name { font-size: 1rem; color: #fff; text-shadow: 0 1px 3px #000; }
.recorded .stars { font-size: 1.2rem; color: #475569; }
@keyframes rise { 0% { opacity: 0; transform: translate(-50%, 12px) scale(0.9); } 10% { opacity: 1; transform: translate(-50%, 0) scale(1.05); } 80% { opacity: 1; transform: translate(-50%, 0) scale(1); } 100% { opacity: 0; } }
.nogood { top: 64%; max-width: 92vw; font-size: 0.85rem; color: #fee2e2; background: rgba(69, 10, 10, 0.7); border: 1px solid rgba(248, 113, 113, 0.7); border-radius: 0.35rem; padding: 0.25rem 0.7rem; text-shadow: 0 1px 2px #000; animation: rise 2.4s ease-out forwards; }
@media (max-width: 640px) { .recorded { top: 46%; } .nogood { top: 41%; } }
.chips { display: flex; gap: 0.25rem; justify-content: center; flex-wrap: wrap; margin-top: 0.2rem; }
.chips span { font-size: 0.6rem; padding: 0 0.3rem; border-radius: 0.2rem; border: 1px solid; }
.chips .ok { color: #bbf7d0; border-color: rgba(52, 211, 153, 0.6); }
.chips .no { color: #fecaca; border-color: rgba(248, 113, 113, 0.8); background: rgba(127, 29, 29, 0.4); }
.destroyed { background: radial-gradient(ellipse at center, rgba(60, 0, 0, 0.15), rgba(30, 0, 0, 0.55)); }
.destroyed .big { font: 800 clamp(1.6rem, 7vw, 3.4rem) ui-monospace, monospace; letter-spacing: 0.12em; color: #fecaca; text-shadow: 0 0 18px rgba(255, 60, 30, 0.9), 0 2px 3px #000; }
.destroyed .sub { font-size: 0.95rem; color: #fee2e2; text-shadow: 0 1px 3px #000; }
.fill.signal { background: linear-gradient(90deg, #38bdf8, #fbbf24); }
.instr { display: flex; gap: 0.4rem; align-items: flex-end; }
.instr.desk { left: 0.6rem; bottom: 1.9rem; }
.instr.touch { left: 0.5rem; bottom: 14.2rem; gap: 0.3rem; }
.adi { position: relative; width: 4.6rem; height: 4.6rem; border-radius: 9999px; overflow: hidden; border: 2px solid rgba(148, 163, 184, 0.7); background: #0b1220; box-shadow: 0 0 6px #000; }
.instr.touch .adi, .instr.touch .radar { width: 3.6rem; height: 3.6rem; }
.adi .horizon { position: absolute; left: -50%; top: -50%; width: 200%; height: 200%; }
.adi .sky { height: 50%; background: linear-gradient(#1e3a5f, #3b6e9e); }
.adi .ground { height: 50%; background: linear-gradient(#6b4423, #3a2414); border-top: 2px solid #f8fafc; }
.adi .wings { position: absolute; left: 18%; right: 18%; top: 50%; height: 3px; margin-top: -1.5px; background: #fbbf24; box-shadow: 0 0 3px #000; }
.adi .wings::after { content: ''; position: absolute; left: 50%; top: -3px; width: 7px; height: 7px; margin-left: -3.5px; border-radius: 9999px; background: #fbbf24; }
.adi .pitchlbl { position: absolute; left: 0; right: 0; bottom: 0.1rem; text-align: center; font: 600 0.55rem ui-monospace, monospace; color: #fff; text-shadow: 0 1px 2px #000; }
.radar { position: relative; width: 4.6rem; height: 4.6rem; border-radius: 9999px; background: radial-gradient(circle, rgba(8, 47, 73, 0.75), rgba(2, 6, 23, 0.85)); border: 2px solid rgba(103, 232, 249, 0.45); overflow: hidden; }
.radar .ring { position: absolute; inset: 25%; border-radius: 9999px; border: 1px solid rgba(103, 232, 249, 0.25); }
.radar .pulse { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); border-radius: 9999px; border: 2px solid rgba(103, 232, 249, 0.8); }
.radar .me { position: absolute; left: 50%; top: 50%; width: 0; height: 0; margin: -5px 0 0 -4px; border-left: 4px solid transparent; border-right: 4px solid transparent; border-bottom: 9px solid #e0f2fe; }
.radar .blip { position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 9999px; background: var(--c); box-shadow: 0 0 6px var(--c); }
.readout { font-size: 0.62rem; line-height: 1.25; color: #e2e8f0; text-shadow: 0 1px 2px #000; background: rgba(2, 6, 23, 0.55); border-radius: 0.3rem; padding: 0.15rem 0.35rem; }
.instr.touch .readout { font-size: 0.56rem; }
.readout .k { color: #7dd3fc; }
.tutor { width: min(30rem, 92%); background: rgba(2, 6, 23, 0.72); border: 1px solid rgba(252, 211, 77, 0.6); border-radius: 0.4rem; padding: 0.35rem 0.7rem; color: #fef9c3; text-shadow: 0 1px 2px #000; }
.tutor .step { font: 600 0.6rem ui-monospace, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #fcd34d; }
.jl { position: absolute; font: 600 0.55rem ui-monospace, monospace; color: rgba(219, 234, 254, 0.7); pointer-events: none; }
.jl.up { top: 0.25rem; } .jl.dn { bottom: 0.25rem; }
.card { background: rgba(2, 6, 23, 0.94); border: 1px solid rgba(103, 232, 249, 0.35); border-radius: 0.5rem; padding: 1rem; }
.btn { padding: 0.45rem 0.9rem; border-radius: 0.3rem; background: rgba(30, 58, 138, 0.55); border: 1px solid rgba(147, 197, 253, 0.4); color: #dbeafe; font-size: 0.9rem; }
.btn:hover { background: rgba(59, 130, 246, 0.55); }
.btn.primary { background: rgba(8, 145, 178, 0.7); border-color: rgba(103, 232, 249, 0.8); color: #fff; }
</style>
