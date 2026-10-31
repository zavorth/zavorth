import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { DecodeText } from '@/components/ui/decode-text'
import { prefersReducedMotion } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'
import { $desktopBoot } from '@/store/boot'
import { $gatewaySwitching } from '@/store/gateway-switch'
import { guidedOnboardingActive } from '@/store/onboarding-gate'
import { $gatewayState } from '@/store/session'

// Decode mechanics live in the shared <DecodeText> primitive
// (components/ui/decode-text.tsx). "CONN" stays legible via prefix={4}.
const TEXT = 'CONNECTING'

// Exit choreography (ms): text fades down + out, hold, then the overlay fades.
const TEXT_OUT_MS = 360
const POST_TEXT_HOLD_MS = 300
const OVERLAY_OUT_MS = 520
// Preview-only: how long to "connect" for, and the pause before replaying.
const PREVIEW_CONNECT_MS = 2600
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
  const gatewayState = useStore($gatewayState)
  const boot = useStore($desktopBoot)
  const gatewaySwitching = useStore($gatewaySwitching)
  const [previewing] = useState(forcedPreview)
  const reduce = prefersReducedMotion()
  // Under reduced motion, skip the multi-phase exit choreography (text-out →
  // hold → overlay fade) and jump straight to gone so the overlay unmounts
  // the instant the gateway opens. E2E screenshots rely on this to avoid
  // catching the overlay mid-fade.
  const [phase, setPhase] = useState<Phase>('live')
  // Once cold boot has completed once, never resurrect the fullscreen overlay
  // — soft gateway switches keep the shell and reskeleton the sidebar instead.
  const coldBootDoneRef = useRef(false)

  if (!boot.running && boot.progress >= 100 && !boot.error) {
    coldBootDoneRef.current = true
  }

  // The full-screen connecting overlay is for initial boot only. After a
  // healthy boot, flaky networks / sleep-wake can drop the socket and flip the
  // gateway state back to closed/error while the app reconnects. Do not cover
  // the chat then — users should still be able to type drafts, open settings,
  // and recover instead of staring at a modal CONNECTING screen.
  const initialBootActive = boot.visible || boot.running || boot.progress < 100

  const connecting =
    !coldBootDoneRef.current && !gatewaySwitching && gatewayState !== 'open' && !boot.error && initialBootActive

  // Latches once we've actually shown the overlay, so the brief frame where
  // gatewayState flips to "open" (connecting -> false) before the exit phase
  // kicks in doesn't unmount us and cause a flash.
  const shownRef = useRef(false)

  if (previewing || connecting) {
    shownRef.current = true
  }

  // Kick off the exit when connected: real connect, or a faked timer in preview.
  useEffect(() => {
    if (phase !== 'live') {
      return
    }

    if (previewing) {
      const id = window.setTimeout(() => setPhase('text-out'), PREVIEW_CONNECT_MS)

      return () => window.clearTimeout(id)
    }

    if (gatewayState === 'open' && shownRef.current) {
      setPhase(reduce ? 'gone' : 'text-out')
    }
  }, [phase, previewing, gatewayState, reduce])

  // Advance the exit choreography: text-out -> overlay-out -> gone.
  useEffect(() => {
    if (phase === 'text-out') {
      const id = window.setTimeout(() => setPhase('overlay-out'), TEXT_OUT_MS + POST_TEXT_HOLD_MS)

      return () => window.clearTimeout(id)
    }

    if (phase === 'overlay-out') {
      const id = window.setTimeout(() => setPhase('gone'), OVERLAY_OUT_MS)

      return () => window.clearTimeout(id)
    }

    // Preview replays so we can keep watching the transition.
    if (phase === 'gone' && previewing) {
      const id = window.setTimeout(() => setPhase('live'), PREVIEW_REPLAY_MS)

      return () => window.clearTimeout(id)
    }
  }, [phase, previewing])

  // Boot failed — BootFailureOverlay owns the screen; don't linger behind it.
  if (boot.error && !previewing) {
    return null
  }

  // Real connect: once the fade finishes, get out of the way for good.
  if (phase === 'gone' && !previewing) {
    return null
  }

  // Never showed (e.g. gateway already up on a warm reload) — stay out.
  if (!previewing && !connecting && !shownRef.current) {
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
        'fixed inset-0 z-(--z-connecting) flex flex-col items-center justify-center bg-(--ui-chat-surface-background) select-none overflow-hidden transition-opacity duration-500 ease-out',
        overlayHidden ? 'pointer-events-none opacity-0' : 'opacity-100'
      )}
      data-glass-opaque=""
    >
      <style>{`
        @keyframes zavorth-ring-pulse {
          0%, 100% {
            transform: scale(0.92);
            opacity: 0.15;
          }
          50% {
            transform: scale(1.08);
            opacity: 0.45;
          }
        }
        @keyframes zavorth-spin-slow {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        @keyframes zavorth-radar-spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(-360deg);
          }
        }
        @keyframes zavorth-glow-breathe {
          0%, 100% {
            opacity: 0.25;
            filter: drop-shadow(0 0 12px rgba(0, 232, 143, 0.2));
          }
          50% {
            opacity: 0.8;
            filter: drop-shadow(0 0 28px rgba(0, 232, 143, 0.55));
          }
        }
      `}</style>

      {/* Atmospheric Ambient Glow Background */}
      <div
        className={cn(
          'pointer-events-none absolute -inset-24 bg-[radial-gradient(ellipse_at_center,rgba(0,232,143,0.08)_0%,transparent_65%)] transition-opacity duration-700 ease-out',
          leaving ? 'opacity-0' : 'opacity-100'
        )}
      />

      {/* Motion Nexus Card */}
      <div
        className={cn(
          'relative flex flex-col items-center justify-center p-8 transition duration-500 ease-out',
          leaving ? 'translate-y-3 scale-95 opacity-0' : 'translate-y-0 scale-100 opacity-100'
        )}
      >
        {/* Animated Cybernetic Orbital Rings */}
        <div className="relative mb-6 flex size-28 items-center justify-center">
          {/* Outer Breathing Halo */}
          <div
            className="absolute inset-0 rounded-full border border-(--theme-primary)/20"
            style={{ animation: reduce ? 'none' : 'zavorth-ring-pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite' }}
          />

          {/* Dotted Tactical Ring */}
          <div
            className="absolute -inset-2 rounded-full border border-dashed border-(--theme-primary)/35"
            style={{ animation: reduce ? 'none' : 'zavorth-radar-spin 16s linear infinite' }}
          />

          {/* Segmented Orbit Ring */}
          <div
            className="absolute inset-2 rounded-full border-t-2 border-r-2 border-(--theme-primary) opacity-70"
            style={{ animation: reduce ? 'none' : 'zavorth-spin-slow 4s linear infinite' }}
          />

          {/* Centerpiece Icon: Sovereign Mascot with Bioluminescent Pulse */}
          <div
            className="relative z-10 flex size-14 items-center justify-center rounded-2xl bg-[#060809]/80 p-2.5 shadow-2xl backdrop-blur-md ring-1 ring-(--theme-primary)/30"
            style={{ animation: reduce ? 'none' : 'zavorth-glow-breathe 2.4s ease-in-out infinite' }}
          >
            <svg
              aria-label="Zavorth"
              className="size-full"
              role="img"
              viewBox="0 0 64 64"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect fill="#00e88f" height="50" opacity=".18" rx="15" width="50" x="7" y="7" />
              <path
                d="M19 19h28L24 45h28"
                fill="none"
                stroke="#00e88f"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="7"
              />
              <circle cx="46" cy="18" fill="#00e88f" r="4" />
            </svg>
          </div>
        </div>

        {/* Dynamic Telemetry Decode Header */}
        <div className="flex flex-col items-center space-y-1.5 text-center">
          <div className="flex items-center space-x-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--theme-primary) opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-(--theme-primary)" />
            </span>
            <DecodeText
              active={phase === 'live' && (previewing || connecting)}
              className="text-(--theme-primary) text-[0.72rem] tracking-[0.45em]"
              cursor
              prefix={4}
              text={TEXT}
            />
          </div>

          <p className="font-mono text-[0.62rem] tracking-[0.25em] text-(--ui-text-quaternary) uppercase">
            Sovereign Agent Fabric
          </p>
        </div>
      </div>
    </div>
  )
}
