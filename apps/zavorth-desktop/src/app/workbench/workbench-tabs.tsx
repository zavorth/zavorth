import { FileCode, X } from 'lucide-react'
import type { MouseEvent } from 'react'

import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import type { WorkbenchTab } from './types'

interface WorkbenchTabsProps {
  tabs: readonly WorkbenchTab[]
  activeTabId: string | null
  onSelectTab: (id: string) => void
  onCloseTab: (id: string, event: MouseEvent) => void
}

export function WorkbenchTabs({ activeTabId, onCloseTab, onSelectTab, tabs }: WorkbenchTabsProps) {
  const { t } = useI18n()
  const w = t.workbench

  if (tabs.length === 0) {
    return null
  }

  return (
    <div
      aria-label={w.editor}
      className="flex h-9 w-full items-center gap-1 overflow-x-auto border-b border-white/5 bg-zinc-950/60 px-2 backdrop-blur-md"
      role="tablist"
    >
      {tabs.map(tab => {
        const isActive = tab.id === activeTabId

        return (
          <div
            aria-selected={isActive}
            className={cn(
              'group relative flex h-7 items-center gap-2 rounded-t-md border-t border-x px-3 text-xs font-medium transition-all select-none cursor-pointer',
              isActive
                ? 'border-white/10 bg-zinc-900/90 text-emerald-300 shadow-xs'
                : 'border-transparent bg-transparent text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            )}
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            role="tab"
          >
            <FileCode className={cn('size-3.5 shrink-0', isActive ? 'text-emerald-400' : 'text-zinc-500')} />
            <span className="max-w-40 truncate">{tab.name}</span>

            {tab.isDirty && (
              <span
                aria-label={w.unsavedChanges}
                className="size-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
              />
            )}

            <button
              aria-label={w.closeTab}
              className="ml-1 rounded-sm p-0.5 text-zinc-500 opacity-60 transition-opacity hover:bg-white/10 hover:text-zinc-200 hover:opacity-100 group-hover:opacity-100"
              onClick={e => onCloseTab(tab.id, e)}
              type="button"
            >
              <X className="size-3" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
