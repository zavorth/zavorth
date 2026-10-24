import type { ReactElement } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'

interface SidebarLoadMoreRowProps {
  step: number
  onClick: () => void
  loading?: boolean
}

export function SidebarLoadMoreRow({
  step,
  onClick,
  loading = false
}: SidebarLoadMoreRowProps): ReactElement {
  const { t } = useI18n()
  const buttonDescription = loading
    ? t.sidebar.loading
    : step > 0
      ? t.sidebar.loadCount(step)
      : t.sidebar.loadMore

  return (
    <Tip label={buttonDescription}>
      <button
        aria-label={buttonDescription}
        className="mr-2 ml-auto grid size-5 place-items-center rounded-sm bg-transparent text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent disabled:hover:text-(--ui-text-tertiary)"
        disabled={loading}
        onClick={onClick}
        type="button"
      >
        {loading ? (
          <GlyphSpinner ariaLabel={buttonDescription} className="text-[0.75rem]" />
        ) : (
          <Codicon name="ellipsis" size="0.75rem" />
        )}
      </button>
    </Tip>
  )
}
