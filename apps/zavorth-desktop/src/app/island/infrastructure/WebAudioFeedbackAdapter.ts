export const DOCK_AUDIO_CUES = [
  'peek',
  'open',
  'close',
  'hover',
  'blip',
  'slap',
  'annoyed',
  'dizzy',
  'greet',
  'work',
  'finish',
  'error',
  'approval',
  'question',
  'approve',
  'gulp',
  'tick',
  'send',
  'love',
  'pop',
  'proud',
  'wink',
  'yawn',
  'attach',
  'think',
  'search',
  'rate',
  'sleep',
] as const;

export type DockAudioCue = (typeof DOCK_AUDIO_CUES)[number];

export class WebAudioFeedbackAdapter {
  private isEnabled = true;
  private masterGainLevel = 0.12;
  private audioContext: AudioContext | null = null;
  private masterGainNode: GainNode | null = null;
  private idleSuspendTimer: number | null = null;

  async initializeAudioContext(): Promise<void> {
    if (this.audioContext) return;
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      this.audioContext = new AudioContextCtor();
      this.masterGainNode = this.audioContext.createGain();
      this.masterGainNode.gain.value = this.masterGainLevel;
      this.masterGainNode.connect(this.audioContext.destination);
    } catch {
      // AudioContext unavailable or autoplay policy restricted
    }
  }

  private resumeContext(): void {
    if (this.idleSuspendTimer !== null) {
      window.clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
    if (this.audioContext && this.audioContext.state === 'suspended') {
      void this.audioContext.resume();
    }
  }

  markIdle(): void {
    if (!this.audioContext || this.audioContext.state !== 'running' || this.idleSuspendTimer !== null) return;
    this.idleSuspendTimer = window.setTimeout(() => {
      this.idleSuspendTimer = null;
      void this.audioContext?.suspend();
    }, 1500);
  }

  setVolume(level: number): void {
    this.masterGainLevel = Math.max(0, Math.min(0.2, level));
    if (this.masterGainNode) {
      this.masterGainNode.gain.value = this.masterGainLevel;
    }
  }

  setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
  }

  playCue(cue: DockAudioCue | string): void {
    if (!this.isEnabled) return;
    if (!this.audioContext) {
      void this.initializeAudioContext().then(() => this.synthesizeCue(cue));
      return;
    }
    this.resumeContext();
    this.synthesizeCue(cue);
  }

  private synthesizeCue(cue: string): void {
    if (!this.audioContext || !this.masterGainNode) return;
    const ctx = this.audioContext;
    const now = ctx.currentTime;

    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.connect(envelope);
    envelope.connect(this.masterGainNode);

    switch (cue) {
      case 'pop':
      case 'blip': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(600, now);
        oscillator.frequency.exponentialRampToValueAtTime(120, now + 0.05);
        envelope.gain.setValueAtTime(0.7, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        oscillator.start(now);
        oscillator.stop(now + 0.06);
        break;
      }
      case 'peek': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(320, now);
        oscillator.frequency.exponentialRampToValueAtTime(540, now + 0.08);
        envelope.gain.setValueAtTime(0.4, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        oscillator.start(now);
        oscillator.stop(now + 0.1);
        break;
      }
      case 'open': {
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(240, now);
        oscillator.frequency.exponentialRampToValueAtTime(480, now + 0.14);
        envelope.gain.setValueAtTime(0.5, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        oscillator.start(now);
        oscillator.stop(now + 0.16);
        break;
      }
      case 'close': {
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(440, now);
        oscillator.frequency.exponentialRampToValueAtTime(180, now + 0.12);
        envelope.gain.setValueAtTime(0.4, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        oscillator.start(now);
        oscillator.stop(now + 0.14);
        break;
      }
      case 'hover': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(520, now);
        oscillator.frequency.exponentialRampToValueAtTime(620, now + 0.04);
        envelope.gain.setValueAtTime(0.18, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        oscillator.start(now);
        oscillator.stop(now + 0.05);
        break;
      }
      case 'slap': {
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(160, now);
        oscillator.frequency.exponentialRampToValueAtTime(40, now + 0.1);
        envelope.gain.setValueAtTime(0.8, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        oscillator.start(now);
        oscillator.stop(now + 0.11);
        break;
      }
      case 'approve':
      case 'finish': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(440, now);
        oscillator.frequency.setValueAtTime(554.37, now + 0.07);
        oscillator.frequency.setValueAtTime(659.25, now + 0.14);
        envelope.gain.setValueAtTime(0.4, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        oscillator.start(now);
        oscillator.stop(now + 0.36);
        break;
      }
      case 'error':
      case 'annoyed': {
        oscillator.type = 'sawtooth';
        oscillator.frequency.setValueAtTime(260, now);
        oscillator.frequency.setValueAtTime(220, now + 0.08);
        envelope.gain.setValueAtTime(0.4, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        oscillator.start(now);
        oscillator.stop(now + 0.23);
        break;
      }
      case 'gulp': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(380, now);
        oscillator.frequency.exponentialRampToValueAtTime(150, now + 0.12);
        envelope.gain.setValueAtTime(0.6, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        oscillator.start(now);
        oscillator.stop(now + 0.15);
        break;
      }
      case 'tick': {
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(900, now);
        oscillator.frequency.exponentialRampToValueAtTime(400, now + 0.02);
        envelope.gain.setValueAtTime(0.2, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
        oscillator.start(now);
        oscillator.stop(now + 0.025);
        break;
      }
      case 'send': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(320, now);
        oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.12);
        envelope.gain.setValueAtTime(0.4, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        oscillator.start(now);
        oscillator.stop(now + 0.15);
        break;
      }
      case 'love': {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(523.25, now);
        oscillator.frequency.exponentialRampToValueAtTime(659.25, now + 0.1);
        oscillator.frequency.exponentialRampToValueAtTime(783.99, now + 0.2);
        envelope.gain.setValueAtTime(0.3, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        oscillator.start(now);
        oscillator.stop(now + 0.36);
        break;
      }
      default: {
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(440, now);
        envelope.gain.setValueAtTime(0.2, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        oscillator.start(now);
        oscillator.stop(now + 0.07);
        break;
      }
    }
  }
}

export const DockAudioFeedback = new WebAudioFeedbackAdapter();
