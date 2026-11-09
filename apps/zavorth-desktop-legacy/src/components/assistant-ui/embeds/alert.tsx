import { cloneElement, isValidElement, type ReactNode } from 'react'

import { AlertCircle, AlertTriangle, type IconComponent, Info, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'

export type AlertType = 'caution' | 'important' | 'note' | 'tip' | 'warning'

interface AlertThemeStyle {
  accentClass: string
  borderClass: string
  icon: IconComponent
  label: string
}

const ALERT_PALETTE_MAP: Record<AlertType, AlertThemeStyle> = {
  caution: {
    accentClass: 'text-rose-600 dark:text-rose-400',
    borderClass: 'border-rose-500/20 bg-rose-500/5',
    icon: AlertTriangle,
    label: 'Caution'
  },
  important: {
    accentClass: 'text-violet-600 dark:text-violet-400',
    borderClass: 'border-violet-500/20 bg-violet-500/5',
    icon: AlertCircle,
    label: 'Important'
  },
  note: {
    accentClass: 'text-blue-600 dark:text-blue-400',
    borderClass: 'border-blue-500/20 bg-blue-500/5',
    icon: Info,
    label: 'Note'
  },
  tip: {
    accentClass: 'text-emerald-600 dark:text-emerald-400',
    borderClass: 'border-emerald-500/20 bg-emerald-500/5',
    icon: Zap,
    label: 'Tip'
  },
  warning: {
    accentClass: 'text-amber-600 dark:text-amber-400',
    borderClass: 'border-amber-500/20 bg-amber-500/5',
    icon: AlertTriangle,
    label: 'Warning'
  }
}

const GFM_ALERT_MARKER_REGEX = /^\s*\[!(note|tip|important|warning|caution)\]\s*\n?/i

class AlertExtractionService {
  public static extractLeadingText(elementNode: ReactNode): string {
    if (typeof elementNode === 'string') {
      return elementNode
    }

    if (typeof elementNode === 'number') {
      return String(elementNode)
    }

    if (Array.isArray(elementNode)) {
      for (const childItem of elementNode) {
        const textSegment = this.extractLeadingText(childItem)
        if (textSegment.trim()) {
          return textSegment
        }
      }
      return ''
    }

    if (isValidElement(elementNode)) {
      return this.extractLeadingText((elementNode.props as { children?: ReactNode }).children)
    }

    return ''
  }

  public static stripLeadingMarker(node: ReactNode, tracker: { isConsumed: boolean }): ReactNode {
    if (tracker.isConsumed) {
      return node
    }

    if (typeof node === 'string') {
      const sanitized = node.replace(GFM_ALERT_MARKER_REGEX, '')
      if (sanitized !== node) {
        tracker.isConsumed = true
        return sanitized
      }
      return node
    }

    if (Array.isArray(node)) {
      return node.map((child, idx) => (
        <span key={`alert-child-${idx}`}>{this.stripLeadingMarker(child, tracker)}</span>
      ))
    }

    if (isValidElement(node)) {
      const childrenPayload = (node.props as { children?: ReactNode }).children
      if (childrenPayload == null) {
        return node
      }

      return cloneElement(node, undefined, this.stripLeadingMarker(childrenPayload, tracker))
    }

    return node
  }

  public static parseAlertBlock(children: ReactNode): { body: ReactNode; type: AlertType } | null {
    const matchedMarker = this.extractLeadingText(children).match(GFM_ALERT_MARKER_REGEX)
    if (!matchedMarker) {
      return null
    }

    const identifiedType = matchedMarker[1]?.toLowerCase() as AlertType
    return {
      body: this.stripLeadingMarker(children, { isConsumed: false }),
      type: identifiedType
    }
  }
}

export const extractAlert = (children: ReactNode): { body: ReactNode; type: AlertType } | null =>
  AlertExtractionService.parseAlertBlock(children)

export interface MarkdownAlertProps {
  children: ReactNode
  type: AlertType
}

export function MarkdownAlert({ children, type }: MarkdownAlertProps) {
  const theme = ALERT_PALETTE_MAP[type]
  const IconComponent = theme.icon

  return (
    <div
      className={cn(
        'my-3 rounded-2xl border p-3.5 backdrop-blur-xl shadow-sm transition-all',
        theme.borderClass,
        '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0'
      )}
      data-slot="aui_markdown-alert"
    >
      <div className={cn('mb-1.5 flex items-center gap-2 text-[0.8125rem] font-semibold tracking-wide', theme.accentClass)}>
        <IconComponent className="size-4 shrink-0" />
        <span>{theme.label}</span>
      </div>
      <div className="text-foreground/90 leading-relaxed text-sm">{children}</div>
    </div>
  )
}
