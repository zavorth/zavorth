import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { AegisOrbBot } from '../../../../packages/mascot-engine/src/index'
import { prefersReducedMotion } from '@/hooks/use-media-query'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { $desktopBoot } from '@/store/boot'
import { $gatewaySwitching } from '@/store/gateway-switch'
import { guidedOnboardingActive } from '@/store/onboarding-gate'
import { $gatewayState } from '@/store/session'

// Exit choreography (ms): text fades down + out, hold, then the overlay fades.
const TEXT_OUT_MS = 360
const POST_TEXT_HOLD_MS = 300
const OVERLAY_OUT_MS = 520
// Preview-only: how long to "connect" for, and the pause before replaying.
const PREVIEW_CONNECT_MS = 5200
const PREVIEW_REPLAY_MS = 1100

type Phase = 'live' | 'text-out' | 'overlay-out' | 'gone'

// Dev affordance: a warm Cmd+R reconnects almost instantly, so the overlay
// only flashes. Load with `?connecting=1` to force a looping preview.
function forcedPreview(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') {
    return false
  }

  try {
    return new URLSearchParams(window.location.search).get('connecting') === '1'
  } catch {
    return false
  }
}

export function GatewayConnectingOverlay() {
  const { t } = useI18n()

  const gatewayState = useStore($gatewayState)
  const boot = useStore($desktopBoot)
  const gatewaySwitching = useStore($gatewaySwitching)
  const [previewing] = useState(forcedPreview)
  const reduce = prefersReducedMotion()
  const [phase, setPhase] = useState<Phase>('live')
  const phaseRef = useRef<Phase>(phase)
  phaseRef.current = phase
  const [simulatedStep, setSimulatedStep] = useState<0 | 1 | 2>(0)
  const coldBootDoneRef = useRef(false)

  const orbCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const orbEngineRef = useRef<AegisOrbBot | null>(null)

  if (!boot.running && boot.progress >= 100 && !boot.error) {
    coldBootDoneRef.current = true
  }

  const initialBootActive = boot.visible || boot.running || boot.progress < 100

  const connecting =
    !coldBootDoneRef.current && !gatewaySwitching && gatewayState !== 'open' && !boot.error && initialBootActive

  const shownRef = useRef(false)

  if (previewing || connecting) {
    shownRef.current = true
  }

  // Driven by canonical desktop i18n catalogs across all 37+ locales:
  // Step progression smoothly updates localized status when boot messages are idle.
  useEffect(() => {
    if (phase !== 'live') {
      return
    }

    const start = Date.now()
    const interval = window.setInterval(() => {
      const elapsed = (Date.now() - start) / 1000
      if (elapsed < 2.0) {
        setSimulatedStep(0)
      } else if (elapsed < 4.2) {
        setSimulatedStep(1)
      } else {
        setSimulatedStep(2)
      }
    }, 300)

    return () => window.clearInterval(interval)
  }, [phase])

  // Resolve status string 100% through the unified desktop i18n system:
  // 1. If boot.message has real live progress from Electron/renderer boot (past initial static phase), display it.
  // 2. Otherwise, step through canonical boot steps localized in the active language: starting -> connecting -> loading settings.
  // 3. Upon connection completion, display ready.
  const resolvedStatusMessage = (() => {
    if (phase !== 'live') {
      return t.boot.ready
    }
    if (boot.message && boot.message !== t.boot.ready && boot.phase !== 'renderer.init') {
      return boot.message
    }
    switch (simulatedStep) {
      case 0:
        return t.boot.steps.startingZavorthDesktop
      case 1:
        return t.boot.steps.connectingGateway
      case 2:
      default:
        return t.boot.steps.loadingSettings
    }
  })()

  // Headline dynamically localized to all 37+ supported languages
  const headline = (t.common.connecting || 'Connecting').toUpperCase()

  // Initialize and drive the pristine Aegis Orb Sentinel living motion
  useEffect(() => {
    if (!orbCanvasRef.current) return

    const canvas = orbCanvasRef.current
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const size = 200
    canvas.width = size * dpr
    canvas.height = size * dpr

    // studioWhite renders a luxury ceramic 3D sphere with lumina cyan eyes
    const engine = new AegisOrbBot(canvas, 'studioWhite')
    orbEngineRef.current = engine
    engine.setState('idle')
    engine.badge = null
    // Disable noisy scanlines and technical diagnostic wireframes
    engine.opticScanEnabled = false
    engine.cfg.scans = false

    let animId: number
    const startTime = performance.now()

    const renderLoop = (now: number) => {
      const elapsed = (now - startTime) / 1000

      // Natural conscious gaze tracking:
      // The companion surveys the environment gracefully without jerky jumps
      const cycle = elapsed % 6.0
      let targetLookX = 0
      let targetLookY = 0
      let targetEyeScale = 1.0

      // Conscious gaze tracking: surveys environment, then locks warm attention when ready
      if (phaseRef.current !== 'live') {
        targetLookX = 0
        targetLookY = -0.04
        targetEyeScale = 1.05
      } else if (cycle < 2.4) {
        // Look gently up and right (attentive, curious)
        targetLookX = 0.22
        targetLookY = -0.12
        targetEyeScale = 1.0
      } else if (cycle < 4.8) {
        // Look gently toward left
        targetLookX = -0.2
        targetLookY = -0.06
        targetEyeScale = 1.01
      } else {
        // Look warmly and directly at user
        targetLookX = 0
        targetLookY = 0.02
        targetEyeScale = 1.04
      }

      // Smooth cinematic ease on gaze tracking
      engine.look.x += (targetLookX - engine.look.x) * 0.04
      engine.look.y += (targetLookY - engine.look.y) * 0.04

      // Gentle living zero-G levitation
      engine.s.oy = Math.sin(elapsed * 1.5) * 0.03
      engine.s.pitch = Math.sin(elapsed * 1.1) * 0.015
      engine.s.roll = Math.sin(elapsed * 0.8) * 0.01

      // Subtle breathing pulse on the eye visor
      engine.s.es = targetEyeScale + Math.sin(elapsed * 2.4) * 0.02

      // Render pristine 3D sphere body and eyes
      engine.tick()
      engine.draw()

      animId = requestAnimationFrame(renderLoop)
    }

    animId = requestAnimationFrame(renderLoop)

    return () => {
      cancelAnimationFrame(animId)
      orbEngineRef.current = null
    }
  }, [])

  // Kick off the exit when connected: real connect, or a faked timer in preview.
  useEffect(() => {
    if (phase !== 'live') {
      return
    }

    if (previewing) {
      const connectTimer = window.setTimeout(() => {
        setPhase(reduce ? 'gone' : 'text-out')
      }, PREVIEW_CONNECT_MS)
      return () => window.clearTimeout(connectTimer)
    }

    if (gatewayState === 'open' && shownRef.current) {
      setPhase(reduce ? 'gone' : 'text-out')
    }
  }, [phase, previewing, gatewayState, reduce])

  // Step through the exit phases once triggered.
  useEffect(() => {
    if (phase === 'text-out') {
      // Friendly acknowledgment of successful connection:
      // Aegis blinks in celebration and aligns gaze directly with the user
      orbEngineRef.current?.blink()

      const holdTimer = window.setTimeout(() => {
        setPhase('overlay-out')
      }, TEXT_OUT_MS + POST_TEXT_HOLD_MS)
      return () => window.clearTimeout(holdTimer)
    }

    if (phase === 'overlay-out') {
      const goneTimer = window.setTimeout(() => {
        setPhase('gone')
      }, OVERLAY_OUT_MS)
      return () => window.clearTimeout(goneTimer)
    }

    if (phase === 'gone' && previewing) {
      const replayTimer = window.setTimeout(() => {
        setPhase('live')
      }, PREVIEW_REPLAY_MS)
      return () => window.clearTimeout(replayTimer)
    }
  }, [phase, previewing])

  if (!shownRef.current) {
    return null
  }

  if (phase === 'gone' && !previewing) {
    return null
  }

  if (!previewing && guidedOnboardingActive()) {
    return null
  }

  const leaving = phase !== 'live'
  const overlayHidden = phase === 'overlay-out' || phase === 'gone'

  return (
    <div
      className={cn(
        'fixed inset-0 z-(--z-connecting) flex flex-col items-center justify-center bg-(--ui-chat-surface-background)/95 backdrop-blur-3xl select-none overflow-hidden transition-opacity duration-500 ease-out',
        overlayHidden ? 'pointer-events-none opacity-0' : 'opacity-100'
      )}
      data-glass-opaque=""
    >
      <style>{`
        @keyframes zavorth-luxury-shimmer {
          0% {
            background-position: -200% 0;
          }
          100% {
            background-position: 200% 0;
          }
        }
        @keyframes zavorth-progress-glide {
          0% {
            transform: translateX(-120%);
          }
          100% {
            transform: translateX(360%);
          }
        }
        @keyframes zavorth-ambient-breathe {
          0%, 100% {
            transform: scale(0.94);
            opacity: 0.35;
          }
          50% {
            transform: scale(1.06);
            opacity: 0.65;
          }
        }
        .zavorth-luxury-shimmer {
          background: linear-gradient(
            90deg,
            rgba(255, 255, 255, 0.45) 0%,
            rgba(255, 255, 255, 0.95) 45%,
            #00e88f 70%,
            rgba(255, 255, 255, 0.45) 100%
          );
          background-size: 200% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: zavorth-luxury-shimmer 3.2s ease-in-out infinite;
        }
        .zavorth-progress-glide {
          animation: zavorth-progress-glide 2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        }
        .zavorth-ambient-breathe {
          animation: zavorth-ambient-breathe 4s ease-in-out infinite;
        }
      `}</style>

      {/* Atmospheric Soft Lighting */}
      <div
        className={cn(
          'pointer-events-none absolute -inset-32 bg-[radial-gradient(ellipse_at_center,rgba(0,232,143,0.05)_0%,transparent_60%)] transition-opacity duration-700 ease-out',
          leaving ? 'opacity-0' : 'opacity-100'
        )}
      />

      {/* Centerpiece Stage */}
      <div
        className={cn(
          'relative flex flex-col items-center justify-center p-8 transition duration-500 ease-out',
          leaving ? 'translate-y-3 scale-95 opacity-0' : 'translate-y-0 scale-100 opacity-100'
        )}
      >
        {/* Aegis 3D Sphere Mascot Presentation */}
        <div className="relative mb-6 flex size-52 items-center justify-center">
          {/* Soft Living Radial Glow */}
          <div
            className={cn(
              'pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(0,232,143,0.18)_0%,rgba(0,232,143,0.03)_50%,transparent_75%)] blur-xl',
              !reduce && 'zavorth-ambient-breathe'
            )}
          />

          {/* Soft 3D Floor Shadow */}
          <div className="pointer-events-none absolute bottom-3 h-4 w-32 rounded-full bg-black/40 blur-md" />

          {/* 3D Aegis Canvas Viewport */}
          <canvas
            ref={orbCanvasRef}
            className="relative z-10 size-48 select-none"
            style={{ width: '192px', height: '192px' }}
          />
        </div>

        {/* Clean, Refined Typography & Status strictly through i18n */}
        <div className="flex flex-col items-center space-y-2.5 text-center">
          {/* Shimmering Headline (localized in 37+ languages) */}
          <h2
            aria-label={headline}
            className={cn(
              'select-none text-xs font-semibold tracking-[0.24em] uppercase text-foreground/90',
              !reduce && 'zavorth-luxury-shimmer'
            )}
          >
            {headline}
          </h2>

          {/* Ultra-thin Minimalist Progress Track */}
          <div className="relative h-[2px] w-28 overflow-hidden rounded-full bg-foreground/10">
            <div
              className={cn(
                'zavorth-progress-glide absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-[#00e88f] to-transparent',
                reduce && 'w-full'
              )}
            />
          </div>

          {/* Canonical i18n Subtitle Status */}
          <p className="select-none text-xs font-normal tracking-tight text-muted-foreground/75 transition-all duration-300">
            {resolvedStatusMessage}
          </p>
        </div>
      </div>
    </div>
  )
}
