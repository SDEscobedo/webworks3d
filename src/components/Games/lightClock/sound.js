// Light Clock: synthesized sound (Web Audio API, no audio files).
// Same pattern as the other games: the AudioContext is created lazily by
// unlock(), which must be called from a user gesture; every other method is
// a no-op until then. Kept quiet on purpose: a soft ping on each tick of the
// ship clock, a fainter tock on each station tick, and a low hum that opens
// up with speed.

const MUTE_KEY = 'webworks3d.lightClock.muted';
const MASTER_LEVEL = 0.25;
const MAX_VOICES = 8;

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
    let hum = null; // { gain, filter, oscs }
    let humOn = false;
    let humBeta = 0;

    function unlock() {
        if (!AC) return;
        if (!ctx) {
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = muted ? 0 : MASTER_LEVEL;
            master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (humOn) startHum();
    }

    const ready = () => ctx && ctx.state === 'running' && !muted;

    function tone({ type = 'sine', f0, f1 = f0, dur, peak, attack = 0.004 }) {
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

    function startHum() {
        if (!ctx || hum) return;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.7;
        filter.frequency.value = 180;
        filter.connect(gain);
        gain.connect(master);
        const oscs = [55, 82.4, 110.6].map((f, i) => {
            const o = ctx.createOscillator();
            o.type = i === 1 ? 'sine' : 'triangle';
            o.frequency.value = f;
            o.connect(filter);
            live.add(o);
            o.start();
            return o;
        });
        hum = { gain, filter, oscs };
        setHum(humBeta);
    }

    function setHum(beta) {
        humBeta = beta;
        if (!hum) return;
        const t = ctx.currentTime;
        hum.gain.gain.setTargetAtTime(humOn ? 0.05 + 0.1 * beta : 0, t, 0.15);
        hum.filter.frequency.setTargetAtTime(160 + 1400 * beta * beta, t, 0.15);
        hum.oscs.forEach((o, i) => o.frequency.setTargetAtTime([55, 82.4, 110.6][i] * (1 + 0.25 * beta), t, 0.2));
    }

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.02);
        },
        shipTick() { tone({ type: 'sine', f0: 1320, f1: 1250, dur: 0.12, peak: 0.12 }); },
        stationTick() { tone({ type: 'triangle', f0: 520, dur: 0.05, peak: 0.035 }); },
        click() { tone({ type: 'square', f0: 880, dur: 0.03, peak: 0.04 }); },
        // the hum follows the speed while running; silence() fades it out
        speed(beta) {
            const wasOn = humOn;
            humOn = true;
            if (ctx && !hum) startHum();
            if (!wasOn || Math.abs(beta - humBeta) > 0.002) setHum(beta);
        },
        silence() {
            humOn = false;
            if (hum) setHum(humBeta);
        },
        get _debug() {
            return { state: ctx ? ctx.state : 'none', humOn, liveSources: live.size, voices };
        },
        dispose() {
            for (const src of live) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            hum = null;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
