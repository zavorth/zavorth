import { useStore } from '@nanostores/react'
import { type FC } from 'react'

import { FOCUS_TREE, QUAD_TREE } from '@/app/contrib/layout-presets'
import { group, split } from '@/components/pane-shell/tree/model'
import { applyLayoutPreset } from '@/components/pane-shell/tree/presets'
import { $activePresetId } from '@/components/pane-shell/tree/store'
import { triggerHaptic } from '@/lib/haptics'
import { GitBranch, GitFork, LayoutDashboard, Maximize } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { $isSideChatOpen, toggleSideChat } from '@/store/side-chat'

export interface MultitaskingSwitcherProps {
  sessionId?: string
  className?: string
}

// 50/50 vertical split preset for side-by-side multitasking
const SPLIT_TREE = split(
  'row',
  [group(['sessions']), group(['workspace']), group(['workspace'])],
  [1, 2.8, 2.8]
)

export const MultitaskingSwitcher: FC<MultitaskingSwitcherProps> = ({
  sessionId,
  className
}) => {
  const activePreset = useStore($activePresetId)
  const isSideChatOpen = useStore($isSideChatOpen)

  const handleApplySingle = () => {
    triggerHaptic('selection')
    applyLayoutPreset('focus', FOCUS_TREE)
  }

  const handleApplySplit = () => {
    triggerHaptic('selection')
    applyLayoutPreset('split', SPLIT_TREE)
  }

  const handleApplyQuad = () => {
    triggerHaptic('selection')
    applyLayoutPreset('quad', QUAD_TREE)
  }

  const handleToggleSideChat = () => {
    triggerHaptic('selection')
    toggleSideChat(sessionId)
  }

  return (
    <div
      aria-label="Multitasking layout presets"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-white/5 bg-[#131418]/90 p-0.5 shadow-xs backdrop-blur-sm',
        className
      )}
      data-slot="multitasking-switcher"
      role="toolbar"
    >
      <button
        aria-label="Single view"
        aria-pressed={activePreset === 'focus'}
        className={cn(
          'flex size-6 items-center justify-center rounded-md text-muted-foreground/60 transition-colors',
          activePreset === 'focus'
            ? 'bg-white/10 text-foreground shadow-xs'
            : 'hover:bg-white/5 hover:text-foreground'
        )}
        onClick={handleApplySingle}
        title="Single View (100%)"
        type="button"
      >
        <Maximize aria-hidden="true" className="size-3.5" />
      </button>

      <button
        aria-label="Split view (50/50)"
        aria-pressed={activePreset === 'split'}
        className={cn(
          'flex size-6 items-center justify-center rounded-md text-muted-foreground/60 transition-colors',
          activePreset === 'split'
            ? 'bg-white/10 text-foreground shadow-xs'
            : 'hover:bg-white/5 hover:text-foreground'
        )}
        onClick={handleApplySplit}
        title="Split View (2 Panes 50/50)"
        type="button"
      >
        <GitBranch aria-hidden="true" className="size-3.5" />
      </button>

      <button
        aria-label="Quad grid view"
        aria-pressed={activePreset === 'quad'}
        className={cn(
          'flex size-6 items-center justify-center rounded-md text-muted-foreground/60 transition-colors',
          activePreset === 'quad'
            ? 'bg-white/10 text-foreground shadow-xs'
            : 'hover:bg-white/5 hover:text-foreground'
        )}
        onClick={handleApplyQuad}
        title="Quad Grid (4 Panes)"
        type="button"
      >
        <LayoutDashboard aria-hidden="true" className="size-3.5" />
      </button>

      <div aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-white/10" />

      <button
        aria-label="Toggle side chat drawer"
        aria-pressed={isSideChatOpen}
        className={cn(
          'flex items-center gap-1.5 h-6 px-1.5 rounded-md text-[0.6875rem] font-medium transition-colors',
          isSideChatOpen
            ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
            : 'text-muted-foreground/70 hover:bg-white/5 hover:text-foreground'
        )}
        onClick={handleToggleSideChat}
        title="Side Chat (Fork-on-read)"
        type="button"
      >
        <GitFork aria-hidden="true" className="size-3.5" />
        <span className="hidden md:inline">Side Chat</span>
      </button>
    </div>
  )
}
