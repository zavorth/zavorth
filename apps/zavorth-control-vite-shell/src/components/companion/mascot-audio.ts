/**
 * Procedural 8-bit audio engine for the pixelbot mascot (OpenClaw
 * lobster-pet-audio pattern). Lazily creates an AudioContext on first use;
 * starts muted so the dashboard stays silent unless explicitly enabled.
 */

export type MascotSoundKind =
  | 'keyClick'
  | 'approvalChime'
  | 'successFanfare'
  | 'errorTone'
  | 'pokeTone';

export class ProceduralMascotAudio {
  private context: AudioContext | null = null;
  private muted = true;
  private lastKeyClickSec = 0;

  public enable(): void {
    this.init();
    this.muted = false;
  }

  public disable(): void {
    this.muted = true;
  }

  public get enabled(): boolean {
    return !this.muted;
  }

  private init(): void {
    if (this.context) {
      if (this.context.state === 'suspended') {
        void this.context.resume().catch(() => undefined);
      }
      return;
    }
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      this.context = new Ctor();
    }
  }

  public play(kind: MascotSoundKind, arg?: boolean): void {
    if (this.muted) return;
    this.init();
    if (!this.context) return;
    switch (kind) {
      case 'keyClick':
        this.playKeyClick(arg ?? true);
        break;
      case 'approvalChime':
        this.playApprovalChime();
        break;
      case 'successFanfare':
        this.playSuccessFanfare();
        break;
      case 'errorTone':
        this.playErrorTone();
        break;
      case 'pokeTone':
        this.playPokeTone();
        break;
    }
  }

  private playKeyClick(isLeft: boolean): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    if (now - this.lastKeyClickSec < 0.045) return;
    this.lastKeyClickSec = now;

    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    const baseFreq = isLeft ? 1200 : 1550;
    const jitter = (Math.random() - 0.5) * 200;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq + jitter, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.022);

    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    osc.connect(gain);
    gain.connect(this.context.destination);

    osc.start(now);
    osc.stop(now + 0.025);
  }

  private playApprovalChime(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    const tones = [587.33, 880];
    tones.forEach((freq, idx) => {
      if (!this.context) return;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      const t = now + idx * 0.12;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);

      osc.connect(gain);
      gain.connect(this.context.destination);

      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  private playSuccessFanfare(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      if (!this.context) return;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      const t = now + idx * 0.08;

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

      osc.connect(gain);
      gain.connect(this.context.destination);

      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  private playErrorTone(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.linearRampToValueAtTime(90, now + 0.28);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.context.destination);

    osc.start(now);
    osc.stop(now + 0.32);
  }

  private playPokeTone(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.12);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.context.destination);

    osc.start(now);
    osc.stop(now + 0.15);
  }
}
