import { Navigation } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import type { GhostStreamerState } from '@/domain/workbench/streamer/GhostStreamerState'

interface GhostCursorOverlayProps {
  streamerState: GhostStreamerState | null
  lineHeight?: number
  gutterWidth?: number
  topOffset?: number
}

const DEFAULT_LINE_HEIGHT = 20
const DEFAULT_GUTTER_WIDTH = 48
const DEFAULT_TOP_OFFSET = 8

export function GhostCursorOverlay({
  gutterWidth = DEFAULT_GUTTER_WIDTH,
  lineHeight = DEFAULT_LINE_HEIGHT,
  streamerState,
  topOffset = DEFAULT_TOP_OFFSET
}: GhostCursorOverlayProps) {
  if (!streamerState || !streamerState.isActive || !streamerState.range) {
    return null
  }

  const { startLine, endLine } = streamerState.range
  const topPx = (startLine - 1) * lineHeight + topOffset
  const heightPx = Math.max(lineHeight, (endLine - startLine + 1) * lineHeight)
  const pillTopPx = Math.max(4, topPx - 24)

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Translucent active range highlight with ambient glow */}
      <div
        className="absolute right-0 border-l-2 border-sky-400 bg-sky-500/10 shadow-[inset_0_0_24px_rgba(56,189,248,0.12)] transition-all duration-200"
        style={{
          left: `${gutterWidth}px`,
          top: `${topPx}px`,
          height: `${heightPx}px`
        }}
      />

      {/* Floating Ghost Cursor Acrylic Pill */}
      <div
        className="absolute flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-slate-950/90 px-3 py-0.5 font-mono text-[0.6875rem] font-semibold text-sky-400 shadow-[0_4px_18px_rgba(0,0,0,0.8),0_0_12px_rgba(56,189,248,0.35)] backdrop-blur-md transition-all duration-200"
        style={{
          left: `${gutterWidth + 32}px`,
          top: `${pillTopPx}px`
        }}
      >
        <Navigation className="size-3 fill-sky-400 text-sky-400 -rotate-45 shrink-0" />
        <span className="truncate max-w-64">{streamerState.agentLabel}</span>
        <span className="text-zinc-600">·</span>
        <span className="text-sky-300 font-normal">{streamerState.actionText}</span>

        {streamerState.isStreaming && (
          <span className="ml-1 size-1.5 rounded-full bg-sky-400 animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
        )}
      </div>
    </div>
  )
}
