import { IconX } from '@tabler/icons-react'
import type { MouseEvent } from 'react'

import { FileTreeIcon } from '@/components/file-tree-icons'
import { cn } from '@/lib/utils'

import type { WorkbenchTab } from './types'

interface WorkbenchTabsProps {
  tabs: readonly WorkbenchTab[]
  activeTabId: string | null
  onSelectTab: (id: string) => void
  onCloseTab: (id: string, event: MouseEvent) => void
}

export function WorkbenchTabs({ activeTabId, onCloseTab, onSelectTab, tabs }: WorkbenchTabsProps) {
  if (tabs.length === 0) {
    return null
  }

  return (
    <div
      aria-label="Editor Tabs"
      className="flex h-9 w-full items-center gap-0 overflow-x-auto bg-[#121215] text-slate-300 select-none scrollbar-none"
      role="tablist"
    >
      {tabs.map(tab => {
        const isActive = tab.id === activeTabId

        return (
          <div
            aria-selected={isActive}
            className={cn(
              'group relative flex h-9 items-center gap-2 border-r border-white/[0.04] px-3.5 text-xs font-normal transition-all cursor-pointer',
              isActive
                ? 'bg-[#18181b] text-slate-100 border-t border-t-emerald-400'
                : 'bg-[#121215] text-slate-400 hover:bg-[#161619] hover:text-slate-200'
            )}
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            role="tab"
          >
            <FileTreeIcon isDirectory={false} name={tab.name} size={14} />
            <span className="max-w-44 truncate">{tab.name}</span>

            {tab.isDirty ? (
              <span
                aria-label="Unsaved Changes"
                className="size-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
              />
            ) : (
              <button
                aria-label="Close Tab"
                className="ml-1 rounded-sm p-0.5 text-slate-500 opacity-0 group-hover:opacity-100 hover:bg-white/[0.08] hover:text-slate-200 transition-all cursor-pointer"
                onClick={e => onCloseTab(tab.id, e)}
                type="button"
              >
                <IconX className="size-3" stroke={2} />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
