// Orbit Slinger: synthesized sound effects (Web Audio API, no audio files).
// Same pattern as Asteroid Miner: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then.

const MUTE_KEY = 'webworks3d.orbitSlinger.muted';
const MASTER_LEVEL = 0.3;
const MAX_VOICES = 14;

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
    let noise = null;
    let muted = readMuted();
    let voices = 0;
    let lastTick = 0; // throttles the aim ticks
    const live = new Set();

    // burn rumble (persistent while the context lives)
    let burnSrc = null;
    let burnGain = null;
    let burnOn = false;

    function unlock() {
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = muted ? 0 : MASTER_LEVEL;
            master.connect(ctx.destination);
            noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const data = noise.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    }

    const ready = () => ctx && ctx.state === 'running' && !muted;

    function track(src, onEnd) {
        live.add(src);
        src.onended = () => {
            live.delete(src);
            if (onEnd) onEnd();
            try { src.disconnect(); } catch (e) { /* already disconnected */ }
        };
    }

    function envelope(t, peak, attack, decay, dest = master) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        g.connect(dest);
        return g;
    }

    function tone({ type = 'square', f0, f1 = f0, at = 0, dur, peak = 0.3, attack = 0.005 }) {
        if (!ready() || voices >= MAX_VOICES) return;
        const t = ctx.currentTime + at;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const g = envelope(t, peak, attack, dur);
        osc.connect(g);
        voices++;
        track(osc, () => { voices--; g.disconnect(); });
        osc.start(t);
        osc.stop(t + attack + dur + 0.02);
    }

    function noiseBurst({ cutoff0, cutoff1, q = 0.8, dur, peak, attack = 0.004, type = 'lowpass' }) {
        if (!ready() || voices >= MAX_VOICES) return;
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.Q.value = q;
        filter.frequency.setValueAtTime(cutoff0, t);
        filter.frequency.exponentialRampToValueAtTime(cutoff1, t + dur);
        const g = envelope(t, peak, attack, dur);
        src.connect(filter);
        filter.connect(g);
        voices++;
        track(src, () => { voices--; filter.disconnect(); g.disconnect(); });
        src.start(t, Math.random() * 0.5);
        src.stop(t + attack + dur + 0.02);
    }

    function setBurn(on) {
        if (on === burnOn) return;
        burnOn = on;
        if (!ctx) return;
        if (!burnSrc) {
            burnSrc = ctx.createBufferSource();
            burnSrc.buffer = noise;
            burnSrc.loop = true;
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 420;
            filter.Q.value = 1.4;
            burnGain = ctx.createGain();
            burnGain.gain.value = 0;
            burnSrc.connect(filter);
            filter.connect(burnGain);
            burnGain.connect(master);
            live.add(burnSrc);
            burnSrc.start();
        }
        const t = ctx.currentTime;
        burnGain.gain.cancelScheduledValues(t);
        burnGain.gain.setTargetAtTime(on ? 0.55 : 0, t, on ? 0.03 : 0.06);
    }

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.02);
        },
        // soft click while the aim changes (throttled)
        aimTick() {
            if (!ready() || ctx.currentTime - lastTick < 0.05) return;
            lastTick = ctx.currentTime;
            tone({ type: 'triangle', f0: 1760, dur: 0.025, peak: 0.05 });
        },
        launch(power) {
            if (!ready()) return;
            noiseBurst({ cutoff0: 300, cutoff1: 3500, q: 1.2, dur: 0.45, peak: 0.5, type: 'bandpass' });
            tone({ type: 'sawtooth', f0: 110, f1: 220 + power * 4, dur: 0.4, peak: 0.12, attack: 0.02 });
            tone({ type: 'sine', f0: 60, f1: 35, dur: 0.35, peak: 0.45 });
        },
        crash() {
            if (!ready()) return;
            noiseBurst({ cutoff0: 2600, cutoff1: 50, q: 1.4, dur: 1.1, peak: 0.9 });
            tone({ type: 'sine', f0: 90, f1: 30, dur: 0.6, peak: 0.55 });
        },
        lost() {
            [659.25, 523.25, 392].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, at: i * 0.14, dur: 0.18, peak: 0.14 }));
        },
        win() {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.09, dur: 0.14, peak: 0.09 }));
            tone({ type: 'triangle', f0: 1318.5, at: 0.38, dur: 0.5, peak: 0.2 });
        },
        star(i) {
            tone({ type: 'triangle', f0: 880 * Math.pow(1.26, i), at: 0.55 + i * 0.16, dur: 0.16, peak: 0.16 });
        },
        levelStart() {
            [392, 587.33].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.08, dur: 0.09, peak: 0.08 }));
        },
        click() {
            tone({ type: 'square', f0: 880, dur: 0.04, peak: 0.06 });
        },
        setBurn,
        silence() { setBurn(false); },
        get _debug() {
            return { state: ctx ? ctx.state : 'none', burnOn, liveSources: live.size, voices };
        },
        dispose() {
            for (const src of live) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            burnSrc = null;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
