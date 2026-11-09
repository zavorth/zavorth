import type { Unstable_TriggerItem } from '@assistant-ui/core'
import type { ConnectionState } from '@zavorth/shared'

import type { SlashChipKind } from '@/components/assistant-ui/directive-text'
import type { ComposerAttachment } from '@/store/composer'
import { setSessionPickerOpen } from '@/store/session'

import { composerPlainText } from './rich-editor'
import type { TriggerState } from './text-utils'

export const COMPOSER_STACK_BREAKPOINT_PX = 320
export const COMPOSER_COMPACT_PILL_PX = 560
export const COMPOSER_FOLD_VOICE_PX = 260
export const COMPOSER_MINIMAL_PX = 180
export const COMPOSER_SINGLE_LINE_MAX_PX = 36

export const COMPOSER_FADE_BACKGROUND =
  'linear-gradient(to bottom, transparent, color-mix(in srgb, var(--dt-background) 10%, transparent))'

export const DRAFT_PERSIST_DEBOUNCE_MS = 400

export class ComposerInputConstraintEngine {
  public static isInputDisabled(explicitlyDisabled: boolean, connectionState: ConnectionState): boolean {
    return explicitlyDisabled && connectionState === 'open'
  }

  public static selectRandomPlaceholder(candidates: readonly string[]): string {
    if (!candidates.length) {
      return ''
    }
    const targetIndex = Math.floor(Math.random() * candidates.length)
    return candidates[targetIndex] ?? ''
  }
}

export const shouldDisableComposerInput = (disabled: boolean, gatewayState: ConnectionState): boolean =>
  ComposerInputConstraintEngine.isInputDisabled(disabled, gatewayState)

export const pickPlaceholder = (pool: readonly string[]): string =>
  ComposerInputConstraintEngine.selectRandomPlaceholder(pool)

export const COMPLETION_ACTIONS: Record<string, () => void> = {
  'session-picker': () => setSessionPickerOpen(true)
}

export class SlashCommandTokenAnalyzer {
  public static resolveChipKind(item: Unstable_TriggerItem): SlashChipKind {
    const groupName = (item.metadata as { group?: unknown } | undefined)?.group

    if (groupName === 'Skills') {
      return 'skill'
    }

    if (groupName === 'Themes') {
      return 'theme'
    }

    return 'command'
  }

  public static isSkillCompletion(item: Unstable_TriggerItem): boolean {
    return this.resolveChipKind(item) === 'skill'
  }

  public static hasArgumentProse(queryString: string): boolean {
    return queryString.includes(' ')
  }

  public static extractRootCommand(queryString: string): string {
    const [firstSegment] = queryString.split(/\s+/, 1)
    const normalized = firstSegment?.toLowerCase() ?? ''
    return `/${normalized}`
  }

  public static sanitizeCompletionToken(rawToken: string): string {
    return rawToken.replace(/^\//, '').trimEnd().toLowerCase()
  }

  public static resolveImplicitAcceptIndex(
    query: string,
    candidates: readonly string[],
    activeCursorIndex: number,
    wasExplicitlyNavigated: boolean
  ): number | null {
    const normalizedInput = this.sanitizeCompletionToken(query)
    if (!normalizedInput) {
      return null
    }

    if (wasExplicitlyNavigated && candidates[activeCursorIndex] != null) {
      return activeCursorIndex
    }

    const exactMatchIndex = candidates.findIndex(
      candidate => this.sanitizeCompletionToken(candidate) === normalizedInput
    )
    if (exactMatchIndex >= 0) {
      return exactMatchIndex
    }

    const currentHighlighted = candidates[activeCursorIndex]
    if (currentHighlighted != null && this.sanitizeCompletionToken(currentHighlighted).startsWith(normalizedInput)) {
      return activeCursorIndex
    }

    const prefixMatches = candidates.flatMap((candidate, idx) =>
      this.sanitizeCompletionToken(candidate).startsWith(normalizedInput) ? [idx] : []
    )

    return prefixMatches.length === 1 ? (prefixMatches[0] ?? null) : null
  }
}

export const slashChipKindForItem = (item: Unstable_TriggerItem): SlashChipKind =>
  SlashCommandTokenAnalyzer.resolveChipKind(item)

export const isSkillItem = (item: Unstable_TriggerItem): boolean =>
  SlashCommandTokenAnalyzer.isSkillCompletion(item)

export const slashArgStage = (query: string): boolean =>
  SlashCommandTokenAnalyzer.hasArgumentProse(query)

export const slashCommandToken = (query: string): string =>
  SlashCommandTokenAnalyzer.extractRootCommand(query)

export const slashCompletionToken = (value: string): string =>
  SlashCommandTokenAnalyzer.sanitizeCompletionToken(value)

export const implicitSlashAcceptIndex = (
  query: string,
  itemTexts: readonly string[],
  activeIndex: number,
  activeExplicit: boolean
): number | null =>
  SlashCommandTokenAnalyzer.resolveImplicitAcceptIndex(query, itemTexts, activeIndex, activeExplicit)

export interface TriggerAcceptInput {
  activeExplicit: boolean
  freeTextArgStage: boolean
  key: string
  kind: TriggerState['kind']
  query: string
}

export class KeyboardCompletionAcceptancePolicy {
  public static shouldAccept({
    activeExplicit,
    freeTextArgStage,
    key,
    kind,
    query
  }: TriggerAcceptInput): boolean {
    if (key === 'Tab') {
      return true
    }

    if (key === 'Enter') {
      return !freeTextArgStage || activeExplicit
    }

    const isSlash = kind === '/'
    const hasQueryContent = Boolean(query.trim())
    return key === ' ' && isSlash && hasQueryContent && !freeTextArgStage
  }
}

export const acceptsTriggerCompletion = (input: TriggerAcceptInput): boolean =>
  KeyboardCompletionAcceptancePolicy.shouldAccept(input)

export interface QueueEditState {
  attachments: ComposerAttachment[]
  draft: string
  entryId: string
  sessionKey: string
}

export const cloneAttachments = (attachments: ComposerAttachment[]): ComposerAttachment[] =>
  attachments.map(att => ({ ...att }))

export interface PendingDraftPersist {
  scope: string | null
  text: string
}

export class ComposerDraftReconciliationService {
  public static isTargetDraftActive(
    pending: PendingDraftPersist | null,
    expected: PendingDraftPersist | null
  ): boolean {
    if (!pending || !expected) {
      return false
    }
    return pending.scope === expected.scope && pending.text === expected.text
  }

  public static readActiveOrBufferedDraft(
    editorElement: HTMLElement | null | undefined,
    bufferedText: string
  ): string {
    return editorElement ? composerPlainText(editorElement) : bufferedText
  }
}

export const isPendingDraftPersistCurrent = (
  pending: PendingDraftPersist | null,
  expected: PendingDraftPersist | null
): boolean => ComposerDraftReconciliationService.isTargetDraftActive(pending, expected)

export const liveComposerDraft = (
  editor: HTMLElement | null | undefined,
  mirror: string
): string => ComposerDraftReconciliationService.readActiveOrBufferedDraft(editor, mirror)
