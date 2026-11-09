import { useEffect, useRef } from 'react'

const CELEBRATION_GOLD = '#ffd76a'
const INITIAL_BURST_COUNT = 15
const EXPLOSION_VELOCITY = 500
const DRAG_DECAY_RATE = 0.9
const GRAVITY_PULL = 90
const SUNBURST_RAY_COUNT = 24
const GOLD_COLOR_BIAS = 0.6
const MOTE_EMISSION_CADENCE_MS = 333

interface CelebrationStarParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  vrot: number
  phase: number
  twinkle: number
  life: number
  ttl: number
  color: string
  rise: boolean
}

function resolveCssAccentColor(element: HTMLElement): string {
  return getComputedStyle(element).getPropertyValue('--ui-accent').trim() || '#9aa0ff'
}

function renderSparkleShape(context: CanvasRenderingContext2D, size: number, rotation: number, color: string): void {
  context.rotate(rotation)
  context.fillStyle = color

  for (const [radiusX, radiusY] of [
    [size, size * 0.26],
    [size * 0.26, size]
  ]) {
    context.beginPath()
    context.moveTo(0, -radiusY)
    context.lineTo(radiusX, 0)
    context.lineTo(0, radiusY)
    context.lineTo(-radiusX, 0)
    context.closePath()
    context.fill()
  }

  const coreSize = Math.max(1, Math.round(size * 0.4))
  context.fillStyle = '#ffffff'
  context.fillRect(-coreSize / 2, -coreSize / 2, coreSize, coreSize)
}

