import './particle-field.css';

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

type BoundsPair = readonly [number, number];

function sampleBetween(bounds: BoundsPair): number {
  return bounds[0] + Math.random() * (bounds[1] - bounds[0]);
}

function interpolateBounds(bounds: BoundsPair, ratio: number): number {
  return bounds[0] + (bounds[1] - bounds[0]) * ratio;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface ParticleFieldConfig {
  readonly count: number;
  readonly spawnWindowMs: number;
  readonly size: BoundsPair;
  readonly rise: BoundsPair;
  readonly duration: BoundsPair;
  readonly swayAmp: BoundsPair;
  readonly bank: BoundsPair;
  readonly swayDuration: BoundsPair;
  readonly maxAlive: number;
}

export const DEFAULT_PARTICLE_CONFIG: ParticleFieldConfig = {
  count: 12,
  spawnWindowMs: 550,
  size: [6, 13],
  rise: [6.75, 15.75],
  duration: [320, 700],
  swayAmp: [9, 24],
  bank: [7, 16],
  swayDuration: [1300, 2800],
  maxAlive: 200,
};

export interface ParticleEmitter {
  readonly burst: (count?: number) => void;
  readonly subscribe: (listener: (count?: number) => void) => () => void;
}

export function createParticleEmitter(): ParticleEmitter {
  const listeners = new Set<(count?: number) => void>();
  return {
    burst: (count) => {
      for (const listener of listeners) {
        listener(count);
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

interface HeartParticle {
  readonly id: number;
  readonly leftPct: number;
  readonly sizePx: number;
  readonly tint: string;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly risePct: number;
  readonly swayPx: number;
  readonly tiltDeg: number;
  readonly swayDurationMs: number;
  readonly swayDelayMs: number;
}

let nextHeartId = 1;

function spawnHeartParticle(
  cfg: ParticleFieldConfig,
  palette: readonly string[],
): HeartParticle {
  const easeWeight = Math.random() ** 1.7;
  const swayPeriodMs = Math.round(sampleBetween(cfg.swayDuration));
  const paletteIndex = Math.floor(Math.random() * palette.length);

  return {
    id: nextHeartId++,
    leftPct: 4 + Math.random() * 92,
    sizePx: sampleBetween(cfg.size),
    tint: palette[paletteIndex] ?? '#ffffff',
    delayMs: Math.round(Math.random() * 120),
    durationMs: Math.round(interpolateBounds(cfg.duration, easeWeight)),
    risePct: interpolateBounds(cfg.rise, easeWeight),
    swayPx: sampleBetween(cfg.swayAmp),
    tiltDeg: sampleBetween(cfg.bank),
    swayDurationMs: swayPeriodMs,
    swayDelayMs: -Math.round(Math.random() * swayPeriodMs),
  };
}

const HEART_PALETTE = ['#ff9ec4'] as const;

const PET_HEART_PRESET: Partial<ParticleFieldConfig> = {
  count: 10,
  spawnWindowMs: 450,
  size: [6, 12],
  rise: [98, 118],
  duration: [480, 880],
  swayAmp: [5, 14],
  bank: [6, 14],
};

const PIXEL_HEART_SVG = (
  <svg fill="none" shapeRendering="crispEdges" viewBox="0 0 14 12" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M13.2 0v5.65714h-1.8857v1.88572H9.42857v1.88571H7.54286v1.88573H5.65714V9.42857H3.77143V7.54286H1.88571V5.65714H0V0h5.65714v1.88571h1.88572V0z"
      fill="currentColor"
    />
  </svg>
);

const vibeHeartEmitter = createParticleEmitter();

export function playVibeHearts(count?: number): void {
  vibeHeartEmitter.burst(count);
}

interface HeartEmitterFieldProps {
  readonly emitter: ParticleEmitter;
  readonly glyph: ReactNode;
  readonly colors: readonly string[];
  readonly config?: Partial<ParticleFieldConfig>;
  readonly className?: string;
  readonly style?: CSSProperties;
}

function HeartEmitterField({
  emitter: sourceEmitter,
  glyph,
  colors,
  config,
  className,
  style,
}: HeartEmitterFieldProps) {
  const mergedConfig = useMemo<ParticleFieldConfig>(
    () => ({ ...DEFAULT_PARTICLE_CONFIG, ...config }),
    [config],
  );
  const [items, setItems] = useState<readonly HeartParticle[]>([]);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const activeTimers = timersRef.current;

    const appendOne = () => {
      const created = spawnHeartParticle(mergedConfig, colors);
      setItems((prev) => [...prev, created].slice(-mergedConfig.maxAlive));
    };

    const onBurst = (requested?: number) => {
      const total = Math.max(
        1,
        Math.min(mergedConfig.maxAlive, Math.round(requested ?? mergedConfig.count)),
      );

      if (prefersReducedMotion()) {
        appendOne();
        return;
      }

      for (let idx = 0; idx < total; idx += 1) {
        const timer = setTimeout(() => {
          activeTimers.delete(timer);
          appendOne();
        }, Math.random() * mergedConfig.spawnWindowMs);
        activeTimers.add(timer);
      }
    };

    const detach = sourceEmitter.subscribe(onBurst);
    return () => {
      detach();
      for (const timer of activeTimers) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, [colors, mergedConfig, sourceEmitter]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div aria-hidden className={cn('pet-heart-layer', className)} style={style}>
      {items.map((item) => {
        const vars = {
          '--heart-x': `${item.leftPct}%`,
          '--heart-size': `${item.sizePx}px`,
          '--heart-tint': item.tint,
          '--heart-delay': `${item.delayMs}ms`,
          '--heart-duration': `${item.durationMs}ms`,
          '--heart-rise': item.risePct,
          '--heart-sway': `${item.swayPx}px`,
          '--heart-tilt': `${item.tiltDeg}deg`,
          '--heart-sway-duration': `${item.swayDurationMs}ms`,
          '--heart-sway-delay': `${item.swayDelayMs}ms`,
        } as CSSProperties;

        return (
          <span
            className="pet-heart-node"
            key={item.id}
            onAnimationEnd={(event) => {
              if (event.animationName === 'pet-heart-ascend') {
                setItems((prev) => prev.filter((entry) => entry.id !== item.id));
              }
            }}
            style={vars}
          >
            <span className="pet-heart-drift">
              <span className="pet-heart-icon">{glyph}</span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function PetHeartField({ petW, petH }: { readonly petW: number; readonly petH: number }) {
  return (
    <HeartEmitterField
      colors={HEART_PALETTE}
      config={PET_HEART_PRESET}
      emitter={vibeHeartEmitter}
      glyph={PIXEL_HEART_SVG}
      style={{
        bottom: 0,
        height: Math.max(96, petH),
        left: '50%',
        pointerEvents: 'none',
        position: 'absolute',
        transform: 'translateX(-50%)',
        width: Math.max(90, petW * 1.5),
        zIndex: 2,
      }}
    />
  );
}
