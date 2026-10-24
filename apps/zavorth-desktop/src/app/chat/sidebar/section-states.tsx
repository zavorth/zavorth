import type { ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Skeleton } from '@/components/ui/skeleton'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import { SidebarRowCluster, SidebarRowShell, SidebarRowStack } from './chrome'

const SKELETON_WIDTHS = ['w-32', 'w-40', 'w-28', 'w-36', 'w-24'] as const

export function SidebarSessionSkeletons(): ReactElement {
  return (
    <SidebarRowStack aria-hidden="true">
      {SKELETON_WIDTHS.map((widthClass, index) => (
        <SidebarRowShell
          actions={<Skeleton className="size-3.5 rounded-sm opacity-60" />}
          key={`${widthClass}-${index}`}
        >
          <SidebarRowCluster>
            <Skeleton className={cn('h-3 rounded-sm', widthClass)} />
          </SidebarRowCluster>
        </SidebarRowShell>
      ))}
    </SidebarRowStack>
  )
}

interface SidebarBlankStateProps {
  onNewProject: () => void
}

export function SidebarBlankState({ onNewProject }: SidebarBlankStateProps): ReactElement {
  const { t } = useI18n()
  const sidebarTranslations = t.sidebar

  return (
    <div className="grid min-h-0 flex-1 place-items-center px-4 text-center">
      <div className="flex flex-col items-center gap-2">
        <Codicon className="text-(--ui-text-quaternary)" name="root-folder" size="1.25rem" />
        <p className="text-xs text-(--ui-text-tertiary)">{sidebarTranslations.noSessions}</p>
        <Button
          className="mt-0.5 text-(--ui-text-secondary)"
          onClick={onNewProject}
          size="sm"
          variant="ghost"
        >
          <Codicon name="add" size="0.75rem" />
          {sidebarTranslations.projects.newButton}
        </Button>
      </div>
    </div>
  )
}

export function SidebarPinnedEmptyState(): ReactElement {
  const { t } = useI18n()

  return (
    <div className="flex min-h-7 items-center gap-1.5 rounded-lg pl-2 text-[0.75rem] text-(--ui-text-tertiary)">
      <span className="grid w-3.5 shrink-0 place-items-center text-(--ui-text-quaternary)">
        <Codicon name="pin" size="0.75rem" />
      </span>
      <span>{t.sidebar.shiftClickHint}</span>
    </div>
  )
}

interface SidebarLoadErrorStateProps {
  onRetry: () => void
}

export function SidebarLoadErrorState({ onRetry }: SidebarLoadErrorStateProps): ReactElement {
  const { t } = useI18n()

  return (
    <div className="grid min-h-16 place-items-center rounded-lg px-2 text-center">
      <div className="flex flex-col items-center gap-2">
        <Codicon className="text-(--ui-text-quaternary)" name="error" size="1rem" />
        <p className="text-xs text-(--ui-text-tertiary)">{t.sidebar.projectLoadFailed}</p>
        <Button className="mt-0.5 text-(--ui-text-secondary)" onClick={onRetry} size="sm" variant="ghost">
          <Codicon name="refresh" size="0.75rem" />
          {t.common.retry}
        </Button>
      </div>
    </div>
  )
}
