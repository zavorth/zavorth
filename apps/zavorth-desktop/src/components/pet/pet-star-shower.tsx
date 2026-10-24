import { useEffect, useRef } from 'react'

const GOLD_COLOR = '#ffd76a'
const PARTICLE_BURST_COUNT = 15
const INITIAL_BURST_VELOCITY = 500
const VELOCITY_DECAY_RATE = 0.9
const GRAVITY_ACCELERATION = 90
const GOD_RAY_COUNT = 24
const GOLD_COLOR_MIX_RATIO = 0.6
const MOTE_SPAWN_INTERVAL_MS = 333

interface StarParticle {
  color: string
  life: number
  phase: number
  rise: boolean
  rot: number
  size: number
  ttl: number
  twinkle: number
  vrot: number
  vx: number
  vy: number
  x: number
  y: number
}

function resolveAccentColor(targetElement: HTMLElement): string {
  return getComputedStyle(targetElement).getPropertyValue('--ui-accent').trim() || '#9aa0ff'
}

function drawSparkleGlyph(
  context: CanvasRenderingContext2D,
  size: number,
  rotationAngle: number,
  fillColor: string
): void {
  context.rotate(rotationAngle)
  context.fillStyle = fillColor

  const dimensions = [
    [size, size * 0.26],
    [size * 0.26, size]
  ]

  for (let i = 0; i < dimensions.length; i += 1) {
    const [rx, ry] = dimensions[i]
    context.beginPath()
    context.moveTo(0, -ry)
    context.lineTo(rx, 0)
    context.lineTo(0, ry)
    context.lineTo(-rx, 0)
    context.closePath()
    context.fill()
  }

  const innerCore = Math.max(1, Math.round(size * 0.4))
  context.fillStyle = '#fff'
  context.fillRect(-innerCore / 2, -innerCore / 2, innerCore, innerCore)
}

