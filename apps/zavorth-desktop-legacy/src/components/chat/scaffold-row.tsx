import type { ReactNode, ReactElement } from 'react'
import { DisclosureRow } from '@/components/chat/disclosure-row'

export const SCAFFOLD_LABEL_CLASS =
  'text-[length:var(--conversation-tool-font-size)] leading-(--conversation-line-height) text-(--conversation-scaffold-text)'

export const SCAFFOLD_META_CLASS =
  'shrink-0 text-[0.625rem] tabular-nums text-(--conversation-scaffold-meta)'

export const SCAFFOLD_GLYPH_CLASS =
  'grid size-3.5 shrink-0 place-items-center'

export interface ScaffoldRowProps {
  children: ReactNode
  onToggle?: () => void
  open?: boolean
  trailing?: ReactNode
}

export function ScaffoldRow({
  children,
  onToggle,
  open = false,
  trailing
}: ScaffoldRowProps): ReactElement {
  return (
    <DisclosureRow onToggle={onToggle} open={open} trailing={trailing}>
      <span className="flex min-w-0 items-center gap-1.5">{children}</span>
    </DisclosureRow>
  )
}
