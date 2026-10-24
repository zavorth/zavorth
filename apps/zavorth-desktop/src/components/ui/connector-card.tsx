import type { ReactNode } from 'react'

import { SCAFFOLD_META_CLASS, ScaffoldRow } from '@/components/chat/scaffold-row'
import { WIDGET_SHELL_CLASS } from '@/components/chat/widget-shell'
import { Button } from '@/components/ui/button'
import { ConnectorLogo, type ConnectorLogoSubject } from '@/components/ui/connector-logo'
import { Input } from '@/components/ui/input'
import { Check, CircleIcon, Loader2 } from '@/lib/icons'
import { cn } from '@/lib/utils'

export type ConnectorRowMark = 'connected' | 'idle' | 'waiting'

export interface ConnectorRowAction {
  busy?: boolean
  disabled?: boolean
  label: string
  onClick: () => void
}

export interface ConnectorCardField {
  name: string
  prompt?: string
  required?: boolean
}

export interface ConnectorRowProps {
  action?: ConnectorRowAction
  connector: ConnectorLogoSubject
  cue?: string
  envDraft?: Record<string, string>
  envFields?: ConnectorCardField[]
  envOpen?: boolean
  envRequired?: string
  mark: ConnectorRowMark
  markLabel: string
  onEnvChange?: (key: string, value: string) => void
}

const CONNECTOR_SHELL_STYLE = `${WIDGET_SHELL_CLASS} text-[length:var(--conversation-text-font-size)] text-(--ui-text-primary)`

const CONNECTOR_MARKS_MAP = {
  connected: { Icon: Check, className: 'text-emerald-600 dark:text-emerald-400' },
  idle: { Icon: CircleIcon, className: 'text-(--ui-text-quaternary)' },
  waiting: { Icon: Loader2, className: 'animate-spin text-primary' }
} satisfies Record<ConnectorRowMark, { Icon: typeof Check; className: string }>

export function ConnectorCard({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className={cn(CONNECTOR_SHELL_STYLE, 'my-1.5 grid gap-0.5')} data-slot="connector-card">
      <p className="pb-1.5 font-medium leading-(--conversation-line-height)">{title}</p>
      {children}
    </div>
  )
}

export function ConnectorRow({
  action,
  connector,
  cue,
  envDraft = {},
  envFields = [],
  envOpen = false,
  envRequired,
  mark,
  markLabel,
  onEnvChange
}: ConnectorRowProps) {
  const { Icon, className } = CONNECTOR_MARKS_MAP[mark]
  const fields = envOpen ? envFields : []

  return (
    <div className="grid gap-1" data-slot="connector-row">
      <div className="flex h-8 items-center gap-2.5">
        <span aria-label={markLabel} className="grid size-4 shrink-0 place-items-center" role="img">
          <Icon aria-hidden className={cn('size-3.5', className)} />
        </span>
        <ConnectorLogo className="size-6 rounded-md text-[0.6875rem]" connector={connector} />
        <span className="truncate leading-(--conversation-line-height)">{connector.title || connector.name}</span>
        <span className="min-w-0 flex-1 truncate text-[0.6875rem] text-(--ui-text-tertiary)">{cue}</span>
        <span className="flex w-22 shrink-0 justify-end">
          {action ? (
            <span className="inline-flex h-6 w-full items-stretch overflow-hidden rounded-md border border-primary/25 bg-primary/10 text-primary">
              <Button
                className="h-full w-full rounded-none px-2 text-xs font-medium text-primary hover:bg-primary/15 hover:text-primary"
                disabled={action.disabled}
                loading={action.busy}
                onClick={action.onClick}
                size="xs"
                variant="ghost"
              >
                {action.label}
              </Button>
            </span>
          ) : null}
        </span>
      </div>

      {fields.length > 0 && (
        <div className="grid gap-2 pb-1.5 pl-13" data-slot="connector-row-env">
          {envRequired ? <p className="text-[0.6875rem] text-(--ui-text-tertiary)">{envRequired}</p> : null}
          {fields.map(env => (
            <label className="grid gap-1" key={env.name}>
              <span className="text-[0.6875rem] text-(--ui-text-secondary)">
                {env.prompt || env.name}
                {env.required ? ' *' : ''}
              </span>
              <Input
                className="h-7 text-xs"
                onChange={event => onEnvChange?.(env.name, event.currentTarget.value)}
                type="password"
                value={envDraft[env.name] ?? ''}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export function ConnectorSummary({
  connector,
  meta,
  tone
}: {
  connector: ConnectorLogoSubject
  meta?: string
  tone?: 'ok'
}) {
  return (
    <div data-conversation-scaffold="" data-slot="connector-card">
      <ScaffoldRow>
        <ConnectorLogo className="size-4 rounded-[0.25rem]" connector={connector} />
        <span className="truncate text-[length:var(--conversation-tool-font-size)] text-(--ui-text-primary)">
          {connector.title || connector.name}
        </span>
        {meta ? (
          <span className={cn(SCAFFOLD_META_CLASS, tone === 'ok' && 'text-emerald-600/85 dark:text-emerald-400/85')}>
            {meta}
          </span>
        ) : null}
      </ScaffoldRow>
    </div>
  )
}
