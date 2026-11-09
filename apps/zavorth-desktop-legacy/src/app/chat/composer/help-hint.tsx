import type { ReactNode } from 'react'
import { KbdCombo } from '@/components/ui/kbd'
import { useI18n } from '@/i18n'
import { COMPLETION_DRAWER_CLASS } from './completion-drawer'

const STANDARD_COMMAND_DIRECTIVES = Object.freeze([
  '/help',
  '/clear',
  '/resume',
  '/details',
  '/copy',
  '/quit'
])

export interface HotkeyDescriptor {
  readonly id: string
  readonly combos: readonly string[]
}

export const COMPOSER_HOTKEY_CONFIGURATIONS: readonly HotkeyDescriptor[] = Object.freeze([
  { id: 'composer.mention', combos: ['@'] },
  { id: 'composer.slash', combos: ['/'] },
  { id: 'composer.help', combos: ['?'] },
  { id: 'composer.sendNewline', combos: ['enter', 'shift+enter'] },
  { id: 'composer.sendQueued', combos: ['mod+shift+k'] },
  { id: 'keybinds.openPanel', combos: ['mod+/'] },
  { id: 'composer.cancel', combos: ['escape'] },
  { id: 'composer.history', combos: ['up', 'down'] }
])

interface HelpSectionProps {
  readonly title: string
  readonly children: ReactNode
}

function HelpHintSection({ children, title }: HelpSectionProps) {
  return (
    <div className="grid gap-0.5 pt-0.5">
      <p className="px-2.5 pb-0.5 pt-1 text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground/75">
        {title}
      </p>
      {children}
    </div>
  )
}

interface CommandRowProps {
  readonly description: string
  readonly keyLabel: string
  readonly mono?: boolean
}

function HelpHintCommandRow({ description, keyLabel, mono = false }: CommandRowProps) {
  return (
    <div className="flex min-w-0 items-baseline gap-2 rounded-md px-2.5 py-1 text-xs hover:bg-white/5 transition-colors">
      <span
        className={
          mono
            ? 'shrink-0 truncate font-mono font-medium text-foreground/85'
            : 'shrink-0 truncate text-foreground/85'
        }
      >
        {keyLabel}
      </span>
      <span className="min-w-0 truncate text-muted-foreground/80">{description}</span>
    </div>
  )
}

interface HotkeyRowProps {
  readonly combos: readonly string[]
  readonly description: string
}

function HelpHintHotkeyRow({ combos, description }: HotkeyRowProps) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md px-2.5 py-1 text-xs hover:bg-white/5 transition-colors">
      <span className="flex shrink-0 items-center gap-1">
        {combos.map(combo => (
          <KbdCombo combo={combo} key={combo} size="sm" />
        ))}
      </span>
      <span className="min-w-0 truncate text-muted-foreground/80">{description}</span>
    </div>
  )
}

export function HelpHint() {
  const { t } = useI18n()
  const composerI18n = t.composer

  return (
    <div
      className={COMPLETION_DRAWER_CLASS}
      data-slot="composer-completion-drawer"
      data-state="open"
      role="dialog"
    >
      <HelpHintSection title={composerI18n.commonCommands}>
        {STANDARD_COMMAND_DIRECTIVES.map(directiveKey => (
          <HelpHintCommandRow
            description={composerI18n.commandDescs[directiveKey] ?? ''}
            key={directiveKey}
            keyLabel={directiveKey}
            mono
          />
        ))}
      </HelpHintSection>

      <HelpHintSection title={composerI18n.hotkeys}>
        {COMPOSER_HOTKEY_CONFIGURATIONS.map(config => (
          <HelpHintHotkeyRow
            combos={config.combos}
            description={composerI18n.hotkeyDescs[config.id] ?? ''}
            key={config.id}
          />
        ))}
      </HelpHintSection>

      <p className="px-2.5 py-1 text-xs text-muted-foreground/80">
        <span className="font-mono text-foreground/80">/help</span> {composerI18n.helpFooter}
      </p>
    </div>
  )
}
