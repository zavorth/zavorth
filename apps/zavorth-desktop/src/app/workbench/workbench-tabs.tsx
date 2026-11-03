import { IconX } from '@tabler/icons-react'
import type { MouseEvent } from 'react'

import { FileTreeIcon } from '@/components/file-tree-icons'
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
  const w = t.workbench ?? {
    editor: 'Editor',
    unsavedChanges: 'Alterações não salvas',
    closeTab: 'Fechar aba'
  }

  if (tabs.length === 0) {
    return null
  }

  return (
    <div
      aria-label={w.editor}
      className="flex h-9 w-full items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-[#141518]/90 px-2"
      role="tablist"
    >
      {tabs.map(tab => {
        const isActive = tab.id === activeTabId

        return (
          <div
            aria-selected={isActive}
            className={cn(
              'group relative flex h-7 items-center gap-2 rounded-t-md border-t-2 border-x px-3 text-xs font-medium transition-all select-none cursor-pointer',
              isActive
                ? 'border-t-emerald-400 border-x-white/[0.06] bg-[#18191f] text-slate-100 shadow-xs'
                : 'border-t-transparent border-x-transparent bg-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
            )}
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            role="tab"
          >
            <FileTreeIcon isDirectory={false} name={tab.name} size={14} />
            <span className="max-w-40 truncate">{tab.name}</span>

            {tab.isDirty && (
              <span
                aria-label={w.unsavedChanges}
                className="size-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
              />
            )}

            <button
              aria-label={w.closeTab}
              className="ml-1 rounded-sm p-0.5 text-slate-400 opacity-60 transition-opacity hover:bg-white/[0.08] hover:text-slate-100 hover:opacity-100 group-hover:opacity-100"
              onClick={e => onCloseTab(tab.id, e)}
              type="button"
            >
              <IconX className="size-3" stroke={2} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
