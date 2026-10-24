import { cloneElement, isValidElement, type ReactNode } from 'react'

import { AlertCircle, AlertTriangle, type IconComponent, Info, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'

export type AlertType = 'caution' | 'important' | 'note' | 'tip' | 'warning'

interface AlertDescriptor {
  accent: string
  icon: IconComponent
  label: string
}

const ALERT_CONFIG: Record<AlertType, AlertDescriptor> = {
  caution: { accent: 'text-rose-600 dark:text-rose-400', icon: AlertTriangle, label: 'Caution' },
  important: { accent: 'text-violet-600 dark:text-violet-400', icon: AlertCircle, label: 'Important' },
  note: { accent: 'text-blue-600 dark:text-blue-400', icon: Info, label: 'Note' },
  tip: { accent: 'text-emerald-600 dark:text-emerald-400', icon: Zap, label: 'Tip' },
  warning: { accent: 'text-amber-600 dark:text-amber-400', icon: AlertTriangle, label: 'Warning' }
}

const ALERT_TOKEN_RE = /^\s*\[!(note|tip|important|warning|caution)\]\s*\n?/i

function extractFirstTextNode(node: ReactNode): string {
  if (typeof node === 'string') {
    return node
  }
  if (typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const text = extractFirstTextNode(child)
      if (text.trim()) {
        return text
      }
    }
    return ''
  }
  if (isValidElement(node)) {
    return extractFirstTextNode((node.props as { children?: ReactNode }).children)
  }
  return ''
}

function removeAlertMarker(node: ReactNode, status: { processed: boolean }): ReactNode {
  if (status.processed) {
    return node
  }

  if (typeof node === 'string') {
    const stripped = node.replace(ALERT_TOKEN_RE, '')
    if (stripped !== node) {
      status.processed = true
      return stripped
    }
    return node
  }

  if (Array.isArray(node)) {
    return node.map((child, index) => <RawFragment key={index} node={removeAlertMarker(child, status)} />)
  }

  if (isValidElement(node)) {
    const children = (node.props as { children?: ReactNode }).children
    if (children == null) {
      return node
    }
    return cloneElement(node, undefined, removeAlertMarker(children, status))
  }

  return node
}

function RawFragment({ node }: { node: ReactNode }) {
  return <>{node}</>
}

export function extractAlert(children: ReactNode): { body: ReactNode; type: AlertType } | null {
  const match = extractFirstTextNode(children).match(ALERT_TOKEN_RE)
  if (!match) {
    return null
  }

  return {
    body: removeAlertMarker(children, { processed: false }),
    type: match[1].toLowerCase() as AlertType
  }
}

export function MarkdownAlert({ children, type }: { children: ReactNode; type: AlertType }) {
  const descriptor = ALERT_CONFIG[type]
  const Icon = descriptor.icon

  return (
    <div
      className="my-2 rounded-lg border border-(--ui-stroke-tertiary) bg-muted/25 px-3 py-2 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
      data-slot="aui_markdown-alert"
    >
      <div className={cn('mb-1 flex items-center gap-1.5 text-[0.8125rem] font-semibold', descriptor.accent)}>
        <Icon className="size-4 shrink-0" />
        {descriptor.label}
      </div>
      {children}
    </div>
  )
}
