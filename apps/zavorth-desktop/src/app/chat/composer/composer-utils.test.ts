import type { Unstable_TriggerItem } from '@assistant-ui/core'
import { afterEach, describe, expect, it } from 'vitest'

import {
  acceptsTriggerCompletion,
  ComposerDraftReconciliationService,
  ComposerInputConstraintEngine,
  implicitSlashAcceptIndex,
  isPendingDraftPersistCurrent,
  liveComposerDraft,
  type PendingDraftPersist,
  pickPlaceholder,
  shouldDisableComposerInput,
  slashArgStage,
  slashChipKindForItem,
  slashCommandToken,
  SlashCommandTokenAnalyzer,
  type TriggerAcceptInput
} from './composer-utils'
import { normalizeComposerEditorDom, RICH_INPUT_SLOT } from './rich-editor'

const createMockTriggerItem = (group: string): Unstable_TriggerItem =>
  ({ id: 'item-id', type: 'slash', label: 'item-label', metadata: { group } }) as unknown as Unstable_TriggerItem

describe('ComposerInputConstraintEngine and shouldDisableComposerInput', () => {
  it.each(['idle', 'connecting', 'closed', 'error'] as const)(
    'preserves draft editability during %s gateway connectivity',
    gatewayState => {
      expect(shouldDisableComposerInput(true, gatewayState)).toBe(false)
      expect(ComposerInputConstraintEngine.isInputDisabled(true, gatewayState)).toBe(false)
    }
  )

  it('enforces safety locking when active connection state is open and explicitly disabled', () => {
    expect(shouldDisableComposerInput(true, 'open')).toBe(true)
  })

  it.each(['idle', 'connecting', 'open', 'closed', 'error'] as const)(
    'permits input when explicitly active across all states like %s',
    gatewayState => {
      expect(shouldDisableComposerInput(false, gatewayState)).toBe(false)
    }
  )
})

describe('SlashCommandTokenAnalyzer: argument stage & tokens', () => {
  it('detects when query transitions to argument stage', () => {
    expect(slashArgStage('personality')).toBe(false)
    expect(slashArgStage('personality alice')).toBe(true)
    expect(SlashCommandTokenAnalyzer.hasArgumentProse('personality alice')).toBe(true)
  })

  it('extracts lowercased root command token with slash prefix', () => {
    expect(slashCommandToken('Personality alice')).toBe('/personality')
    expect(slashCommandToken('model')).toBe('/model')
    expect(slashCommandToken('')).toBe('/')
  })

  it('maps categorical groups to appropriate slash chip taxonomy', () => {
    expect(slashChipKindForItem(createMockTriggerItem('Skills'))).toBe('skill')
    expect(slashChipKindForItem(createMockTriggerItem('Themes'))).toBe('theme')
    expect(slashChipKindForItem(createMockTriggerItem('Commands'))).toBe('command')
  })
})

describe('KeyboardCompletionAcceptancePolicy: acceptsTriggerCompletion', () => {
  const evaluateKeypress = (key: string, overrides: Partial<TriggerAcceptInput> = {}) =>
    acceptsTriggerCompletion({
      activeExplicit: false,
      freeTextArgStage: false,
      key,
      kind: '/',
      query: 'personality alic',
      ...overrides
    })

  it('confirms completion on Enter, Tab and Space for discreet option lists', () => {
    expect(evaluateKeypress('Enter')).toBe(true)
    expect(evaluateKeypress('Tab')).toBe(true)
    expect(evaluateKeypress(' ')).toBe(true)
  })

  it('rejects keys unrelated to selection or traversal', () => {
    expect(evaluateKeypress('a')).toBe(false)
    expect(evaluateKeypress('Escape')).toBe(false)
  })

  it('allows literal whitespace inside @ mentions', () => {
    expect(evaluateKeypress(' ', { kind: '@', query: 'src/comp' })).toBe(false)
    expect(evaluateKeypress('Enter', { kind: '@', query: 'src/comp' })).toBe(true)
  })

  it('rejects bare slash whitespace without query', () => {
    expect(evaluateKeypress(' ', { query: '' })).toBe(false)
  })

  it('preserves prose input over unconfirmed popover entries', () => {
    expect(evaluateKeypress('Enter', { freeTextArgStage: true, query: 'goal ship the redesign' })).toBe(false)
    expect(evaluateKeypress(' ', { freeTextArgStage: true, query: 'goal ship the' })).toBe(false)
  })

  it('accepts Enter when explicit item navigation occurred', () => {
    expect(evaluateKeypress('Enter', { activeExplicit: true, freeTextArgStage: true, query: 'goal stat' })).toBe(true)
  })

  it('retains Tab as definitive acceptance key even during free text writing', () => {
    expect(evaluateKeypress('Tab', { freeTextArgStage: true, query: 'goal stat' })).toBe(true)
  })
})

