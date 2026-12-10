const effects = {
    start: [[60, 0, 0.08], [67, 0.07, 0.08], [72, 0.14, 0.14]],
    jump: [[58, 0, 0.045], [65, 0.038, 0.055], [70, 0.078, 0.07]],
    collectData: [[79, 0, 0.045], [86, 0.05, 0.045], [91, 0.10, 0.08]],
    throw: [[74, 0, 0.04], [62, 0.035, 0.06]],
    rustle: [[49, 0, 0.045]],
    wave: [[40, 0, 0.13], [34, 0.10, 0.12]],
    bump: [[45, 0, 0.08], [40, 0.055, 0.1]],
    review: [[65, 0, 0.07], [69, 0.065, 0.07], [76, 0.13, 0.12]],
    item: [[60, 0, 0.06], [64, 0.06, 0.06], [69, 0.12, 0.06], [76, 0.18, 0.15]],
    retry: [[64, 0, 0.09], [59, 0.09, 0.10], [55, 0.19, 0.19]],
    deliver: [[65, 0, 0.10], [69, 0.10, 0.10], [74, 0.20, 0.14], [77, 0.34, 0.24]],
};

const melody = [64, 67, null, 69, 62, null, 64, null, 60, 64, 67, null, 65, null, 62, null,
    64, null, 67, 71, 69, null, 67, null, 62, 65, null, 64, 60, null, null, null];
const bass = [48, 45, 41, 43, 48, 40, 43, 48];

export function createAudio() {
    let context;
    let output;
    let music;
    let enabled = true;
    let nextBeat = 0;
    let beat = 0;
    let playing = false;

    function activate() {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context || !enabled) return;
        if (!context) {
            context = new Context();
            output = context.createGain();
            output.gain.value = 0.26;
            output.connect(context.destination);
            music = context.createGain();
            music.gain.value = 0;
            music.connect(output);
        }
        if (context.state === 'suspended' || context.state === 'interrupted') context.resume().catch(() => {});
    }

    function note(pitch, start, duration, volume, type, destination) {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = type;
        oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
        envelope.gain.setValueAtTime(volume, start);
        envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
        oscillator.connect(envelope);
        envelope.connect(destination);
        oscillator.start(start);
        oscillator.stop(start + duration);
        oscillator.onended = () => envelope.disconnect();
    }

    function effect(key) {
        if (!enabled || context?.state !== 'running') return;
        for (const [pitch, offset, duration] of effects[key]) {
            note(pitch, context.currentTime + offset, duration, 0.18, key === 'wave' ? 'sawtooth' : 'square', output);
        }
    }

    function update(active, level) {
        if (!context || context.state !== 'running') return;
        const now = context.currentTime;
        if (active !== playing) {
            playing = active;
            music.gain.setTargetAtTime(active ? 1 : 0, now, 0.015);
            nextBeat = now;
        }
        if (!playing || !enabled) return;
        if (nextBeat < now - 0.1) nextBeat = now;
        while (nextBeat <= now + 0.05) {
            const pitch = melody[beat % melody.length];
            const transpose = [0, -3, 2][level];
            if (pitch !== null) note(pitch + transpose, nextBeat, 0.12, 0.08, 'square', music);
            if (beat % 4 === 0) note(bass[(beat / 4) % bass.length] + transpose, nextBeat, 0.32, 0.18, 'triangle', music);
            beat += 1;
            nextBeat += 0.162 - level * 0.009;
        }
    }

    function toggle() {
        enabled = !enabled;
        if (enabled) activate();
        if (output) output.gain.setTargetAtTime(enabled ? 0.26 : 0, context.currentTime, 0.02);
        return enabled;
    }

    function destroy() {
        context?.close().catch(() => {});
    }

    return { activate, effect, update, toggle, destroy };
}
