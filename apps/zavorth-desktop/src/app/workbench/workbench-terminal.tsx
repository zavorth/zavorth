import { useEffect } from 'react'
import { useStore } from '@nanostores/react'
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronDown,
  IconEraser,
  IconPlus,
  IconTerminal2,
  IconX
} from '@tabler/icons-react'

import { TerminalWorkspace } from '@/app/right-sidebar/terminal/workspace'
import { setTerminalTakeover } from '@/app/right-sidebar/store'
import {
  $activeTerminalId,
  $terminals,
  closeTerminal,
  createTerminal,
  ensureTerminal,
  selectTerminal
} from '@/app/right-sidebar/terminal/terminals'
import { cn } from '@/lib/utils'
import { TerminalFailureBanner } from './terminal/TerminalFailureBanner'

interface WorkbenchTerminalProps {
  height?: number
  isOpen: boolean
  onHeightChange?: (height: number) => void
  onToggle: () => void
}

export function WorkbenchTerminal({
  height = 200,
  isOpen,
  onHeightChange,
  onToggle
}: WorkbenchTerminalProps) {
  const terminals = useStore($terminals)
  const activeTerminalId = useStore($activeTerminalId)

  useEffect(() => {
    if (isOpen) {
      setTerminalTakeover(true)
      ensureTerminal()
    }
  }, [isOpen])

  const handleClearTerminal = () => {
    const activeId = activeTerminalId || terminals[0]?.id
    const api = window.zavorthDesktop?.terminal
    if (activeId && api?.write) {
      void api.write(activeId, 'clear\r')
    }
  }

  const handleToggleMaximize = () => {
    if (onHeightChange) {
      onHeightChange(height >= 380 ? 200 : 420)
    }
  }

  return (
    <div className="flex w-full flex-col border-t border-white/[0.06] bg-[#121316] transition-all select-none">
      {isOpen && onHeightChange && (
        <div
          role="separator"
          aria-orientation="horizontal"
          tabIndex={0}
          onDoubleClick={onToggle}
          onMouseDown={e => {
            e.preventDefault()
            const startY = e.clientY
            const startHeight = height
            document.body.style.cursor = 'row-resize'
            document.body.style.userSelect = 'none'

            const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
              const nextHeight = Math.max(90, Math.min(520, startHeight - (moveEvent.clientY - startY)))
              onHeightChange(nextHeight)
            }
            const onMouseUp = () => {
              document.body.style.cursor = ''
              document.body.style.userSelect = ''
              window.removeEventListener('mousemove', onMouseMove)
              window.removeEventListener('mouseup', onMouseUp)
            }
            window.addEventListener('mousemove', onMouseMove)
            window.addEventListener('mouseup', onMouseUp)
          }}
          className="group relative h-2 -mt-1 w-full shrink-0 cursor-row-resize z-20"
          title="Drag to resize terminal (double-click to collapse)"
        >
          <div className="absolute inset-x-0 top-1 h-px bg-white/[0.06] group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors" />
        </div>
      )}

      {/* Terminal Header Bar */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#141518] px-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <IconTerminal2 className="size-3.5 text-emerald-400/90 shrink-0" stroke={1.5} />

          {/* Terminal Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {terminals.map((term, index) => {
              const isActive = term.id === (activeTerminalId || terminals[0]?.id)
              return (
                <div
                  key={term.id}
                  onClick={() => selectTerminal(term.id)}
                  className={cn(
                    'group flex items-center gap-1.5 px-2 py-0.5 rounded text-[0.6875rem] font-medium transition-all cursor-pointer',
                    isActive
                      ? 'bg-white/[0.08] text-slate-100 border border-white/10 shadow-xs'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                  )}
                >
                  <span className="size-1.5 rounded-full bg-emerald-400/90 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                  <span className="truncate max-w-28">{index + 1}: {term.title.toLowerCase()}</span>
                  {terminals.length > 1 && (
                    <button
                      onClick={e => {
                        e.stopPropagation()
                        closeTerminal(term.id)
                      }}
                      className="ml-0.5 rounded p-0.5 text-slate-500 hover:text-slate-200 hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <IconX className="size-2.5" />
                    </button>
                  )}
                </div>
              )
            })}

            <button
              onClick={() => createTerminal()}
              className="size-5 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
              title="New Terminal"
              type="button"
            >
              <IconPlus className="size-3" stroke={1.5} />
            </button>
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleClearTerminal}
            className="size-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Clear Terminal"
            type="button"
          >
            <IconEraser className="size-3.5" stroke={1.5} />
          </button>

          <button
            onClick={handleToggleMaximize}
            className="size-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
            title={height >= 380 ? 'Restore Height' : 'Maximize Terminal'}
            type="button"
          >
            {height >= 380 ? (
              <IconArrowsMinimize className="size-3.5" stroke={1.5} />
            ) : (
              <IconArrowsMaximize className="size-3.5" stroke={1.5} />
            )}
          </button>

          <button
            onClick={onToggle}
            className="size-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
            title={isOpen ? 'Collapse Terminal' : 'Expand Terminal'}
            type="button"
          >
            <IconChevronDown
              className={cn('size-3.5 transition-transform duration-200', !isOpen && 'rotate-180')}
              stroke={1.5}
            />
          </button>
        </div>
      </div>

      <TerminalFailureBanner />

      {isOpen && (
        <div
          style={{ height: `${height}px` }}
          className="relative min-h-0 w-full overflow-hidden bg-[#121316] px-1 py-0.5"
        >
          <TerminalWorkspace onAddSelectionToChat={() => {}} />
        </div>
      )}
    </div>
  )
}
