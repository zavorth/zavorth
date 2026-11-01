import { useEffect, useRef } from 'react'

import { ObsidianVelvetEngine } from './ObsidianVelvetEngine'

export function ObsidianVelvetBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<ObsidianVelvetEngine | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return

    const engine = new ObsidianVelvetEngine()
    engineRef.current = engine
    engine.attach(canvasRef.current)

    // Sync initial accent color with OS
    void engine.syncWithOS()

    // Listen to live OS accent color changes if supported by desktop bridge
    const cleanupListener = window.zavorthDesktop?.onAccentColorChanged?.((newColor: string) => {
      engine.setAccentColor(newColor)
    })

    return () => {
      cleanupListener?.()
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  return (
    <canvas
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-screen w-screen select-none"
      id="obsidian-velvet-canvas"
      ref={canvasRef}
    />
  )
}
