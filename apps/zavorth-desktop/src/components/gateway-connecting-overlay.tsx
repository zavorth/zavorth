import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { BrandMark } from '@/components/brand-mark'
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
      // Under reduced motion, skip the multi-phase exit choreography
      // (text-out → hold → overlay fade) and jump straight to gone so the
      // overlay unmounts the instant the gateway opens. E2E screenshots
      // rely on this to avoid catching the overlay mid-fade.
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

  // The guided first launch has its own opening (the film, then the typed
  // greeting in a small window). "Connecting…" over it, then "Connected to
  // localhost", is the app's boot narrating itself in the middle of the
  // guide's; the guide's surface stays, this one yields. Boot progress still
  // gates the transcript underneath — nothing paints early.
  if (!previewing && guidedOnboardingActive()) {
    return null
  }

  const leaving = phase !== 'live'
  const overlayHidden = phase === 'overlay-out' || phase === 'gone'

  return (
    <div
      className={cn(
        'fixed inset-0 z-(--z-connecting) grid place-items-center bg-[#070a08] transition-all duration-500 ease-out',
        overlayHidden ? 'pointer-events-none opacity-0 scale-[1.02] blur-sm' : 'opacity-100 scale-100 blur-0'
      )}
      // Masks the whole app while booting — must stay filled under window
      // glass or the shell shows through. Contract: `[data-glass-opaque]`
      // in styles.css.
      data-glass-opaque=""
    >
      {/* Ambient specular light: Breathing Zavorth Emerald diffusion */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div className="h-[460px] w-[560px] rounded-full bg-emerald-500/[0.08] blur-[140px] animate-pulse" />
      </div>

      <div
        className={cn(
          'relative flex flex-col items-center justify-center gap-6 transition-all duration-400 ease-out',
          leaving ? 'translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
        )}
      >
        {/* Orbital Motion Ring Node */}
        <div className="relative flex size-20 items-center justify-center">
          {/* Outer rotating gradient ring */}
          <div className="absolute inset-0 rounded-full border border-emerald-500/20 border-t-emerald-400 animate-spin [animation-duration:3s]" />
          {/* Inner reverse rotating dashed ring */}
          <div className="absolute inset-2.5 rounded-full border border-dashed border-emerald-500/30 animate-spin [animation-duration:8s] [animation-direction:reverse]" />
          {/* Glowing core ambient circle */}
          <div className="absolute inset-4 rounded-full bg-emerald-500/15 blur-md animate-pulse" />
          {/* BrandMark mascot centered */}
          <BrandMark className="size-8 select-none drop-shadow-[0_0_12px_rgba(0,232,143,0.4)]" />
        </div>

        {/* Status text & progress bar */}
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            <DecodeText
              active={phase === 'live' && (previewing || connecting)}
              className="font-mono text-xs font-semibold tracking-[0.25em] text-emerald-400"
              cursor
              prefix={4}
              text={TEXT}
            />
          </div>

          {/* Smooth hardware-accelerated motion progress beam */}
          <div className="relative h-[2px] w-48 overflow-hidden rounded-full bg-white/[0.08]">
            <div className="progress-slide absolute inset-y-0 h-full rounded-full bg-gradient-to-r from-emerald-500/0 via-emerald-400 to-emerald-500/0" />
          </div>

          <p className="text-[11px] font-mono text-zinc-500 tracking-wide">
            Establishing secure gateway link...
          </p>
        </div>
      </div>
    </div>
  )
}
