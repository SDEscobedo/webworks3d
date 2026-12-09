// Six Days: synthesized sound (Web Audio API, no audio files).
// Same pattern as the other games: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then. A quiet low pad whose brightness follows the timeline,
// a soft low tone when an extinction passes, a faint chime at each day.

const MUTE_KEY = 'webworks3d.sixDays.muted';
const MASTER_LEVEL = 0.22;
const MAX_VOICES = 6;
const PAD = [55, 82.5, 110.2, 164.8];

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
    const live = new Set();
    let pad = null; // { gain, filter }
    let padOn = false;
    let padU = 0;

    function unlock() {
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = muted ? 0 : MASTER_LEVEL;
            master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (padOn) startPad();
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
        live.add(osc);
        osc.onended = () => {
            live.delete(osc);
            voices--;
            try { osc.disconnect(); g.disconnect(); } catch (e) { /* ignore */ }
        };
        osc.start(t);
        osc.stop(t + attack + dur + 0.02);
    }

    function startPad() {
        if (!ctx || pad) return;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.8;
        filter.frequency.value = 200;
        filter.connect(gain);
        gain.connect(master);
        PAD.forEach((f, i) => {
            const o = ctx.createOscillator();
            o.type = i % 2 ? 'sine' : 'triangle';
            o.frequency.value = f;
            o.detune.value = (i - 1.5) * 4;
            o.connect(filter);
            live.add(o);
            o.start();
        });
        pad = { gain, filter };
        setPad(padU);
    }

    function setPad(u) {
        padU = u;
        if (!pad) return;
        const t = ctx.currentTime;
        pad.gain.gain.setTargetAtTime(padOn ? 0.09 : 0, t, 0.4);
        pad.filter.frequency.setTargetAtTime(180 + 900 * u, t, 0.3);
    }

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.02);
        },
        // the pad plays while the page runs; quiet() fades it (pause, hidden tab)
        ambient(u) {
            const wasOn = padOn;
            padOn = true;
            if (ctx && !pad) startPad();
            if (!wasOn || Math.abs(u - padU) > 0.004) setPad(u);
        },
        quiet() {
            padOn = false;
            if (pad) setPad(padU);
        },
        extinction() { tone({ type: 'sine', f0: 70, f1: 42, dur: 1.4, peak: 0.25, attack: 0.03 }); },
        day() { tone({ type: 'sine', f0: 660, dur: 0.9, peak: 0.05, attack: 0.02 }); tone({ type: 'sine', f0: 990, dur: 0.7, peak: 0.025, attack: 0.02 }); },
        click() { tone({ type: 'triangle', f0: 880, dur: 0.03, peak: 0.03 }); },
        get _debug() {
            return { state: ctx ? ctx.state : 'none', padOn, liveSources: live.size, voices };
        },
        dispose() {
            for (const src of live) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            pad = null;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
