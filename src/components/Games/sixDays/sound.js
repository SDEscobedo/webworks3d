// Six Days: synthesized sound (Web Audio API, no audio files).
// Same pattern as the other games: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then. Only short, soft cues: a low sine swell when an
// extinction passes, a faint chime at each day, a click on Play/Pause, and
// the survival levels' cues (eat, dash, hit, warnings, impact...). There is
// no continuous sound; stopAll() fades out whatever cue is still ringing
// (pause, end of timeline, mute, hidden tab). Sources started and ended are
// counted for the tests.

const MUTE_KEY = 'webworks3d.sixDays.muted';
const MASTER_LEVEL = 0.22;
const MAX_VOICES = 10;
const FADE = 0.15; // seconds

function readMuted() {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
}
function writeMuted(v) {
    try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch (e) { /* storage unavailable */ }
}

export function createSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let master = null;
    let muted = readMuted();
    let voices = 0;
    let started = 0, ended = 0;
    let noiseBuf = null;
    const live = new Map(); // source -> its gain

    function unlock() {
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = muted ? 0 : MASTER_LEVEL;
            master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    }

    const ready = () => ctx && ctx.state === 'running' && !muted;

    // play a source through an envelope; `extra` nodes sit between them
    function play(src, { dur, peak, attack = 0.01, delay = 0, filter = null }) {
        const t = ctx.currentTime + delay;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
        if (filter) { src.connect(filter); filter.connect(g); } else src.connect(g);
        g.connect(master);
        voices++;
        started++;
        live.set(src, g);
        src.onended = () => {
            live.delete(src);
            voices--;
            ended++;
            try { src.disconnect(); g.disconnect(); if (filter) filter.disconnect(); } catch (e) { /* ignore */ }
        };
        src.start(t);
        src.stop(t + attack + dur + 0.02);
    }

    function tone({ type = 'sine', f0, f1 = f0, dur, peak, attack = 0.01, delay = 0 }) {
        if (!ready() || voices >= MAX_VOICES) return;
        const osc = ctx.createOscillator();
        osc.type = type;
        const t = ctx.currentTime + delay;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        play(osc, { dur, peak, attack, delay });
    }

    // filtered noise: splashes, rumbles
    function noise({ dur, peak, freq = 800, q = 0.7, attack = 0.01, delay = 0, type = 'lowpass' }) {
        if (!ready() || voices >= MAX_VOICES) return;
        if (!noiseBuf) {
            noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        play(src, { dur, peak, attack, delay, filter: f });
    }

    // fade out and stop every cue still sounding
    function stopAll() {
        if (!ctx) return;
        const t = ctx.currentTime;
        for (const [osc, g] of live) {
            try {
                g.gain.cancelScheduledValues(t);
                g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), t);
                g.gain.linearRampToValueAtTime(0, t + FADE);
                osc.stop(t + FADE + 0.01);
            } catch (e) { /* already stopped */ }
        }
    }

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (muted) stopAll();
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.03);
        },
        stopAll,
        extinction() { tone({ type: 'sine', f0: 70, f1: 42, dur: 1.4, peak: 0.25, attack: 0.03 }); },
        day() { tone({ type: 'sine', f0: 660, dur: 0.9, peak: 0.05, attack: 0.02 }); tone({ type: 'sine', f0: 990, dur: 0.7, peak: 0.025, attack: 0.02 }); },
        click() { tone({ type: 'triangle', f0: 880, dur: 0.03, peak: 0.03 }); },
        // ---- survival levels ----
        eat() { tone({ type: 'sine', f0: 520, f1: 700, dur: 0.07, peak: 0.04 }); },
        bite() { tone({ type: 'triangle', f0: 300, f1: 520, dur: 0.1, peak: 0.07 }); noise({ dur: 0.08, peak: 0.05, freq: 2500, type: 'bandpass' }); },
        divide() { tone({ type: 'sine', f0: 380, f1: 760, dur: 0.14, peak: 0.06 }); },
        denied() { tone({ type: 'sine', f0: 200, f1: 170, dur: 0.08, peak: 0.04 }); },
        dash() { noise({ dur: 0.22, peak: 0.06, freq: 900, type: 'bandpass', q: 0.8 }); },
        hit() { tone({ type: 'sine', f0: 110, f1: 55, dur: 0.35, peak: 0.22 }); noise({ dur: 0.18, peak: 0.08, freq: 400 }); },
        warn() { tone({ type: 'sine', f0: 740, dur: 0.12, peak: 0.05 }); tone({ type: 'sine', f0: 554, dur: 0.16, peak: 0.05, delay: 0.16 }); },
        burn() { noise({ dur: 0.12, peak: 0.05, freq: 3000, type: 'highpass' }); },
        uv() { tone({ type: 'triangle', f0: 1200, f1: 600, dur: 0.5, peak: 0.04, attack: 0.05 }); },
        splash() { noise({ dur: 0.16, peak: 0.05, freq: 1400, type: 'bandpass' }); },
        sink() { tone({ type: 'sine', f0: 240, f1: 140, dur: 0.25, peak: 0.035 }); },
        updraft() { noise({ dur: 0.5, peak: 0.025, freq: 600, attack: 0.15 }); },
        chase() { tone({ type: 'sawtooth', f0: 90, f1: 70, dur: 0.5, peak: 0.04, attack: 0.08 }); },
        // the craft destroyed: a loud crack, a deep boom and a long rumble (one-shot)
        explode() { noise({ dur: 0.25, peak: 0.32, freq: 2400 }); tone({ type: 'sawtooth', f0: 95, f1: 30, dur: 1.4, peak: 0.3, attack: 0.005 }); tone({ type: 'sine', f0: 55, f1: 22, dur: 2.6, peak: 0.42, attack: 0.01 }); noise({ dur: 2.2, peak: 0.22, freq: 260, attack: 0.02 }); },
        impact() { tone({ type: 'sine', f0: 70, f1: 28, dur: 2.2, peak: 0.35, attack: 0.02 }); noise({ dur: 1.6, peak: 0.16, freq: 220, attack: 0.05 }); },
        debris() { noise({ dur: 0.25, peak: 0.07, freq: 500 }); },
        shelter() { tone({ type: 'sine', f0: 523, dur: 0.4, peak: 0.05 }); tone({ type: 'sine', f0: 784, dur: 0.5, peak: 0.04, delay: 0.12 }); },
        stage() { tone({ type: 'sine', f0: 660, dur: 0.6, peak: 0.05, attack: 0.02 }); tone({ type: 'sine', f0: 880, dur: 0.6, peak: 0.035, delay: 0.15 }); },
        // ---- the craft missions (day 1) ----
        shutter() { noise({ dur: 0.04, peak: 0.09, freq: 4000, type: 'highpass' }); noise({ dur: 0.05, peak: 0.06, freq: 2200, type: 'bandpass', delay: 0.07 }); },
        focus() { tone({ type: 'sine', f0: 1320, dur: 0.05, peak: 0.025 }); },
        sonar() { tone({ type: 'sine', f0: 1180, f1: 1040, dur: 0.7, peak: 0.06, attack: 0.005 }); tone({ type: 'sine', f0: 1180, f1: 1100, dur: 0.5, peak: 0.02, delay: 0.32 }); },
        echo() { tone({ type: 'sine', f0: 990, dur: 0.18, peak: 0.025 }); },
        disturb() { tone({ type: 'triangle', f0: 260, f1: 180, dur: 0.22, peak: 0.07 }); tone({ type: 'triangle', f0: 250, f1: 170, dur: 0.22, peak: 0.05, delay: 0.24 }); },
        thunder() { noise({ dur: 0.9, peak: 0.12, freq: 300, attack: 0.01 }); noise({ dur: 0.12, peak: 0.08, freq: 2500, type: 'highpass' }); },
        portal() { [440, 660, 880, 1320].forEach((f, i) => tone({ type: 'sine', f0: f, f1: f * 1.5, dur: 0.5, peak: 0.04, delay: i * 0.08 })); },
        // a photo recorded: a bright rising chime
        entry() { [784, 988, 1175, 1568].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.32 + i * 0.06, peak: 0.05 - i * 0.006, delay: 0.12 + i * 0.07 })); tone({ type: 'triangle', f0: 392, dur: 0.5, peak: 0.03, delay: 0.12 }); },
        win() { [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.35, peak: 0.05, delay: i * 0.12 })); },
        lose() { [392, 330, 262].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.45, peak: 0.05, delay: i * 0.2 })); },
        get _debug() {
            return { state: ctx ? ctx.state : 'none', liveSources: live.size, voices, started, ended };
        },
        dispose() {
            for (const src of live.keys()) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            ended += live.size;
            live.clear();
            voices = 0;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
