import type { ClockPort, I18nPort, MotionPreferencePort, SoundPort, StoragePort, VisibilityPort } from '../../shell/ports.js';
import { drawMascot } from './mascot-canvas.js';
import { MascotAnimator } from './mascot-animator.js';
import { paletteForTheme } from './mascot-pose.types.js';
import { PetCompanionState, petStatusLabel, type PetStatusProvider } from './pet-companion.types.js';

export interface PetCompanionOptions {
  readonly storage: StoragePort;
  readonly provider: PetStatusProvider;
  readonly clock: ClockPort;
  readonly visibility: VisibilityPort;
  readonly motion: MotionPreferencePort;
  readonly i18n: I18nPort;
  readonly sound?: SoundPort;
  readonly size?: number;
  readonly dark?: boolean;
}

const ELEMENT_TAG = 'zv-companion-pet';

class ZavorthCompanionPetElement extends HTMLElement {
  private options: PetCompanionOptions | null = null;
  private readonly animator = new MascotAnimator();
  private state: PetCompanionState | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private label: HTMLElement | null = null;
  private frame = 0;

  public configure(options: PetCompanionOptions): void {
    this.options = options;
    this.state = new PetCompanionState(options.storage, options.provider);
    const snapshot = this.state.load();
    this.mount();
    if (!snapshot.greetedThisLoad) {
      this.state.greet();
      try {
        options.sound?.play('success');
      } catch {
        // Sound is best-effort ambience; the pet works silently.
      }
      this.paintLabel();
    }
  }

  public disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    this.canvas = null;
    this.label = null;
  }

  private mount(): void {
    if (!this.options || this.canvas) return;
    const size = this.options.size ?? 40;
    this.canvas = document.createElement('canvas');
    this.canvas.width = size * 2;
    this.canvas.height = size * 2;
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.label = document.createElement('small');
    this.appendChild(this.canvas);
    this.appendChild(this.label);
    this.paintLabel();
    this.tick();
  }

  private paintLabel(): void {
    if (!this.options || !this.state || !this.label) return;
    const snapshot = this.state.refresh();
    const fallback = petStatusLabel(snapshot.status, snapshot.visits);
    this.label.textContent = this.options.i18n.translate(`pet.status.${snapshot.status}`, fallback);
  }

  private tick = (): void => {
    if (!this.options || !this.canvas || !this.state) return;
    if (!this.options.visibility.isVisible()) return;
    const context = this.canvas.getContext('2d');
    if (context) {
      const size = this.options.size ?? 40;
      context.setTransform(2, 0, 0, 2, 0, 0);
      const snapshot = this.state.refresh();
      const mood = snapshot.status === 'busy' ? 'processing' : 'idle';
      const pose = this.animator.poseAt(this.options.clock.nowSec(), mood, 'none', 0);
      drawMascot(context, pose, paletteForTheme(this.options.dark ?? true), { size });
      const nextLabel = this.options.i18n.translate(
        `pet.status.${snapshot.status}`,
        petStatusLabel(snapshot.status, snapshot.visits),
      );
      if (this.label && this.label.textContent !== nextLabel) this.label.textContent = nextLabel;
    }
    if (!this.options.motion.prefersReducedMotion()) {
      this.frame = requestAnimationFrame(this.tick);
    }
  };
}

export function defineZavorthCompanionPet(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthCompanionPetElement);
  }
}

export function mountCompanionPet(host: HTMLElement, options: PetCompanionOptions): ZavorthCompanionPetElement {
  defineZavorthCompanionPet();
  const node = document.createElement(ELEMENT_TAG) as ZavorthCompanionPetElement;
  host.appendChild(node);
  node.configure(options);
  return node;
}
