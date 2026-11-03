/**
 * Sidebar Codex Section
 *
 * Renders the Codices / Notebooks shelf in the desktop sidebar,
 * mirroring the Gemini navigation layout (Screenshot 1).
 */

import React, { memo } from 'react'
import { useNavigate } from 'react-router'
import { useStore } from '@nanostores/react'
import { Codicon } from '@/components/ui/codicon'
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from '@/components/ui/sidebar'
import {
  $codices,
  $activeCodexId,
  selectCodex,
  deleteCodex,
} from '@/store/codex'
import { codexRoute } from '@/app/routes'
import { cn } from '@/lib/utils'

export interface SidebarCodexSectionProps {
  readonly currentPath?: string
}

export const SidebarCodexSection = memo(function SidebarCodexSection({
  currentPath,
}: SidebarCodexSectionProps) {
  const navigate = useNavigate()
  const codices = useStore($codices)
  const activeCodexId = useStore($activeCodexId)

  const handleCreateNew = () => {
    navigate(codexRoute('create'))
  }

  const handleSelect = (id: string) => {
    selectCodex(id)
    navigate(codexRoute(id))
  }

  return (
    <SidebarGroup className="shrink-0 p-0 pb-2 pt-1 border-t border-(--ui-stroke-tertiary)/40">
      <div className="flex items-center justify-between px-2 py-1">
        <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-wider text-(--ui-text-tertiary)">
          Codices
        </SidebarGroupLabel>
      </div>

      <SidebarMenu className="gap-0.5">
        {/* + Novo codex Button (Matching Gemini + Novo notebook) */}
        <SidebarMenuItem>
          <SidebarMenuButton
            type="button"
            onClick={handleCreateNew}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs font-medium text-blue-400 hover:bg-(--ui-control-hover-background) hover:text-blue-300 transition-colors"
          >
            <Codicon name="add" className="size-3.5 shrink-0" />
            <span className="truncate">Novo codex</span>
          </SidebarMenuButton>
        </SidebarMenuItem>

        {/* List of Codices */}
        {codices.map((codex) => {
          const isSelected =
            currentPath?.startsWith('/codex') && codex.id === activeCodexId

          return (
            <SidebarMenuItem key={codex.id} className="group relative">
              <SidebarMenuButton
                type="button"
                onClick={() => handleSelect(codex.id)}
                className={cn(
                  'flex h-7 w-full items-center justify-start gap-2 rounded-md px-2 text-left text-xs transition-colors',
                  isSelected
                    ? 'border border-blue-500/30 bg-(--ui-control-active-background) text-foreground font-medium'
                    : 'text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground'
                )}
              >
                <Codicon
                  name="book"
                  className={cn('size-3.5 shrink-0', isSelected ? 'text-blue-400' : 'text-(--ui-text-tertiary)')}
                />
                <span className="min-w-0 truncate text-[12px]">{codex.title}</span>

                {/* Source count badge - cleanly hidden when hover reveals delete action */}
                {codex.sourceCount > 0 && (
                  <span className="ml-auto rounded-sm px-1.5 py-0.2 text-[10px] font-mono text-(--ui-text-tertiary) opacity-70 transition-opacity group-hover:opacity-0">
                    {codex.sourceCount}
                  </span>
                )}
              </SidebarMenuButton>

              {/* Delete quick action on hover without collision */}
              <button
                type="button"
                title="Excluir codex"
                onClick={(e) => {
                  e.stopPropagation()
                  deleteCodex(codex.id)
                }}
                className="absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center justify-center rounded p-1 text-(--ui-text-tertiary) transition-colors hover:bg-red-500/20 hover:text-red-400"
              >
                <Codicon name="trash" className="size-3" />
              </button>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
    </SidebarGroup>
  )
})
