import './particle-field.css'

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

type NumericRange = readonly [min: number, max: number]

const randomRange = ([min, max]: NumericRange): number => min + Math.random() * (max - min)
const lerpRange = ([min, max]: NumericRange, t: number): number => min + (max - min) * t

export interface ParticleFieldConfig {
  count: number
  spawnWindowMs: number
  size: NumericRange
  rise: NumericRange
  duration: NumericRange
  swayAmp: NumericRange
  bank: NumericRange
  swayDuration: NumericRange
  maxAlive: number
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
  maxAlive: 200
}

export interface ParticleEmitter {
  burst: (count?: number) => void
  subscribe: (handler: (count?: number) => void) => () => void
}

export function createParticleEmitter(): ParticleEmitter {
  const subscribers = new Set<(count?: number) => void>()

  return {
    burst: count => subscribers.forEach(fn => fn(count)),
    subscribe: handler => {
      subscribers.add(handler)
      return () => {
        subscribers.delete(handler)
      }
    }
  }
}

interface ParticleInstance {
  id: number
  leftPct: number
  size: number
  color: string
  delayMs: number
  durationMs: number
  rise: number
  swayAmp: number
  bank: number
  swayDurationMs: number
  swayDelayMs: number
}

let particleSequenceId = 1

function createParticle(config: ParticleFieldConfig, colors: readonly string[]): ParticleInstance {
  const lifetimeWeight = Math.random() ** 1.7
  const swayDurationMs = Math.round(randomRange(config.swayDuration))

  return {
    id: particleSequenceId++,
    leftPct: 4 + Math.random() * 92,
    size: randomRange(config.size),
    color: colors[Math.floor(Math.random() * colors.length)] || '#ffffff',
    delayMs: Math.round(Math.random() * 120),
    durationMs: Math.round(lerpRange(config.duration, lifetimeWeight)),
    rise: lerpRange(config.rise, lifetimeWeight),
    swayAmp: randomRange(config.swayAmp),
    bank: randomRange(config.bank),
    swayDurationMs,
    swayDelayMs: -Math.round(Math.random() * swayDurationMs)
  }
}

const checkReducedMotion = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

export interface ParticleFieldProps {
  emitter: ParticleEmitter
  glyph: ReactNode
  colors: readonly string[]
  config?: Partial<ParticleFieldConfig>
  className?: string
  style?: CSSProperties
}

export function ParticleField({ emitter, glyph, colors, config, className, style }: ParticleFieldProps) {
  const resolvedConfig = useMemo(() => ({ ...DEFAULT_PARTICLE_CONFIG, ...config }), [config])
  const [particles, setParticles] = useState<ParticleInstance[]>([])
  const activeTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  useEffect(() => {
    const timerSet = activeTimers.current
    const pushParticle = () => {
      setParticles(prev => [...prev, createParticle(resolvedConfig, colors)].slice(-resolvedConfig.maxAlive))
    }

    const handleBurst = (count?: number) => {
      const burstSize = Math.max(1, Math.min(resolvedConfig.maxAlive, Math.round(count ?? resolvedConfig.count)))

      if (checkReducedMotion()) {
        pushParticle()
        return
      }

      for (let i = 0; i < burstSize; i++) {
        const timerId = setTimeout(() => {
          timerSet.delete(timerId)
          pushParticle()
        }, Math.random() * resolvedConfig.spawnWindowMs)

        timerSet.add(timerId)
      }
    }

    const unsubscribe = emitter.subscribe(handleBurst)

    return () => {
      unsubscribe()
      timerSet.forEach(clearTimeout)
      timerSet.clear()
    }
  }, [colors, emitter, resolvedConfig])

  const dismissParticle = (id: number) => {
    setParticles(prev => prev.filter(p => p.id !== id))
  }

  if (particles.length === 0) {
    return null
  }

  return (
    <div aria-hidden className={cn('particle-field', className)} style={style}>
      {particles.map(p => (
        <span
          className="particle"
          key={p.id}
          onAnimationEnd={event => {
            if (event.animationName === 'particle-rise' || event.animationName === 'particle-flash') {
              dismissParticle(p.id)
            }
          }}
          style={
            {
              '--particle-left': `${p.leftPct}%`,
              '--particle-size': `${p.size}px`,
              '--particle-color': p.color,
              '--particle-delay': `${p.delayMs}ms`,
              '--particle-duration': `${p.durationMs}ms`,
              '--particle-rise': p.rise,
              '--particle-sway': `${p.swayAmp}px`,
              '--particle-bank': `${p.bank}deg`,
              '--particle-sway-duration': `${p.swayDurationMs}ms`,
              '--particle-sway-delay': `${p.swayDelayMs}ms`
            } as CSSProperties
          }
        >
          <span className="particle__sway">
            <span className="particle__glyph">{glyph}</span>
          </span>
        </span>
      ))}
    </div>
  )
}
