import type { ComponentProps, ReactNode } from 'react'

import { SearchField } from '@/components/ui/search-field'
import { ResponsiveTabs } from '@/components/ui/tab-dropdown'
import { cn } from '@/lib/utils'

export interface PageShellTab {
  id: string
  label: string
  meta?: string | number | null
}

interface PageSearchShellProps extends ComponentProps<'section'> {
  children: ReactNode
  tabs?: PageShellTab[]
  activeTab?: string
  onTabChange?: (id: string) => void
  filters?: ReactNode
  onSearchChange: (value: string) => void
  searchPlaceholder: string
  searchHints?: string[]
  searchValue: string
  searchHidden?: boolean
  searchTrailingAction?: ReactNode
}

function ShellNavigationTabs({
  tabs,
  activeTab,
  onTabChange
}: {
  tabs: PageShellTab[]
  activeTab?: string
  onTabChange?: (id: string) => void
}) {
  return (
    <ResponsiveTabs
      onChange={identifier => onTabChange?.(identifier)}
      tabs={tabs}
      value={activeTab ?? tabs[0]?.id ?? ''}
      wideClassName="justify-center"
    />
  )
}

export function PageSearchShell({
  children,
  className,
  tabs,
  activeTab,
  onTabChange,
  filters,
  onSearchChange,
  searchPlaceholder,
  searchHints,
  searchValue,
  searchHidden = false,
  searchTrailingAction,
  ...restProps
}: PageSearchShellProps) {
  const hasTabsConfigured = Boolean(tabs && tabs.length > 0)

  return (
    <section
      {...restProps}
      className={cn('flex h-full min-w-0 flex-col overflow-hidden bg-(--ui-chat-surface-background)', className)}
    >
      <div className="shrink-0">
        {(hasTabsConfigured || !searchHidden) && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-3 pb-2 pt-[calc(var(--titlebar-height)+0.5rem)]">
            <div className="flex min-w-0 items-center justify-start">
              {!searchHidden && (
                <SearchField
                  containerClassName="max-w-[45vw]"
                  hints={searchHints}
                  onChange={onSearchChange}
                  placeholder={searchPlaceholder}
                  value={searchValue}
                />
              )}
            </div>

            <div className="flex min-w-0 items-center justify-center">
              {tabs && hasTabsConfigured && (
                <ShellNavigationTabs activeTab={activeTab} onTabChange={onTabChange} tabs={tabs} />
              )}
            </div>

            <div className="flex min-w-0 items-center justify-end">
              {searchTrailingAction}
            </div>
          </div>
        )}

        {filters && <div className="border-b border-border/40 px-3 pb-2">{filters}</div>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  )
}
