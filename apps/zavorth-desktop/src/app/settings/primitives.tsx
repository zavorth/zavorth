import type { ComponentProps, ReactNode } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { triggerHaptic } from '@/lib/haptics'
import type { IconComponent } from '@/lib/icons'
import { cn } from '@/lib/utils'

import { PAGE_INSET_X } from '../layout-constants'

export interface SettingsContentProps {
  readonly children: ReactNode
  readonly bare?: boolean
}

export function SettingsContent({ children, bare = false }: SettingsContentProps) {
  return (
    <section className="min-h-0 overflow-hidden">
      <div className={cn('h-full min-h-0 overflow-y-auto', bare ? 'px-5 pb-6' : cn('pb-20', PAGE_INSET_X))}>
        {children}
      </div>
    </section>
  )
}

const TONE_BADGE_VARIANT_MAP = {
  muted: 'muted',
  primary: 'default',
  success: 'success',
  warn: 'warn',
  destructive: 'destructive'
} as const

export interface PillProps extends Omit<ComponentProps<typeof Badge>, 'variant'> {
  readonly tone?: keyof typeof TONE_BADGE_VARIANT_MAP
  readonly children: ReactNode
}

export function Pill({ tone = 'muted', children, ...restProps }: PillProps) {
  return (
    <Badge variant={TONE_BADGE_VARIANT_MAP[tone]} {...restProps}>
      {children}
    </Badge>
  )
}

export interface SectionHeadingProps {
  readonly aside?: ReactNode
  readonly icon: IconComponent
  readonly meta?: string
  readonly title: string
}

export function SectionHeading({ aside, icon: Icon, meta, title }: SectionHeadingProps) {
  return (
    <div className="mb-2.5 flex items-center gap-2 pt-2 text-[length:var(--conversation-text-font-size)] font-medium">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span>{title}</span>
      {meta && <Pill>{meta}</Pill>}
      {aside && <div className="ml-auto flex min-w-0 items-center">{aside}</div>}
    </div>
  )
}

export interface SettingsSectionProps {
  readonly aside?: ReactNode
  readonly children: ReactNode
  readonly icon: IconComponent
  readonly meta?: string
  readonly title: string
}

export function SettingsSection({ aside, children, icon, meta, title }: SettingsSectionProps) {
  return (
    <section className="mb-6">
      <SectionHeading aside={aside} icon={icon} meta={meta} title={title} />
      {children}
    </section>
  )
}

export interface NavLinkProps {
  readonly icon: IconComponent
  readonly label: string
  readonly active: boolean
  readonly onClick: () => void
}

export function NavLink({ icon: Icon, label, active, onClick }: NavLinkProps) {
  return (
    <Button
      className={cn(
        'flex min-h-7 w-full justify-start gap-2 rounded-md px-2 text-left text-[length:var(--conversation-text-font-size)] transition',
        active
          ? 'bg-(--ui-bg-tertiary) text-foreground'
          : 'text-(--ui-text-secondary) hover:bg-(--chrome-action-hover) hover:text-foreground'
      )}
      onClick={onClick}
      size="sm"
      type="button"
      variant="ghost"
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </Button>
  )
}

export interface ListRowProps {
  readonly title: ReactNode
  readonly description?: ReactNode
  readonly hint?: ReactNode
  readonly action?: ReactNode
  readonly below?: ReactNode
  readonly 'data-tour'?: string
  readonly id?: string
  readonly wide?: boolean
  readonly className?: string
}

export function ListRow({
  title,
  description,
  hint,
  action,
  below,
  'data-tour': dataTour,
  id,
  wide = false,
  className
}: ListRowProps) {
  return (
    <div className={cn('@container', className)} data-tour={dataTour} id={id}>
      <div
        className={cn(
          'grid gap-3 py-3',
          !wide && '@2xl:grid-cols-[minmax(0,1fr)_minmax(15rem,22rem)] @2xl:items-center'
        )}
      >
        <div className="min-w-0">
          <div className="text-[length:var(--conversation-text-font-size)] font-medium text-foreground">{title}</div>
          {description && (
            <div className="mt-1 text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height) text-(--ui-text-tertiary)">
              {description}
            </div>
          )}
          {hint && <div className="mt-1 block font-mono text-[0.68rem] text-muted-foreground/45">{hint}</div>}
          {below}
        </div>
        {action && <div className={cn('min-w-0', !wide && '@2xl:justify-self-end')}>{action}</div>}
      </div>
    </div>
  )
}

export interface ToggleRowProps {
  readonly checked: boolean
  readonly description?: string
  readonly disabled?: boolean
  readonly label: string
  readonly onChange: (on: boolean) => void
}

export function ToggleRow({ checked, description, disabled, label, onChange }: ToggleRowProps) {
  return (
    <ListRow
      action={
        <Switch
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onCheckedChange={on => {
            triggerHaptic('selection')
            onChange(on)
          }}
        />
      }
      description={description}
      title={label}
    />
  )
}

export function SectionHeadingSkeleton() {
  return (
    <div className="mb-2.5 flex items-center gap-2 pt-2">
      <Skeleton className="size-4" />
      <Skeleton className="h-4 w-36 max-w-full" />
    </div>
  )
}

export function ListRowSkeleton({ wide = false }: { readonly wide?: boolean }) {
  return (
    <div className="@container">
      <div
        className={cn(
          'grid gap-3 py-3',
          !wide && '@2xl:grid-cols-[minmax(0,1fr)_minmax(15rem,22rem)] @2xl:items-center'
        )}
      >
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-3.5 w-40 max-w-full" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        {!wide && <Skeleton className="h-8 w-full @2xl:w-72 @2xl:justify-self-end" />}
      </div>
    </div>
  )
}

export interface SettingsSkeletonSectionSpec {
  readonly heading?: boolean
  readonly rows: number
}

export interface SettingsSkeletonProps {
  readonly search?: boolean
  readonly sections?: readonly SettingsSkeletonSectionSpec[]
}

export function SettingsSkeleton({
  search = false,
  sections = [{ rows: 4 }]
}: SettingsSkeletonProps) {
  return (
    <SettingsContent>
      {search && <Skeleton className="mb-3 h-8 w-full" />}
      {sections.map((section, idx) => (
        <section className={cn(idx > 0 && 'mt-6')} key={idx}>
          {section.heading && <SectionHeadingSkeleton />}
          <div className="grid gap-1">
            {Array.from({ length: section.rows }, (_, r) => (
              <ListRowSkeleton key={r} />
            ))}
          </div>
        </section>
      ))}
    </SettingsContent>
  )
}

export { EmptyState } from '@/components/ui/empty-state'
