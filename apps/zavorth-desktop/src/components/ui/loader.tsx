/**
 * Zavorth Parametric Motion Loader.
 * High-performance canvas/SVG vector particle animation for complex thinking and processing states.
 */

import { type ComponentProps, useEffect, useRef } from 'react'
import * as React from 'react'

import { cn } from '@/lib/utils'

export const LOADER_TYPES = [
  'original-thinking',
  'thinking-five',
  'thinking-nine',
  'rose-orbit',
  'rose-curve',
  'rose-two',
  'rose-three',
  'rose-four',
  'lissajous-drift',
  'lemniscate-bloom',
  'hypotrochoid-loop',
  'three-petal-spiral',
  'four-petal-spiral',
  'five-petal-spiral',
  'six-petal-spiral',
  'butterfly-phase',
  'cardioid-glow',
  'cardioid-heart',
  'heart-wave',
  'spiral-search',
  'fourier-flow'
] as const

export type LoaderType = (typeof LOADER_TYPES)[number]

interface Coordinate {
  x: number
  y: number
}

interface LoaderCurveSpec {
  durationMs: number
  name: string
  particleCount: number
  point: (fraction: number, scaleFactor: number) => Coordinate
  pulseDurationMs: number
  rotate: boolean
  rotationDurationMs: number
  strokeWidth: number
  trailSpan: number
}

export interface LoaderProps extends Omit<ComponentProps<'div'>, 'children'> {
  label?: string
  pathSteps?: number
  strokeScale?: number
  type?: LoaderType
}

const PI_DOUBLE = Math.PI * 2

function buildBaseCurve(
  name: string,
  options: Partial<LoaderCurveSpec> & Pick<LoaderCurveSpec, 'durationMs' | 'particleCount' | 'pulseDurationMs' | 'strokeWidth' | 'trailSpan'>
): LoaderCurveSpec {
  return {
    name,
    durationMs: options.durationMs,
    particleCount: options.particleCount,
    point: options.point ?? (() => ({ x: 50, y: 50 })),
    pulseDurationMs: options.pulseDurationMs,
    rotate: options.rotate ?? false,
    rotationDurationMs: options.rotationDurationMs ?? 36000,
    strokeWidth: options.strokeWidth,
    trailSpan: options.trailSpan
  }
}

function buildThinkingCurve(name: string, petals: number, options: Pick<LoaderCurveSpec, 'durationMs' | 'particleCount' | 'pulseDurationMs' | 'rotationDurationMs' | 'trailSpan'>): LoaderCurveSpec {
  return {
    ...buildBaseCurve(name, {
      ...options,
      rotate: true,
      strokeWidth: 5.5
    }),
    point(fraction, scaleFactor) {
      const theta = fraction * PI_DOUBLE
      const posX = 7 * Math.cos(theta) - 3 * scaleFactor * Math.cos(petals * theta)
      const posY = 7 * Math.sin(theta) - 3 * scaleFactor * Math.sin(petals * theta)
      return {
        x: 50 + posX * 3.9,
        y: 50 + posY * 3.9
      }
    }
  }
}

function buildRoseCurve(name: string, freq: number, options: Pick<LoaderCurveSpec, 'durationMs' | 'particleCount' | 'pulseDurationMs' | 'strokeWidth' | 'trailSpan'>): LoaderCurveSpec {
  return {
    ...buildBaseCurve(name, {
      ...options,
      rotate: true,
      rotationDurationMs: 28000
    }),
    point(fraction, scaleFactor) {
      const theta = fraction * PI_DOUBLE
      const amplitude = 9.2 + scaleFactor * 0.6
      const rad = amplitude * (0.72 + scaleFactor * 0.28) * Math.cos(freq * theta)
      return {
        x: 50 + Math.cos(theta) * rad * 3.25,
        y: 50 + Math.sin(theta) * rad * 3.25
      }
    }
  }
}

function buildSpiralPetalCurve(name: string, spiralRadius: number, count: number): LoaderCurveSpec {
  return {
    ...buildBaseCurve(name, {
      durationMs: 4600,
      particleCount: count,
      pulseDurationMs: 4200,
      rotate: true,
      rotationDurationMs: 28000,
      strokeWidth: 4.4,
      trailSpan: 0.34
    }),
    point(fraction, scaleFactor) {
      const theta = fraction * PI_DOUBLE
      const innerRad = 1
      const displacement = 3 + scaleFactor * 0.25
      const baseX = (spiralRadius - innerRad) * Math.cos(theta) + displacement * Math.cos(((spiralRadius - innerRad) / innerRad) * theta)
      const baseY = (spiralRadius - innerRad) * Math.sin(theta) - displacement * Math.sin(((spiralRadius - innerRad) / innerRad) * theta)
      const visualScale = 2.2 + scaleFactor * 0.45
      return {
        x: 50 + baseX * visualScale,
        y: 50 + baseY * visualScale
      }
    }
  }
}