export function PetStarShower() {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasElementRef.current
    const context = canvas?.getContext('2d')
    const container = canvas?.parentElement

    if (!canvas || !context || !container) {
      return
    }

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return
    }

    const accentColor = resolveCssAccentColor(canvas)
    const deviceRatio = Math.min(window.devicePixelRatio || 1, 3)
    let containerWidth = 0
    let containerHeight = 0
    let centerOriginX = 0
    let centerOriginY = 0

    const updateSurfaceDimensions = () => {
      const bounds = container.getBoundingClientRect()
      containerWidth = bounds.width
      containerHeight = bounds.height
      centerOriginX = containerWidth / 2
      centerOriginY = containerHeight * 0.54
      canvas.width = Math.round(containerWidth * deviceRatio)
      canvas.height = Math.round(containerHeight * deviceRatio)
      context.setTransform(deviceRatio, 0, 0, deviceRatio, 0, 0)
    }

    updateSurfaceDimensions()
    const resizeObserver = new ResizeObserver(updateSurfaceDimensions)
    resizeObserver.observe(container)

    const sampleRandomColor = () =>
      Math.random() < GOLD_COLOR_BIAS ? CELEBRATION_GOLD : Math.random() < 0.5 ? accentColor : '#ffffff'

    const activeParticles: CelebrationStarParticle[] = []

    for (let i = 0; i < INITIAL_BURST_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2
      const particleSpeed = EXPLOSION_VELOCITY * (0.4 + Math.random() * 0.7)
      activeParticles.push({
        x: centerOriginX,
        y: centerOriginY,
        vx: Math.cos(angle) * particleSpeed,
        vy: Math.sin(angle) * particleSpeed,
        size: 3.5 + Math.random() * 5.5,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 8,
        phase: 0,
        twinkle: 0,
        life: 0,
        ttl: 0.8 + Math.random() * 0.7,
        color: sampleRandomColor(),
        rise: false
      })
    }

    const sunburstRays = { life: 0, ttl: 0.9, rot: Math.random() * 6.28 }

    let animationHandle = 0
    let lastTimestamp = performance.now()
    let accumulatorMs = 0
    let isSunburstActive = true

    const simulationTick = (now: number) => {
      animationHandle = requestAnimationFrame(simulationTick)
      const deltaMs = now - lastTimestamp
      lastTimestamp = now
      const deltaSec = Math.min(0.05, deltaMs / 1000)
      const airResistance = Math.pow(DRAG_DECAY_RATE, deltaSec * 60)
      accumulatorMs += deltaMs

      if (accumulatorMs >= MOTE_EMISSION_CADENCE_MS && activeParticles.length < 40) {
        accumulatorMs = 0
        activeParticles.push({
          x: centerOriginX + (Math.random() - 0.5) * containerWidth * 0.85,
          y: centerOriginY + Math.random() * containerHeight * 0.25,
          vx: (Math.random() - 0.5) * 14,
          vy: -(14 + Math.random() * 26),
          size: 2.5 + Math.random() * 3.5,
          rot: Math.random() * 6.28,
          vrot: (Math.random() - 0.5) * 2,
          phase: Math.random() * 6.28,
          twinkle: 5 + Math.random() * 4,
          life: 0,
          ttl: 1.2 + Math.random(),
          color: sampleRandomColor(),
          rise: true
        })
      }

      context.clearRect(0, 0, containerWidth, containerHeight)
      context.globalCompositeOperation = 'lighter'

      if (isSunburstActive) {
        sunburstRays.life += deltaSec
        sunburstRays.rot += deltaSec * 0.6
        const progress = sunburstRays.life / sunburstRays.ttl

        if (progress >= 1) {
          isSunburstActive = false
        } else {
          const rayLength = Math.max(containerWidth, containerHeight) * 0.62 * (1 - (1 - progress) ** 2)
          context.save()
          context.translate(centerOriginX, centerOriginY)
          context.rotate(sunburstRays.rot)

          for (let index = 0; index < SUNBURST_RAY_COUNT; index++) {
            context.rotate((Math.PI * 2) / SUNBURST_RAY_COUNT)
            const alpha = (1 - progress) * 0.3 * (index % 2 ? 0.65 : 1)
            const rayHalfWidth = rayLength * 0.05
            const gradient = context.createLinearGradient(0, 0, 0, -rayLength)
            gradient.addColorStop(0, `rgba(255, 255, 255, ${alpha})`)
            gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
            context.fillStyle = gradient
            context.beginPath()
            context.moveTo(-rayHalfWidth, 0)
            context.lineTo(rayHalfWidth, 0)
            context.lineTo(0, -rayLength)
            context.closePath()
            context.fill()
          }

          context.restore()
        }
      }

      for (let i = activeParticles.length - 1; i >= 0; i--) {
        const particle = activeParticles[i]
        particle.life += deltaSec

        if (particle.rise) {
          particle.vy += 7 * deltaSec
          particle.phase += particle.twinkle * deltaSec
        } else {
          particle.vx *= airResistance
          particle.vy = particle.vy * airResistance + GRAVITY_PULL * deltaSec
        }

        particle.x += particle.vx * deltaSec
        particle.y += particle.vy * deltaSec
        particle.rot += particle.vrot * deltaSec

        if (particle.life >= particle.ttl || particle.y < -12) {
          activeParticles.splice(i, 1)
          continue
        }

        const opacity = particle.rise
          ? Math.min(1, particle.life * 5, (particle.ttl - particle.life) * 3) * (0.45 + 0.55 * Math.abs(Math.sin(particle.phase)))
          : Math.min(1, (particle.ttl - particle.life) * 3)

        context.save()
        context.globalAlpha = opacity
        context.translate(Math.round(particle.x), Math.round(particle.y))
        renderSparkleShape(context, particle.size, particle.rot, particle.color)
        context.restore()
      }

      context.globalCompositeOperation = 'source-over'
    }

    animationHandle = requestAnimationFrame(simulationTick)

    return () => {
      cancelAnimationFrame(animationHandle)
      resizeObserver.disconnect()
    }
  }, [])

  return <canvas className="pointer-events-none absolute inset-0 z-10 h-full w-full" ref={canvasElementRef} />
}
