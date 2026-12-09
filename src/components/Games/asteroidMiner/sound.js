// Asteroid Miner: synthesized sound effects (Web Audio API, no audio files).
// The AudioContext is created lazily by unlock(), which must be called from a
// user gesture (autoplay policy). Every other method is a no-op until then.

const MUTE_KEY = 'webworks3d.asteroidMiner.muted';
const MASTER_LEVEL = 0.32;
const MAX_VOICES = 14; // all one-shot sounds together
const MAX_BREAKS = 4; // concurrent rock-break sounds
// Background pulse: a soft, quiet sine beat that only plays near the end of
// a wave (remaining rock mass below PULSE_THRESHOLD of the wave's start).
const PULSE_TONES = [174.61, 130.81]; // F3, C3: two-tone sine beat
const PULSE_THRESHOLD = 0.3;
const PULSE_SLOW = 1.1; // seconds between beats at the threshold
const PULSE_FAST = 0.5; // ... with the last rock left (kept unhurried)
const PULSE_PEAK = 0.16; // well below the effects (laser 0.13 square, breaks 0.55-0.9)
const PULSE_FADE_BEATS = 3; // fade in over the first beats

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
    let noise = null; // shared white-noise buffer
    let muted = readMuted();
    let voices = 0;
    let breaks = 0;
    const live = new Set(); // every started source, so teardown can stop them

    // thrust rumble (persistent while the context lives)
    let thrustSrc = null;
    let thrustGain = null;
    let thrustOn = false;

    // background pulse
    let pulseOn = false;
    let pulseTimer = 0;
    let pulseStep = 0;
    let pulseBeats = 0;
    let pulseRun = 0; // beats since the pulse (re)started, for the fade-in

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

    // Attack/decay envelope on a fresh gain node; returns the node.
    function envelope(t, peak, attack, decay, dest = master) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        g.connect(dest);
        return g;
    }

    // One oscillator voice with a pitch glide.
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

    // Filtered noise burst with a falling cutoff.
    function noiseBurst({ cutoff0, cutoff1, q = 0.8, dur, peak, attack = 0.004, onEnd }) {
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = q;
        filter.frequency.setValueAtTime(cutoff0, t);
        filter.frequency.exponentialRampToValueAtTime(cutoff1, t + dur);
        const g = envelope(t, peak, attack, dur);
        src.connect(filter);
        filter.connect(g);
        voices++;
        track(src, () => { voices--; filter.disconnect(); g.disconnect(); if (onEnd) onEnd(); });
        src.start(t, Math.random() * 0.5);
        src.stop(t + attack + dur + 0.02);
    }

    const BREAKS = {
        large: { cutoff0: 900, cutoff1: 60, q: 1.2, dur: 0.75, peak: 0.9, thud: [70, 32, 0.5] },
        medium: { cutoff0: 1800, cutoff1: 150, q: 1.0, dur: 0.4, peak: 0.7, thud: [110, 55, 0.25] },
        small: { cutoff0: 5000, cutoff1: 700, q: 0.7, dur: 0.16, peak: 0.55, thud: null },
    };

    function ensureThrust() {
        if (thrustSrc || !ctx) return;
        thrustSrc = ctx.createBufferSource();
        thrustSrc.buffer = noise;
        thrustSrc.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 260;
        filter.Q.value = 2;
        thrustGain = ctx.createGain();
        thrustGain.gain.value = 0;
        thrustSrc.connect(filter);
        filter.connect(thrustGain);
        thrustGain.connect(master);
        live.add(thrustSrc);
        thrustSrc.start();
    }

    function setThrust(on) {
        if (on === thrustOn) return;
        thrustOn = on;
        if (!ctx) return;
        ensureThrust();
        const t = ctx.currentTime;
        thrustGain.gain.cancelScheduledValues(t);
        thrustGain.gain.setTargetAtTime(on ? 0.5 : 0, t, on ? 0.03 : 0.05);
    }

    function pulseBeat() {
        const f = PULSE_TONES[pulseStep % PULSE_TONES.length];
        pulseStep++;
        pulseBeats++;
        pulseRun++;
        const level = PULSE_PEAK * Math.min(1, pulseRun / PULSE_FADE_BEATS);
        tone({ type: 'sine', f0: f, f1: f * 0.97, dur: 0.32, peak: level, attack: 0.02 });
    }

    return {
        unlock,
        get muted() { return muted; },
        setMuted(v) {
            muted = !!v;
            writeMuted(muted);
            if (ctx) master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime, 0.02);
        },
        laser() {
            tone({ type: 'square', f0: 1250, f1: 260, dur: 0.11, peak: 0.13 });
        },
        breakRock(size) {
            if (!ready() || breaks >= MAX_BREAKS || voices >= MAX_VOICES) return;
            const b = BREAKS[size] || BREAKS.small;
            breaks++;
            noiseBurst({ ...b, onEnd: () => { breaks--; } });
            if (b.thud) tone({ type: 'sine', f0: b.thud[0], f1: b.thud[1], dur: b.thud[2], peak: 0.5 });
        },
        ore() {
            tone({ type: 'triangle', f0: 1318.5, dur: 0.12, peak: 0.25 });
            tone({ type: 'triangle', f0: 1975.5, at: 0.08, dur: 0.22, peak: 0.25 });
        },
        shipLost() {
            if (!ready()) return;
            noiseBurst({ cutoff0: 3000, cutoff1: 50, q: 1.5, dur: 1.4, peak: 0.9 });
            tone({ type: 'sawtooth', f0: 440, f1: 40, dur: 1.2, peak: 0.18 });
        },
        waveStart() {
            [392, 523.25, 659.25].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.09, dur: 0.1, peak: 0.1 }));
        },
        gameOver() {
            pulseOn = false;
            [523.25, 415.3, 311.13, 233.08].forEach((f, i) => tone({ type: 'square', f0: f, at: i * 0.16, dur: 0.18, peak: 0.1 }));
        },
        setThrust,
        // Called every frame while playing. `remaining` is 0..1, the share of
        // the wave's rock mass still on the field; the beat speeds up as it falls.
        updatePulse(dt, active, remaining) {
            if (!active || remaining >= PULSE_THRESHOLD) { pulseOn = false; return; }
            if (!pulseOn) { pulseOn = true; pulseTimer = 0.3; pulseRun = 0; }
            pulseTimer -= dt;
            if (pulseTimer <= 0) {
                pulseBeat();
                const r = Math.min(Math.max(remaining / PULSE_THRESHOLD, 0), 1);
                pulseTimer += PULSE_FAST + (PULSE_SLOW - PULSE_FAST) * r;
                if (pulseTimer < 0) pulseTimer = PULSE_FAST;
            }
        },
        // Pause: silence the continuous sounds.
        silence() {
            setThrust(false);
            pulseOn = false;
        },
        get _debug() {
            return {
                state: ctx ? ctx.state : 'none',
                thrustNode: !!thrustSrc,
                thrustOn,
                thrustGain: thrustGain ? thrustGain.gain.value : 0,
                pulseOn,
                pulseBeats,
                pulseRun,
                liveSources: live.size,
                voices,
            };
        },
        dispose() {
            pulseOn = false;
            for (const src of live) {
                try { src.onended = null; src.stop(); } catch (e) { /* not started or already stopped */ }
                try { src.disconnect(); } catch (e) { /* ignore */ }
            }
            live.clear();
            thrustSrc = null;
            if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
            const closing = ctx;
            ctx = null;
            return closing;
        },
    };
}
