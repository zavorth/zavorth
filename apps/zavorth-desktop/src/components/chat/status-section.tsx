import './status-stack.css'
import { type ReactNode, useState, type ReactElement } from 'react'
import { DisclosureCaret } from '@/components/ui/disclosure-caret'

export interface StatusSectionProps {
  accessory?: ReactNode
  children: ReactNode
  collapsedIndicator?: ReactNode
  defaultCollapsed?: boolean
  preview?: ReactNode
  icon?: ReactNode
  label: ReactNode
}

export function StatusSection({
  accessory,
  children,
  collapsedIndicator,
  defaultCollapsed = true,
  icon,
  label,
  preview
}: StatusSectionProps): ReactElement {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed)

  return (
    <div data-slot="status-section">
      <div className="status-section-header flex items-center gap-1 pr-1">
        <button
          aria-expanded={!isCollapsed}
          className="status-section-trigger flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left text-xs font-normal text-muted-foreground/92 transition-colors hover:text-foreground/90"
          onClick={() => setIsCollapsed(openState => !openState)}
          type="button"
        >
          <DisclosureCaret className="shrink-0" open={!isCollapsed} size="1em" />
          {icon && <span className="status-section-icon flex shrink-0 items-center">{icon}</span>}
          <span className="min-w-0 truncate">{label}</span>
          {collapsedIndicator && (
            <span className="flex shrink-0 items-center">{collapsedIndicator}</span>
          )}
        </button>
        {accessory && <div className="flex shrink-0 items-center gap-1">{accessory}</div>}
      </div>
      {(!isCollapsed || preview) && (
        <div className="status-section-body">{isCollapsed ? preview : children}</div>
      )}
    </div>
  )
}
