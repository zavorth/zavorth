import type { MascotArtProvider } from './mascot-art';
import type { MascotPalette } from './mascot-palette';
import {
  createMascotPose,
  staticMascotPose,
  type MascotMoodId,
} from './mascot-pose';
import type { MascotColorScheme } from './mascot-palette';
import { MascotAnimator } from './mascot-motion';
import { mascotPaletteForScheme, watchColorScheme } from './mascot-palette';
import { renderMascot } from './mascot-renderer';
import { drawMascot as drawOrbitalMascot } from './mascot-canvas';
import type { MascotPalette as OrbitalPalette } from './mascot-pose.types';

const TAG = 'zavorth-mascot';
const MOOD_EVENT = 'zavorth:mascot-mood';

const moodValues: ReadonlyArray<MascotMoodId> = [
  'idle',
  'processing',
  'browsing',
  'approval-pending',
  'success',
  'greeting',
  'listening',
  'error',
];

function parseMoodId(value: string | null | undefined): MascotMoodId {
  if (!value) return 'idle';
  return (moodValues as ReadonlyArray<string>).includes(value) ? (value as MascotMoodId) : 'idle';
}

function parseSize(value: string | null | undefined): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(24, parsed) : 96;
}

function parseScheme(value: string | null | undefined): MascotColorScheme {
  return value === 'dark' || value === 'light' || value === 'system' ? value : 'system';
}

export class ZavorthMascotElement extends HTMLElement {
  static get observedAttributes(): ReadonlyArray<string> {
    return ['mood', 'size', 'theme-scheme'];
  }

  private canvas: HTMLCanvasElement | null = null;
  private animator: MascotAnimator | null = null;
  private currentMood: MascotMoodId = 'idle';
  private currentSize = 96;
  private currentScheme: MascotColorScheme = 'system';
  private resolvedDark = true;
  private frame = 0;
  private cleanupScheme: (() => void) | null = null;
  private observerRef: IntersectionObserver | null = null;
  private running = false;
  private lastPaintedPose = createMascotPose();

  public connectedCallback(): void {
    if (this.canvas) return;
    const size = parseSize(this.getAttribute('size'));
    this.currentSize = size;

    const canvas = document.createElement('canvas');
    canvas.width = size * 2;
    canvas.height = size * 2;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    this.appendChild(canvas);
    this.canvas = canvas;

    this.animator = new MascotAnimator();
    this.cleanupScheme = watchColorScheme(parseScheme(this.getAttribute('theme-scheme')), (dark) => {
      this.resolvedDark = dark;
      this.paintOnce();
    });

    this.setupObservers();
    this.syncAttributes();
    this.attachMoodListener();
  }

  public disconnectedCallback(): void {
    this.stopAnimation();
    if (this.observerRef) {
      this.observerRef.disconnect();
      this.observerRef = null;
    }
    if (this.cleanupScheme) {
      this.cleanupScheme();
      this.cleanupScheme = null;
    }
    this.canvas = null;
  }

  public attributeChangedCallback(name: string, _oldValue: string | null, _newValue: string | null): void {
    if (!this.canvas) return;
    switch (name) {
      case 'mood':
        this.currentMood = parseMoodId(this.getAttribute('mood'));
        this.animator?.setMood(this.currentMood, this.nowSec());
        break;
      case 'size':
        this.currentSize = parseSize(this.getAttribute('size'));
        break;
      case 'theme-scheme':
        this.currentScheme = parseScheme(this.getAttribute('theme-scheme'));
        break;
      default:
        return;
    }
    this.paintOnce();
  }

  public setMood(mood: MascotMoodId): void {
    this.currentMood = mood;
    this.animator?.setMood(mood, this.nowSec());
    this.paintOnce();
  }

  private nowSec(): number {
    return typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
  }

  private syncAttributes(): void {
    this.currentMood = parseMoodId(this.getAttribute('mood'));
    this.currentSize = parseSize(this.getAttribute('size'));
    this.currentScheme = parseScheme(this.getAttribute('theme-scheme'));
    this.animator?.setMood(this.currentMood, this.nowSec());
  }

  private setupObservers(): void {
    if (!this.canvas) return;
    if (typeof IntersectionObserver === 'undefined') {
      this.startLoop();
      return;
    }

    this.observerRef = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible) {
          this.startLoop();
        } else {
          this.stopAnimation();
        }
      },
      { threshold: 0.1 },
    );
    this.observerRef.observe(this.canvas);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopAnimation();
      }
    });
  }

  private attachMoodListener(): void {
    window.addEventListener(MOOD_EVENT, (event) => {
      const detail = (event as CustomEvent<{ mood?: string }>).detail;
      if (!detail?.mood) return;
      this.setMood(parseMoodId(detail.mood));
    });
  }

  private shouldAnimate(): boolean {
    return (
      typeof window !== 'undefined' &&
      !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) &&
      !document.hidden
    );
  }

  private startLoop(): void {
    if (this.running || !this.canvas || !this.shouldAnimate()) {
      return;
    }
    this.running = true;
    const step = () => {
      this.paintOnce();
      if (this.running) {
        this.frame = window.requestAnimationFrame(step);
      }
    };
    this.frame = window.requestAnimationFrame(step);
  }

  private stopAnimation(): void {
    if (this.frame !== 0) {
      window.cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    this.running = false;
  }

  private paintOnce(): void {
    if (!this.canvas) return;
    const pose = this.shouldAnimate()
      ? this.animator?.poseAt(this.nowSec()) ?? this.lastPaintedPose
      : staticMascotPose(this.currentMood);
    this.lastPaintedPose = pose;
    const palette = mascotPaletteForScheme(this.currentScheme, this.resolvedDark);
    renderMascot({
      canvas: this.canvas,
      pose,
      palette,
      size: this.currentSize,
      art: buildOrbitalMascotArt(),
    });
  }
}

function buildOrbitalMascotArt(): MascotArtProvider {
  return {
    id: 'orbital-companion',
    draw(context, pose, palette, size) {
      const orbitalPalette: OrbitalPalette = {
        body: palette.body,
        bodyDark: palette.bodyDark,
        eye: palette.eye,
        eyeGlow: palette.eyeGlow,
        blush: palette.blush,
        accent: palette.accent,
        ring: palette.ring,
      };
      drawOrbitalMascot(context, pose, orbitalPalette, { size });
    },
  };
}

export function registerZavorthMascot(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(TAG)) {
    customElements.define(TAG, ZavorthMascotElement);
  }
}

export function dispatchMascotMood(mood: MascotMoodId): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(MOOD_EVENT, { detail: { mood } }));
}
