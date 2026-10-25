export class ProceduralAudio {
    ctx = null;
    enabled = true;
    constructor() {
        // Lazily initialized on first user gesture in browser environments
    }
    initCtx() {
        if (this.ctx)
            return this.ctx;
        if (typeof window === 'undefined')
            return null;
        const AudioContextClass = window.AudioContext ||
            window.webkitAudioContext;
        if (!AudioContextClass)
            return null;
        try {
            this.ctx = new AudioContextClass();
        }
        catch {
            this.ctx = null;
        }
        return this.ctx;
    }
    setEnabled(enabled) {
        this.enabled = enabled;
    }
    play(type) {
        if (!this.enabled)
            return;
        const ctx = this.initCtx();
        if (!ctx)
            return;
        if (ctx.state === 'suspended') {
            void ctx.resume();
        }
        const t = ctx.currentTime;
        try {
            switch (type) {
                case 'blip': {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(580, t);
                    osc.frequency.exponentialRampToValueAtTime(840, t + 0.08);
                    gain.gain.setValueAtTime(0.08, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.08);
                    break;
                }
                case 'pop': {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(420, t);
                    osc.frequency.exponentialRampToValueAtTime(210, t + 0.06);
                    gain.gain.setValueAtTime(0.12, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.06);
                    break;
                }
                case 'subSuccess': {
                    // Senior crystalline dual harmonic chime with emerald warmth
                    [659.25, 1318.51].forEach((freq, idx) => {
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        osc.type = idx === 0 ? 'sine' : 'triangle';
                        osc.frequency.setValueAtTime(freq, t);
                        osc.frequency.exponentialRampToValueAtTime(freq * 1.25, t + 0.22);
                        gain.gain.setValueAtTime(0.06 / (idx + 1), t);
                        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
                        osc.connect(gain);
                        gain.connect(ctx.destination);
                        osc.start(t);
                        osc.stop(t + 0.25);
                    });
                    break;
                }
                case 'subError': {
                    // Soft muted low buzz
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(140, t);
                    osc.frequency.linearRampToValueAtTime(95, t + 0.16);
                    gain.gain.setValueAtTime(0.05, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.17);
                    break;
                }
                case 'swarmConvergence': {
                    // Single celestial harmonic arpeggio chord for the entire swarm
                    const chord = [440, 554.37, 659.25, 880, 1108.73];
                    chord.forEach((freq, i) => {
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        const startOffset = i * 0.04;
                        osc.type = 'sine';
                        osc.frequency.setValueAtTime(freq, t + startOffset);
                        osc.frequency.exponentialRampToValueAtTime(freq * 1.05, t + startOffset + 0.35);
                        gain.gain.setValueAtTime(0.001, t + startOffset);
                        gain.gain.linearRampToValueAtTime(0.05, t + startOffset + 0.05);
                        gain.gain.exponentialRampToValueAtTime(0.0001, t + startOffset + 0.4);
                        osc.connect(gain);
                        gain.connect(ctx.destination);
                        osc.start(t + startOffset);
                        osc.stop(t + startOffset + 0.42);
                    });
                    break;
                }
                case 'slap': {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'square';
                    osc.frequency.setValueAtTime(180, t);
                    osc.frequency.exponentialRampToValueAtTime(60, t + 0.09);
                    gain.gain.setValueAtTime(0.14, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.09);
                    break;
                }
                default: {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(520, t);
                    osc.frequency.exponentialRampToValueAtTime(780, t + 0.06);
                    gain.gain.setValueAtTime(0.07, t);
                    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(t);
                    osc.stop(t + 0.06);
                    break;
                }
            }
        }
        catch {
            // Graceful degradation on unsupported browser/audio subsystem
        }
    }
}