function buildCardioidCurve(
  name: string,
  options: {
    a: number
    particleCount: number
    pointFor: (t: number, r: number, scale: number) => Coordinate
    rFor: (t: number, a: number) => number
  }
): LoaderCurveSpec {
  return {
    ...buildBaseCurve(name, {
      durationMs: 6200,
      particleCount: options.particleCount,
      pulseDurationMs: 5200,
      rotationDurationMs: 36000,
      strokeWidth: 4.9,
      trailSpan: 0.36
    }),
    point(fraction, scaleFactor) {
      const theta = fraction * PI_DOUBLE
      const alpha = options.a + scaleFactor * 0.8
      const radius = options.rFor(theta, alpha)
      return options.pointFor(theta, radius, 2.15)
    }
  }
}

const LOADERS: Record<LoaderType, LoaderCurveSpec> = {
  'original-thinking': buildThinkingCurve('Original Thinking', 7, {
    durationMs: 4600,
    particleCount: 64,
    pulseDurationMs: 4200,
    rotationDurationMs: 28000,
    trailSpan: 0.38
  }),
  'thinking-five': buildThinkingCurve('Thinking Five', 5, {
    durationMs: 4600,
    particleCount: 62,
    pulseDurationMs: 4200,
    rotationDurationMs: 28000,
    trailSpan: 0.38
  }),
  'thinking-nine': buildThinkingCurve('Thinking Nine', 9, {
    durationMs: 4700,
    particleCount: 68,
    pulseDurationMs: 4200,
    rotationDurationMs: 30000,
    trailSpan: 0.39
  }),
  'rose-orbit': {
    ...buildBaseCurve('Rose Orbit', {
      durationMs: 5200,
      particleCount: 72,
      pulseDurationMs: 4600,
      rotate: true,
      rotationDurationMs: 28000,
      strokeWidth: 5.2,
      trailSpan: 0.42
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const r = 7 - 2.7 * scaleFactor * Math.cos(7 * t)
      return {
        x: 50 + Math.cos(t) * r * 3.9,
        y: 50 + Math.sin(t) * r * 3.9
      }
    }
  },
  'rose-curve': buildRoseCurve('Rose Curve', 5, {
    durationMs: 5400,
    particleCount: 78,
    pulseDurationMs: 4600,
    strokeWidth: 4.5,
    trailSpan: 0.32
  }),
  'rose-two': buildRoseCurve('Rose Two', 2, {
    durationMs: 5200,
    particleCount: 74,
    pulseDurationMs: 4300,
    strokeWidth: 4.6,
    trailSpan: 0.3
  }),
  'rose-three': buildRoseCurve('Rose Three', 3, {
    durationMs: 5300,
    particleCount: 76,
    pulseDurationMs: 4400,
    strokeWidth: 4.6,
    trailSpan: 0.31
  }),
  'rose-four': buildRoseCurve('Rose Four', 4, {
    durationMs: 5400,
    particleCount: 78,
    pulseDurationMs: 4500,
    strokeWidth: 4.6,
    trailSpan: 0.32
  }),
  'lissajous-drift': {
    ...buildBaseCurve('Lissajous Drift', {
      durationMs: 6000,
      particleCount: 68,
      pulseDurationMs: 5400,
      strokeWidth: 4.7,
      trailSpan: 0.34
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const amp = 24 + scaleFactor * 6
      return {
        x: 50 + Math.sin(3 * t + 1.57) * amp,
        y: 50 + Math.sin(4 * t) * (amp * 0.92)
      }
    }
  },
  'lemniscate-bloom': {
    ...buildBaseCurve('Lemniscate Bloom', {
      durationMs: 5600,
      particleCount: 70,
      pulseDurationMs: 5000,
      rotationDurationMs: 34000,
      strokeWidth: 4.8,
      trailSpan: 0.4
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const scale = 20 + scaleFactor * 7
      const denom = 1 + Math.sin(t) ** 2
      return {
        x: 50 + (scale * Math.cos(t)) / denom,
        y: 50 + (scale * Math.sin(t) * Math.cos(t)) / denom
      }
    }
  },
  'hypotrochoid-loop': {
    ...buildBaseCurve('Hypotrochoid Loop', {
      durationMs: 7600,
      particleCount: 82,
      pulseDurationMs: 6200,
      rotationDurationMs: 42000,
      strokeWidth: 4.6,
      trailSpan: 0.46
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const r = 2.7 + scaleFactor * 0.45
      const d = 4.8 + scaleFactor * 1.2
      const x = (8.2 - r) * Math.cos(t) + d * Math.cos(((8.2 - r) / r) * t)
      const y = (8.2 - r) * Math.sin(t) - d * Math.sin(((8.2 - r) / r) * t)
      return {
        x: 50 + x * 3.05,
        y: 50 + y * 3.05
      }
    }
  },
  'three-petal-spiral': buildSpiralPetalCurve('Three-Petal Spiral', 3, 82),
  'four-petal-spiral': buildSpiralPetalCurve('Four-Petal Spiral', 4, 84),
  'five-petal-spiral': buildSpiralPetalCurve('Five-Petal Spiral', 5, 85),
  'six-petal-spiral': buildSpiralPetalCurve('Six-Petal Spiral', 6, 86),
  'butterfly-phase': {
    ...buildBaseCurve('Butterfly Phase', {
      durationMs: 9000,
      particleCount: 88,
      pulseDurationMs: 7000,
      rotationDurationMs: 50000,
      strokeWidth: 4.4,
      trailSpan: 0.32
    }),
    point(progress, scaleFactor) {
      const t = progress * Math.PI * 12
      const butterfly = Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) - Math.sin(t / 12) ** 5
      const scale = 4.6 + scaleFactor * 0.45
      return {
        x: 50 + Math.sin(t) * butterfly * scale,
        y: 50 + Math.cos(t) * butterfly * scale
      }
    }
  },
  'cardioid-glow': buildCardioidCurve('Cardioid Glow', {
    a: 8.4,
    particleCount: 72,
    pointFor(t, r, scale) {
      return {
        x: 50 + Math.cos(t) * r * scale,
        y: 50 + Math.sin(t) * r * scale
      }
    },
    rFor(t, a) {
      return a * (1 - Math.cos(t))
    }
  }),
  'cardioid-heart': buildCardioidCurve('Cardioid Heart', {
    a: 8.8,
    particleCount: 74,
    pointFor(t, r, scale) {
      return {
        x: 50 - Math.sin(t) * r * scale,
        y: 50 - Math.cos(t) * r * scale
      }
    },
    rFor(t, a) {
      return a * (1 + Math.cos(t))
    }
  }),
  'heart-wave': {
    ...buildBaseCurve('Heart Wave', {
      durationMs: 8400,
      particleCount: 104,
      pulseDurationMs: 5600,
      rotationDurationMs: 22000,
      strokeWidth: 3.9,
      trailSpan: 0.18
    }),
    point(progress, scaleFactor) {
      const root = 3.3
      const xBound = Math.sqrt(root)
      const x = -xBound + progress * xBound * 2
      const safe = Math.max(0, root - x * x)
      const wave = 0.9 * Math.sqrt(safe) * Math.sin(6.4 * Math.PI * x)
      const curve = Math.abs(x) ** (2 / 3)
      const y = curve + wave
      return {
        x: 50 + x * 23.2,
        y: 18 + (1.75 - y) * (24.5 + scaleFactor * 1.5)
      }
    }
  },
  'spiral-search': {
    ...buildBaseCurve('Spiral Search', {
      durationMs: 7800,
      particleCount: 86,
      pulseDurationMs: 6800,
      rotationDurationMs: 44000,
      strokeWidth: 4.3,
      trailSpan: 0.28
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const angle = t * 4
      const radius = 8 + (1 - Math.cos(t)) * (8.5 + scaleFactor * 2.4)
      return {
        x: 50 + Math.cos(angle) * radius,
        y: 50 + Math.sin(angle) * radius
      }
    }
  },
  'fourier-flow': {
    ...buildBaseCurve('Fourier Flow', {
      durationMs: 2200,
      particleCount: 92,
      pulseDurationMs: 2000,
      rotationDurationMs: 15000,
      strokeWidth: 4.2,
      trailSpan: 0.31
    }),
    point(progress, scaleFactor) {
      const t = progress * PI_DOUBLE
      const mix = 1 + scaleFactor * 0.16
      const x = 17 * Math.cos(t) + 7.5 * Math.cos(3 * t + 0.6 * mix) + 3.2 * Math.sin(5 * t - 0.4)
      const y = 15 * Math.sin(t) + 8.2 * Math.sin(2 * t + 0.25) - 4.2 * Math.cos(4 * t - 0.5 * mix)
      return {
        x: 50 + x,
        y: 50 + y
      }
    }
  }
}

export function Loader({
  className,
  label = 'Loading',
  pathSteps = 240,
  role = 'status',
  strokeScale = 1,
  type = 'rose-curve',
  ...restProps
}: LoaderProps): React.JSX.Element {
  const curveConfig = LOADERS[type]
  const svgGroupRef = useRef<SVGGElement | null>(null)
  const particleNodes = useRef<Array<SVGCircleElement | null>>([])
  const pathNode = useRef<SVGPathElement | null>(null)

  useEffect(() => {
    let animId = 0
    const startTimestamp = performance.now()
    const phaseShift = Math.random()
    particleNodes.current.length = curveConfig.particleCount

    const tick = (currentTime: number) => {
      const elapsed = currentTime - startTimestamp
      const progressFraction =
        ((elapsed + phaseShift * curveConfig.durationMs) % curveConfig.durationMs) / curveConfig.durationMs
      const currentScale = calculateDetailScale(elapsed, curveConfig, phaseShift)
      const rotationAngle = calculateRotation(elapsed, curveConfig, phaseShift)

      svgGroupRef.current?.setAttribute('transform', `rotate(${rotationAngle} 50 50)`)
      pathNode.current?.setAttribute('d', constructPathString(curveConfig, currentScale, pathSteps))

      particleNodes.current.forEach((node, idx) => {
        if (!node) return
        const p = calculateParticle(curveConfig, idx, progressFraction, currentScale, strokeScale)
        node.setAttribute('cx', p.x.toFixed(2))
        node.setAttribute('cy', p.y.toFixed(2))
        node.setAttribute('r', p.radius.toFixed(2))
        node.setAttribute('opacity', p.opacity.toFixed(3))
      })

      animId = window.requestAnimationFrame(tick)
    }

    tick(performance.now())
    return () => window.cancelAnimationFrame(animId)
  }, [curveConfig, pathSteps, strokeScale])

  return (
    <div
      data-slot="parametric-loader"
      role={role}
      aria-label={restProps['aria-label'] ?? label}
      className={cn('inline-grid size-10 place-items-center text-primary', className)}
      {...restProps}
    >
      <svg aria-hidden="true" className="size-full overflow-visible" fill="none" viewBox="0 0 100 100">
        <g ref={svgGroupRef}>
          <path
            opacity="0.1"
            ref={pathNode}
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={curveConfig.strokeWidth * strokeScale}
          />
          {Array.from({ length: curveConfig.particleCount }, (_, i) => (
            <circle
              key={`${type}-${i}`}
              fill="currentColor"
              ref={el => {
                particleNodes.current[i] = el
              }}
            />
          ))}
        </g>
      </svg>
    </div>
  )
}

function constructPathString(config: LoaderCurveSpec, scale: number, steps: number): string {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const pt = config.point(i / steps, scale)
    return `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`
  }).join(' ')
}

function calculateDetailScale(ms: number, config: LoaderCurveSpec, shift: number): number {
  const fraction = ((ms + shift * config.pulseDurationMs) % config.pulseDurationMs) / config.pulseDurationMs
  const angle = fraction * PI_DOUBLE
  return 0.52 + ((Math.sin(angle + 0.55) + 1) / 2) * 0.48
}

function calculateParticle(
  config: LoaderCurveSpec,
  index: number,
  progress: number,
  scale: number,
  strokeScale: number
) {
  const offset = index / (config.particleCount - 1)
  const normProgress = (((progress - offset * config.trailSpan) % 1) + 1) % 1
  const pt = config.point(normProgress, scale)
  const fade = (1 - offset) ** 0.56
  return {
    opacity: 0.04 + fade * 0.96,
    radius: (0.9 + fade * 2.7) * strokeScale,
    x: pt.x,
    y: pt.y
  }
}

function calculateRotation(ms: number, config: LoaderCurveSpec, shift: number): number {
  if (!config.rotate) return 0
  return -(((ms + shift * config.rotationDurationMs) % config.rotationDurationMs) / config.rotationDurationMs) * 360
}