export function PetStarShower() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const parentContainer = canvas?.parentElement

    if (!canvas || !context || !parentContainer) {
      return
    }

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return
    }

    const themeAccent = resolveAccentColor(canvas)
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 3)
    let containerWidth = 0
    let containerHeight = 0
    let originX = 0
    let originY = 0

    const updateCanvasBounds = () => {
      const bounds = parentContainer.getBoundingClientRect()
      containerWidth = bounds.width
      containerHeight = bounds.height
      originX = containerWidth / 2
      originY = containerHeight * 0.54
      canvas.width = Math.round(containerWidth * pixelRatio)
      canvas.height = Math.round(containerHeight * pixelRatio)
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    }

    updateCanvasBounds()
    const resizeObserver = new ResizeObserver(updateCanvasBounds)
    resizeObserver.observe(parentContainer)

    const sampleColor = () =>
      Math.random() < GOLD_COLOR_MIX_RATIO ? GOLD_COLOR : Math.random() < 0.5 ? themeAccent : '#ffffff'

    const activeStars: StarParticle[] = []

    for (let i = 0; i < PARTICLE_BURST_COUNT; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = INITIAL_BURST_VELOCITY * (0.4 + Math.random() * 0.7)
      activeStars.push({
        color: sampleColor(),
        life: 0,
        phase: 0,
        rise: false,
        rot: Math.random() * 6.28,
        size: 3.5 + Math.random() * 5.5,
        ttl: 0.8 + Math.random() * 0.7,
        twinkle: 0,
        vrot: (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        x: originX,
        y: originY
      })
    }

    const sunburstRays = { life: 0, rot: Math.random() * 6.28, ttl: 0.9 }
    let animationFrameHandle = 0
    let lastTimestamp = performance.now()
    let accumulatedTime = 0
    let areRaysActive = true

    const renderLoop = (currentTimestamp: number) => {
      animationFrameHandle = requestAnimationFrame(renderLoop)
      const elapsedMilliseconds = currentTimestamp - lastTimestamp
      lastTimestamp = currentTimestamp
      const deltaSeconds = Math.min(0.05, elapsedMilliseconds / 1000)
      const decayFactor = Math.pow(VELOCITY_DECAY_RATE, deltaSeconds * 60)
      accumulatedTime += elapsedMilliseconds

      if (accumulatedTime >= MOTE_SPAWN_INTERVAL_MS && activeStars.length < 40) {
        accumulatedTime = 0
        activeStars.push({
          color: sampleColor(),
          life: 0,
          phase: Math.random() * 6.28,
          rise: true,
          rot: Math.random() * 6.28,
          size: 2.5 + Math.random() * 3.5,
          ttl: 1.2 + Math.random(),
          twinkle: 5 + Math.random() * 4,
          vrot: (Math.random() - 0.5) * 2,
          vx: (Math.random() - 0.5) * 14,
          vy: -(14 + Math.random() * 26),
          x: originX + (Math.random() - 0.5) * containerWidth * 0.85,
          y: originY + Math.random() * containerHeight * 0.25
        })
      }

      context.clearRect(0, 0, containerWidth, containerHeight)
      context.globalCompositeOperation = 'lighter'

      if (areRaysActive) {
        sunburstRays.life += deltaSeconds
        sunburstRays.rot += deltaSeconds * 0.6
        const progress = sunburstRays.life / sunburstRays.ttl

        if (progress >= 1) {
          areRaysActive = false
        } else {
          const rayLength = Math.max(containerWidth, containerHeight) * 0.62 * (1 - (1 - progress) ** 2)
          context.save()
          context.translate(originX, originY)
          context.rotate(sunburstRays.rot)

          for (let r = 0; r < GOD_RAY_COUNT; r += 1) {
            context.rotate((Math.PI * 2) / GOD_RAY_COUNT)
            const alphaVal = (1 - progress) * 0.3 * (r % 2 ? 0.65 : 1)
            const rayWidth = rayLength * 0.05
            const gradient = context.createLinearGradient(0, 0, 0, -rayLength)
            gradient.addColorStop(0, `rgba(255,255,255,${alphaVal})`)
            gradient.addColorStop(1, 'rgba(255,255,255,0)')
            context.fillStyle = gradient
            context.beginPath()
            context.moveTo(-rayWidth, 0)
            context.lineTo(rayWidth, 0)
            context.lineTo(0, -rayLength)
            context.closePath()
            context.fill()
          }

          context.restore()
        }
      }

      for (let sIndex = activeStars.length - 1; sIndex >= 0; sIndex -= 1) {
        const star = activeStars[sIndex]
        star.life += deltaSeconds

        if (star.rise) {
          star.vy += 7 * deltaSeconds
          star.phase += star.twinkle * deltaSeconds
        } else {
          star.vx *= decayFactor
          star.vy = star.vy * decayFactor + GRAVITY_ACCELERATION * deltaSeconds
        }

        star.x += star.vx * deltaSeconds
        star.y += star.vy * deltaSeconds
        star.rot += star.vrot * deltaSeconds

        if (star.life >= star.ttl || star.y < -12) {
          activeStars.splice(sIndex, 1)
          continue
        }

        const opacity = star.rise
          ? Math.min(1, star.life * 5, (star.ttl - star.life) * 3) * (0.45 + 0.55 * Math.abs(Math.sin(star.phase)))
          : Math.min(1, (star.ttl - star.life) * 3)

        context.save()
        context.globalAlpha = opacity
        context.translate(Math.round(star.x), Math.round(star.y))
        drawSparkleGlyph(context, star.size, star.rot, star.color)
        context.restore()
      }

      context.globalCompositeOperation = 'source-over'
    }

    animationFrameHandle = requestAnimationFrame(renderLoop)

    return () => {
      cancelAnimationFrame(animationFrameHandle)
      resizeObserver.disconnect()
    }
  }, [])

  return <canvas className="pointer-events-none absolute inset-0 z-10 h-full w-full" ref={canvasRef} />
}
