import type { MascotColorScheme } from './mascot-palette';
import { MascotAnimator } from './mascot-motion';
import { mascotPaletteForScheme, watchColorScheme } from './mascot-palette';
import { renderMascot, type MascotArtProvider } from './mascot-renderer';
import {
  drawPixelbotMascot,
  setPixelPropsVisible,
  PIXELBOT_PALETTES,
  type MascotPalette,
} from './mascot-art-pixelbot';
import { createMascotPose, staticMascotPose, type MascotMoodId } from './mascot-pose';
import { ProceduralMascotAudio } from './mascot-audio';

const TAG = 'zavorth-mascot';
const MOOD_EVENT = 'zavorth:mascot-mood';
const INACTIVITY_SLEEP_SEC = 90;
const TAU = Math.PI * 2;
const cycle = (time: number, period: number): number => {
  const phase = (time / period) % 1;
  return phase < 0 ? phase + 1 : phase;
};

const moodValues: ReadonlyArray<MascotMoodId> = [
  'idle',
  'thinking',
  'coding',
  'browsing',
  'processing',
  'eureka',
  'confused',
  'approval-pending',
  'listening',
  'greeting',
  'success',
  'error',
  'sleeping',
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

function resolvePalette(key: string, fallback: MascotPalette): MascotPalette {
  return key in PIXELBOT_PALETTES
    ? PIXELBOT_PALETTES[key as keyof typeof PIXELBOT_PALETTES] ?? fallback
    : fallback;
}

export class ZavorthMascotElement extends HTMLElement {
  static get observedAttributes(): ReadonlyArray<string> {
    return ['mood', 'size', 'theme-scheme', 'palette', 'audio', 'props'];
  }

  private canvas: HTMLCanvasElement | null = null;
  private animator: MascotAnimator | null = null;
  private audio = new ProceduralMascotAudio();
  private currentMood: MascotMoodId = 'idle';
  private currentSize = 96;
  private currentScheme: MascotColorScheme = 'system';
  private resolvedDark = true;
  private frame = 0;
  private cleanupScheme: (() => void) | null = null;
  private observerRef: IntersectionObserver | null = null;
  private running = false;
  private lastPaintedPose = createMascotPose();
  private lastInteractionSec = 0;
  private inactivityListener: (() => void) | null = null;
  private pointerGazeListener: ((event: PointerEvent) => void) | null = null;
  private pointerGazeIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private mouseGaze: { x: number; y: number } | null = null;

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
    this.attachPokeListener();
    this.attachInactivityTracking();
    this.attachPointerGaze();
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
    if (this.inactivityListener) {
      document.removeEventListener('pointerdown', this.inactivityListener);
      this.inactivityListener = null;
    }
    if (this.pointerGazeListener) {
      document.removeEventListener('pointermove', this.pointerGazeListener);
      this.pointerGazeListener = null;
    }
    if (this.pointerGazeIdleTimer) {
      clearTimeout(this.pointerGazeIdleTimer);
      this.pointerGazeIdleTimer = null;
    }
    this.mouseGaze = null;
    this.canvas = null;
  }

  public attributeChangedCallback(name: string, _oldValue: string | null, _newValue: string | null): void {
    if (!this.canvas) return;
    switch (name) {
      case 'mood': {
        const next = parseMoodId(this.getAttribute('mood'));
        if (next === this.currentMood) return;
        this.playMoodSound(next);
        this.currentMood = next;
        this.lastInteractionSec = this.nowSec();
        this.animator?.setMood(next, this.nowSec());
        break;
      }
      case 'size':
        this.currentSize = parseSize(this.getAttribute('size'));
        break;
      case 'theme-scheme':
        this.currentScheme = parseScheme(this.getAttribute('theme-scheme'));
        break;
      case 'palette':
        this.paintOnce();
        break;
      case 'audio':
        if (this.getAttribute('audio') === 'on') {
          this.audio.enable();
        } else {
          this.audio.disable();
        }
        break;
      case 'props':
        setPixelPropsVisible(this.getAttribute('props') !== 'off');
        this.paintOnce();
        break;
      default:
        return;
    }
    this.paintOnce();
  }

  public setMood(mood: MascotMoodId): void {
    if (mood === this.currentMood) return;
    this.playMoodSound(mood);
    this.currentMood = mood;
    this.lastInteractionSec = this.nowSec();
    this.animator?.setMood(mood, this.nowSec());
    this.paintOnce();
  }

  public enableAudio(): void {
    this.audio.enable();
  }

  public poke(): void {
    this.lastInteractionSec = this.nowSec();
    this.audio.play('pokeTone');
    this.animator?.startGesture('hop', this.nowSec());
    this.paintOnce();
  }

  private playMoodSound(mood: MascotMoodId): void {
    if (mood === 'approval-pending') this.audio.play('approvalChime');
    else if (mood === 'success') this.audio.play('successFanfare');
    else if (mood === 'error') this.audio.play('errorTone');
  }

  private nowSec(): number {
    return typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
  }

  private syncAttributes(): void {
    this.currentMood = parseMoodId(this.getAttribute('mood'));
    this.currentSize = parseSize(this.getAttribute('size'));
    this.currentScheme = parseScheme(this.getAttribute('theme-scheme'));
    if (this.getAttribute('audio') === 'on') this.audio.enable();
    setPixelPropsVisible(this.getAttribute('props') !== 'off');
    this.lastInteractionSec = this.nowSec();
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
      } else {
        this.startLoop();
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

  private attachPokeListener(): void {
    this.addEventListener('pointerdown', () => {
      if (this.currentMood === 'sleeping') {
        this.setMood('idle');
        return;
      }
      this.poke();
    });
  }

  private attachInactivityTracking(): void {
    this.lastInteractionSec = this.nowSec();
    this.inactivityListener = () => {
      this.lastInteractionSec = this.nowSec();
    };
    document.addEventListener('pointerdown', this.inactivityListener);
  }

  // Mouse-following gaze: pointer relative to the mascot, scaled to the same
  // magnitude the autonomous wander uses. After 2.5s without movement the
  // override clears and the animator's wander takes over again.
  private attachPointerGaze(): void {
    const handler = (event: PointerEvent) => {
      if (!this.canvas || !this.shouldAnimate()) return;
      const rect = this.canvas.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist < 2) {
        this.mouseGaze = { x: 0, y: 0 };
      } else {
        const magnitude = Math.min(1, dist / 260);
        this.mouseGaze = { x: (dx / dist) * magnitude, y: (dy / dist) * magnitude * 0.6 };
      }
      if (this.pointerGazeIdleTimer) clearTimeout(this.pointerGazeIdleTimer);
      this.pointerGazeIdleTimer = setTimeout(() => {
        this.mouseGaze = null;
      }, 2500);
    };
    document.addEventListener('pointermove', handler);
    this.pointerGazeListener = handler;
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
    if (!this.canvas || !this.animator) return;
    const nowSec = this.nowSec();
    const asleep = nowSec - this.lastInteractionSec > INACTIVITY_SLEEP_SEC;

    if (asleep && this.currentMood !== 'sleeping') {
      this.currentMood = 'sleeping';
      this.animator.setMood('sleeping', nowSec);
    } else if (!asleep && this.currentMood === 'sleeping') {
      this.currentMood = 'idle';
      this.animator.setMood('idle', nowSec);
    }

    if (this.currentMood === 'coding') {
      // Key-click taps ride the coding mood's 0.2s type cycle, mirroring the
      // studio's basePose sound hooks (which stay out of the pure animator).
      const leftTap = Math.sin(TAU * cycle(nowSec, 0.2));
      const rightTap = Math.cos(TAU * cycle(nowSec, 0.2));
      if (leftTap > 0.85) this.audio.play('keyClick', true);
      else if (rightTap > 0.85) this.audio.play('keyClick', false);
    }

    const pose = this.shouldAnimate()
      ? this.animator.poseAt(nowSec, this.mouseGaze ?? undefined) ?? this.lastPaintedPose
      : staticMascotPose(this.currentMood);
    this.lastPaintedPose = pose;

    const paletteKey = this.getAttribute('palette') || 'zavorth';
    const palette: MascotPalette = resolvePalette(paletteKey, mascotPaletteForScheme(this.currentScheme));
    const art: MascotArtProvider = {
      id: 'pixelbot',
      draw: (context, drawnPose, drawnPalette, size) =>
        drawPixelbotMascot(context, drawnPose, drawnPalette, size, this.currentMood),
    };
    renderMascot({
      canvas: this.canvas,
      pose,
      palette,
      size: this.currentSize,
      art,
      moodId: this.currentMood,
    });
  }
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

export function enableMascotAudio(): void {
  const host = document.querySelector(TAG) as (ZavorthMascotElement | null);
  host?.enableAudio();
}

export function pokeAllMascots(): void {
  document.querySelectorAll(TAG).forEach((node) => {
    const mascot = node as ZavorthMascotElement;
    mascot.poke();
  });
}
