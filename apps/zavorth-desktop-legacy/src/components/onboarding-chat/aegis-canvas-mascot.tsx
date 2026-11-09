import { useEffect, useRef } from 'react'

import { AegisOrbBot } from '../../../../../packages/mascot-engine/src/index'

interface AegisCanvasMascotProps {
  className?: string
  size?: number
}

/**
 * AegisCanvasMascot — The authentic live 3D Aegis Sentinel from the Dynamic Island.
 * Boots AegisOrbBot with the same studioWhite luxury ceramic skin used in
 * GatewayConnectingOverlay: white spherical body, lumina cyan stadium eyes,
 * natural conscious gaze loop, and gentle zero-G levitation.
 */
export function AegisCanvasMascot({ className, size = 48 }: AegisCanvasMascotProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<AegisOrbBot | null>(null)
  const rafRef = useRef<number>(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = size * dpr
    canvas.height = size * dpr

    const engine = new AegisOrbBot(canvas, 'studioWhite')
    engineRef.current = engine
    engine.setState('idle')
    engine.badge = null
    engine.opticScanEnabled = false
    engine.cfg.scans = false

    const startTime = performance.now()

    const loop = (now: number) => {
      const elapsed = (now - startTime) / 1000
      const cycle = elapsed % 6.0

      let targetLookX = 0
      let targetLookY = 0
      let targetEyeScale = 1.0

      if (cycle < 2.4) {
        targetLookX = 0.2
        targetLookY = -0.1
        targetEyeScale = 1.0
      } else if (cycle < 4.8) {
        targetLookX = -0.18
        targetLookY = -0.05
        targetEyeScale = 1.01
      } else {
        targetLookX = 0
        targetLookY = 0.02
        targetEyeScale = 1.04
      }

      engine.look.x += (targetLookX - engine.look.x) * 0.045
      engine.look.y += (targetLookY - engine.look.y) * 0.045

      engine.s.oy = Math.sin(elapsed * 1.5) * 0.03
      engine.s.pitch = Math.sin(elapsed * 1.1) * 0.015
      engine.s.roll = Math.sin(elapsed * 0.8) * 0.01
      engine.s.es = targetEyeScale + Math.sin(elapsed * 2.4) * 0.02

      engine.tick()
      engine.draw()

      rafRef.current = requestAnimationFrame(loop)
    }

    rafRef.current = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(rafRef.current)
      engineRef.current = null
    }
  }, [size])

  return (
    <canvas
      ref={canvasRef}
      aria-label="Aegis Sentinel Mascot"
      role="img"
      className={className}
      style={{ width: `${size}px`, height: `${size}px` }}
    />
  )
}
