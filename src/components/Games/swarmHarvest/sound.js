// Swarm Harvest: synthesized sound effects (Web Audio API, no audio files).
// Same pattern as the other games: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then. Frequent events (deliveries, mined voxels, bumps) are
// throttled so hundreds of drones do not turn into noise.

const MUTE_KEY = 'webworks3d.swarmHarvest.muted';
const MASTER_LEVEL = 0.3;
const MAX_VOICES = 16;

function readMuted() {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { return false; }
}
function writeMuted(v) {
    try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch (e) { /* storage unavailable */ }
}

// C minor pentatonic, for the delivery chimes
const SCALE = [523.25, 622.25, 698.46, 783.99, 932.33, 1046.5];

export function createSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let master = null;
    let noise = null;
    let muted = readMuted();
    let voices = 0;
    const last = {}; // throttle timestamps per sound
    let note = 0;
    const live = new Set();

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
    function every(key, s) {
        if (!ready()) return false;
        if (ctx.currentTime - (last[key] || -1) < s) return false;
        last[key] = ctx.currentTime;
        return true;
    }

    function track(src, onEnd) {
        live.add(src);
        src.onended = () => {
            live.delete(src);
            if (onEnd) onEnd();
            try { src.disconnect(); } catch (e) { /* already disconnected */ }
        };
    }

    function envelope(t, peak, attack, decay) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        g.connect(master);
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

    function noiseBurst({ cutoff0, cutoff1, q = 0.8, dur, peak, attack = 0.004, type = 'lowpass', at = 0 }) {
        if (!ready() || voices >= MAX_VOICES) return;
        const t = ctx.currentTime + at;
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

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.02);
        },
        // a wave leaves the bay: rising whoosh with a flutter of little engines
        launch(n) {
            if (!every('launch', 0.15)) return;
            noiseBurst({ cutoff0: 400, cutoff1: 4200, q: 1.3, dur: 0.5, peak: 0.4, type: 'bandpass' });
            const k = Math.min(6, Math.ceil(n / 5));
            for (let i = 0; i < k; i++) tone({ type: 'triangle', f0: 660 + i * 90, f1: 1500 + i * 120, at: i * 0.04, dur: 0.12, peak: 0.05 });
        },
        // cargo unloaded: a soft chime walking up the scale
        deliver() {
            if (!every('deliver', 0.11)) return;
            note = (note + 1 + Math.floor(Math.random() * 2)) % SCALE.length;
            tone({ type: 'sine', f0: SCALE[note], dur: 0.22, peak: 0.07, attack: 0.004 });
            tone({ type: 'triangle', f0: SCALE[note] * 2, dur: 0.08, peak: 0.02 });
        },
        // an ore voxel mined out
        mined() {
            if (!every('mined', 0.09)) return;
            tone({ type: 'square', f0: 1900 + Math.random() * 500, f1: 1200, dur: 0.05, peak: 0.035 });
        },
        bump() {
            if (!every('bump', 0.2)) return;
            noiseBurst({ cutoff0: 900, cutoff1: 120, dur: 0.1, peak: 0.12 });
        },
        hit() {
            if (!every('hit', 0.12)) return;
            noiseBurst({ cutoff0: 2200, cutoff1: 200, q: 1.2, dur: 0.18, peak: 0.25 });
            tone({ type: 'sawtooth', f0: 220, f1: 90, dur: 0.12, peak: 0.06 });
        },
        lost() {
            if (!every('lost', 0.25)) return;
            noiseBurst({ cutoff0: 2600, cutoff1: 60, q: 1.3, dur: 0.5, peak: 0.45 });
            tone({ type: 'sine', f0: 140, f1: 40, dur: 0.35, peak: 0.25 });
        },
        lowFuel() {
            if (!every('low', 2.5)) return;
            [880, 660].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.12, dur: 0.09, peak: 0.07 }));
        },
        recall(on) {
            const fs = on ? [784, 523.25] : [523.25, 784];
            fs.forEach((f, i) => tone({ type: 'triangle', f0: f, at: i * 0.07, dur: 0.1, peak: 0.1 }));
        },
        cleared() {
            [523.25, 659.25, 783.99].forEach((f, i) => tone({ type: 'triangle', f0: f, at: i * 0.1, dur: 0.2, peak: 0.14 }));
        },
        win(stars) {
            if (stars > 0) {
                [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.09, dur: 0.14, peak: 0.09 }));
                tone({ type: 'triangle', f0: 1318.5, at: 0.38, dur: 0.5, peak: 0.2 });
            } else {
                [659.25, 523.25, 392].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, at: i * 0.14, dur: 0.18, peak: 0.14 }));
            }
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
        tick() {
            if (!every('tick', 0.06)) return;
            tone({ type: 'triangle', f0: 1760, dur: 0.025, peak: 0.04 });
        },
        get _debug() {
            return { state: ctx ? ctx.state : 'none', liveSources: live.size, voices };
        },
        dispose() {
            for (const src of live) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