describe('SlashCommandTokenAnalyzer: implicitSlashAcceptIndex', () => {
  const sampleCommands = ['/compress', '/review', '/resume']

  it('identifies prefix matches for highlighted row', () => {
    expect(implicitSlashAcceptIndex('com', sampleCommands, 0, false)).toBe(0)
  })

  it('respects exact match regardless of highlighted index position', () => {
    expect(implicitSlashAcceptIndex('review', sampleCommands, 0, false)).toBe(1)
  })

  it('returns null when query does not match any candidate prefix', () => {
    expect(implicitSlashAcceptIndex('review', ['/compress', '/resume'], 0, false)).toBeNull()
  })

  it('selects single unambiguous candidate when initial highlight is outdated', () => {
    expect(implicitSlashAcceptIndex('rev', ['/compress', '/review', '/resume'], 0, false)).toBe(1)
  })

  it('prioritizes explicit user selection', () => {
    expect(implicitSlashAcceptIndex('review', sampleCommands, 0, true)).toBe(0)
  })

  it('matches complex argument prefixes against full tokens', () => {
    expect(
      implicitSlashAcceptIndex('personality alic', ['/personality alice', '/personality none'], 0, false)
    ).toBe(0)
  })
})

describe('ComposerInputConstraintEngine: pickPlaceholder', () => {
  it('selects valid element from available candidate pool', () => {
    const candidatePool = ['alpha', 'beta', 'gamma'] as const
    expect(candidatePool).toContain(pickPlaceholder(candidatePool))
  })
})

describe('ComposerDraftReconciliationService: isPendingDraftPersistCurrent', () => {
  it('validates write match when pending descriptor matches expected target', () => {
    const activeDraftDescriptor: PendingDraftPersist = { scope: 'session-a', text: 'hello' }

    expect(isPendingDraftPersistCurrent(activeDraftDescriptor, activeDraftDescriptor)).toBe(true)
    expect(
      isPendingDraftPersistCurrent({ scope: 'session-a', text: 'hello' }, activeDraftDescriptor)
    ).toBe(true)
  })

  it('invalidates write when pending state was cleared', () => {
    const activeDraftDescriptor: PendingDraftPersist = { scope: 'session-a', text: 'hello' }
    expect(isPendingDraftPersistCurrent(null, activeDraftDescriptor)).toBe(false)
  })

  it('blocks writes when session scope drifted', () => {
    const capturedDraft: PendingDraftPersist = { scope: 'session-a', text: 'primary text' }
    const updatedDraft: PendingDraftPersist = { scope: 'session-b', text: 'divergent text' }

    expect(isPendingDraftPersistCurrent(updatedDraft, capturedDraft)).toBe(false)
  })

  it('blocks writes superseded by newer keystrokes in identical session scope', () => {
    const initialDraft: PendingDraftPersist = { scope: 'session-a', text: 'first' }
    const subsequentDraft: PendingDraftPersist = { scope: 'session-a', text: 'first expanded' }

    expect(isPendingDraftPersistCurrent(subsequentDraft, initialDraft)).toBe(false)
  })

  it('returns false when both entries are null', () => {
    expect(isPendingDraftPersistCurrent(null, null)).toBe(false)
  })
})

function createDomEditor(textContent: string): HTMLDivElement {
  const container = document.createElement('div')
  container.dataset.slot = RICH_INPUT_SLOT
  container.contentEditable = 'true'
  container.append(document.createTextNode(textContent))
  normalizeComposerEditorDom(container)
  document.body.append(container)
  return container
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('ComposerDraftReconciliationService: liveComposerDraft', () => {
  it('extracts live DOM content when live editor instance is present', () => {
    const activeEditor = createDomEditor('active typed contents')
    expect(liveComposerDraft(activeEditor, '')).toBe('active typed contents')
  })

  it('falls back to synchronized memory buffer when editor DOM is unmounted', () => {
    expect(liveComposerDraft(null, 'buffered contents')).toBe('buffered contents')
  })
})
