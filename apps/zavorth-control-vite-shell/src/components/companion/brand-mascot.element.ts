import type { ClockPort, MotionPreferencePort, SoundPort, VisibilityPort } from '../../shell/ports.js';
import { drawMascot } from './mascot-canvas.js';
import { MascotAnimator } from './mascot-animator.js';
import { paletteForTheme, type MascotGesture, type MascotMood } from './mascot-pose.types.js';

export type CompanionStatus = 'idle' | 'busy' | 'offline';

export interface CompanionStatusProvider {
  readStatus(): CompanionStatus;
  subscribe(listener: (status: CompanionStatus) => void): () => void;
}

export interface BrandMascotOptions {
  readonly clock: ClockPort;
  readonly visibility: VisibilityPort;
  readonly motion: MotionPreferencePort;
  readonly sound?: SoundPort;
  readonly status?: CompanionStatusProvider;
  readonly size?: number;
  readonly dark?: boolean;
}

const ELEMENT_TAG = 'zv-brand-mascot';

function statusToMood(status: CompanionStatus): MascotMood {
  switch (status) {
    case 'busy':
      return 'processing';
    case 'offline':
      return 'idle';
    case 'idle':
    default:
      return 'idle';
  }
}

class ZavorthBrandMascotElement extends HTMLElement {
  private options: BrandMascotOptions | null = null;
  private readonly animator = new MascotAnimator();
  private canvas: HTMLCanvasElement | null = null;
  private frame = 0;
  private mood: MascotMood = 'idle';
  private gesture: MascotGesture = 'none';
  private gestureStart = 0;
  private lastStatus: CompanionStatus = 'idle';
  private cleanups: Array<() => void> = [];

  public configure(options: BrandMascotOptions): void {
    this.options = options;
    this.mount();
  }

  public setMood(mood: MascotMood): void {
    const previous = this.mood;
    this.mood = mood;
    if (mood === 'success' && previous !== 'success') this.playGesture('celebrate');
    if (mood === 'approval-pending' && previous !== 'approval-pending') this.playGesture('wave');
    this.paintOnce();
  }

  public playGesture(gesture: MascotGesture): void {
    if (!this.options || gesture === 'none') return;
    this.gesture = gesture;
    this.gestureStart = this.options.clock.nowSec();
  }

  public disconnectedCallback(): void {
    this.teardown();
  }

  private mount(): void {
    if (!this.options || this.canvas) return;
    const size = this.options.size ?? 64;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size * 2;
    this.canvas.height = size * 2;
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.appendChild(this.canvas);

    if (this.options.status) {
      const provider = this.options.status;
      this.lastStatus = provider.readStatus();
      this.mood = statusToMood(this.lastStatus);
      this.cleanups.push(
        provider.subscribe((status) => {
          this.lastStatus = status;
          this.setMood(statusToMood(status));
        }),
      );
    }
    this.cleanups.push(this.options.visibility.onChange(() => this.tick()));
    this.tick();
  }

  private teardown(): void {
    cancelAnimationFrame(this.frame);
    for (const cleanup of this.cleanups) {
      try {
        cleanup();
      } catch {
        continue;
      }
    }
    this.cleanups = [];
    this.canvas = null;
  }

  private tick = (): void => {
    if (!this.options || !this.canvas) return;
    if (!this.options.visibility.isVisible()) return;
    this.paintOnce();
    if (this.options.motion.prefersReducedMotion()) return;
    this.frame = requestAnimationFrame(this.tick);
  };

  private paintOnce(): void {
    if (!this.options || !this.canvas) return;
    const context = this.canvas.getContext('2d');
    if (!context) return;
    const size = this.options.size ?? 64;
    context.setTransform(2, 0, 0, 2, 0, 0);
    const pose = this.animator.poseAt(this.options.clock.nowSec(), this.mood, this.gesture, this.gestureStart);
    drawMascot(context, pose, paletteForTheme(this.options.dark ?? true), { size });
  }
}

export function defineZavorthBrandMascot(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthBrandMascotElement);
  }
}

export function mountBrandMascot(host: HTMLElement, options: BrandMascotOptions): ZavorthBrandMascotElement {
  defineZavorthBrandMascot();
  const node = document.createElement(ELEMENT_TAG) as ZavorthBrandMascotElement;
  host.appendChild(node);
  node.configure(options);
  return node;
}
