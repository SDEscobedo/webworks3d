// Six Days: synthesized sound (Web Audio API, no audio files).
// Same pattern as the other games: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then. Only short, soft cues: a low sine swell when an
// extinction passes, a faint chime at each day, a click on Play/Pause. There
// is no continuous sound; stopAll() fades out whatever cue is still ringing
// (pause, end of timeline, mute, hidden tab).

const MUTE_KEY = 'webworks3d.sixDays.muted';
const MASTER_LEVEL = 0.22;
const MAX_VOICES = 6;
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
    const live = new Map(); // oscillator -> its gain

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

    function tone({ type = 'sine', f0, f1 = f0, dur, peak, attack = 0.01 }) {
        if (!ready() || voices >= MAX_VOICES) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
        osc.connect(g);
        g.connect(master);
        voices++;
        live.set(osc, g);
        osc.onended = () => {
            live.delete(osc);
            voices--;
            try { osc.disconnect(); g.disconnect(); } catch (e) { /* ignore */ }
        };
        osc.start(t);
        osc.stop(t + attack + dur + 0.02);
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
        get _debug() {
            return { state: ctx ? ctx.state : 'none', liveSources: live.size, voices };
        },
        dispose() {
            for (const src of live.keys()) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            voices = 0;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
