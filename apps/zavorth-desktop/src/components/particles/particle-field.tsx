import './particle-field.css'

import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

type Range = readonly [min: number, max: number]

const sampleRandomRange = ([min, max]: Range): number => min + Math.random() * (max - min)
const interpolateRange = ([min, max]: Range, ratio: number): number => min + (max - min) * ratio

export interface ParticleFieldConfig {
  count: number
  spawnWindowMs: number
  size: Range
  rise: Range
  duration: Range
  swayAmp: Range
  bank: Range
  swayDuration: Range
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
  subscribe: (callback: (count?: number) => void) => () => void
}

export function createParticleEmitter(): ParticleEmitter {
  const activeListeners = new Set<(count?: number) => void>()

  return {
    burst: count => {
      activeListeners.forEach(listener => listener(count))
    },
    subscribe: listener => {
      activeListeners.add(listener)
      return () => {
        activeListeners.delete(listener)
      }
    }
  }
}

interface ParticleInstance {
  bank: number
  color: string
  delay: number
  duration: number
  expiresAt: number
  id: number
  left: number
  rise: number
  size: number
  swayAmp: number
  swayDelay: number
  swayDuration: number
}

export interface ParticleFieldProps {
  className?: string
  colors: readonly string[]
  config?: Partial<ParticleFieldConfig>
  emitter: ParticleEmitter
  glyph: ReactNode
  style?: CSSProperties
}

let globalParticleSequence = 0

export function ParticleField({
  className,
  colors,
  config: configOverrides,
  emitter,
  glyph,
  style
}: ParticleFieldProps) {
  const mergedConfig = useMemo<ParticleFieldConfig>(
    () => ({ ...DEFAULT_PARTICLE_CONFIG, ...configOverrides }),
    [configOverrides]
  )

  const [activeParticles, setActiveParticles] = useState<ParticleInstance[]>([])
  const cleanupTimerRef = useRef<number | null>(null)

  const planCleanupSchedule = (particles: ParticleInstance[]) => {
    if (cleanupTimerRef.current !== null) {
      window.clearTimeout(cleanupTimerRef.current)
      cleanupTimerRef.current = null
    }

    if (particles.length === 0) {
      return
    }

    const nextExpiration = Math.min(...particles.map(p => p.expiresAt))
    const delayUntilNext = Math.max(16, nextExpiration - performance.now())

    cleanupTimerRef.current = window.setTimeout(() => {
      const currentTime = performance.now()
      setActiveParticles(prev => {
        const remaining = prev.filter(p => p.expiresAt > currentTime)
        planCleanupSchedule(remaining)
        return remaining
      })
    }, delayUntilNext)
  }

  useEffect(() => {
    return () => {
      if (cleanupTimerRef.current !== null) {
        window.clearTimeout(cleanupTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    return emitter.subscribe(requestedCount => {
      const count = requestedCount ?? mergedConfig.count
      const currentTime = performance.now()
      const newBatch: ParticleInstance[] = []

      for (let i = 0; i < count; i += 1) {
        const lifetimeFactor = Math.random()
        const riseTime = interpolateRange(mergedConfig.duration, lifetimeFactor)
        const delayOffset = Math.random() * mergedConfig.spawnWindowMs
        const assignedColor = colors[Math.floor(Math.random() * colors.length)] || 'currentColor'

        globalParticleSequence += 1

        newBatch.push({
          bank: sampleRandomRange(mergedConfig.bank),
          color: assignedColor,
          delay: delayOffset,
          duration: riseTime,
          expiresAt: currentTime + delayOffset + riseTime + 60,
          id: globalParticleSequence,
          left: Math.random() * 100,
          rise: interpolateRange(mergedConfig.rise, lifetimeFactor),
          size: sampleRandomRange(mergedConfig.size),
          swayAmp: sampleRandomRange(mergedConfig.swayAmp),
          swayDelay: -1 * Math.random() * 3000,
          swayDuration: sampleRandomRange(mergedConfig.swayDuration)
        })
      }

      setActiveParticles(currentAlive => {
        const combined = [...currentAlive, ...newBatch].slice(-mergedConfig.maxAlive)
        planCleanupSchedule(combined)
        return combined
      })
    })
  }, [colors, emitter, mergedConfig])

  if (activeParticles.length === 0) {
    return null
  }

  return (
    <div aria-hidden className={cn('particle-field absolute inset-0', className)} style={style}>
      {activeParticles.map(particle => (
        <span
          className="particle"
          key={particle.id}
          style={
            {
              '--particle-color': particle.color,
              '--particle-delay': `${particle.delay}ms`,
              '--particle-duration': `${particle.duration}ms`,
              '--particle-left': `${particle.left}%`,
              '--particle-rise': `${particle.rise}%`,
              '--particle-size': `${particle.size}px`
            } as CSSProperties
          }
        >
          <span
            className="particle__sway"
            style={
              {
                '--particle-bank': `${particle.bank}deg`,
                '--particle-sway-amp': `${particle.swayAmp}px`,
                '--particle-sway-delay': `${particle.swayDelay}ms`,
                '--particle-sway-duration': `${particle.swayDuration}ms`
              } as CSSProperties
            }
          >
            <span className="particle__glyph">{glyph}</span>
          </span>
        </span>
      ))}
    </div>
  )
}
