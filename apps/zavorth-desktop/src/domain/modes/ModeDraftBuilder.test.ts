/**
 * ModeDraftBuilder.test.ts
 *
 * Test suite for ModeDraftBuilder pure domain behavior.
 */

import { describe, it, expect } from 'vitest'
import { ModeDraftBuilder } from './ModeDraftBuilder'

describe('ModeDraftBuilder', () => {
  it('throws when natural language input is empty', () => {
    expect(() => ModeDraftBuilder.buildDraft({ naturalLanguage: '   ' })).toThrow(
      'Mode authoring request cannot be empty'
    )
  })

  it('builds a read-only specialist mode when read-only intent is specified', () => {
    const draft = ModeDraftBuilder.buildDraft({
      naturalLanguage: 'Security auditor reviewing code without editing files'
    })

    expect(draft.id).toBe('custom/security-auditor-reviewing')
    expect(draft.securityTier).toBe('read-only')
    expect(draft.extendsMode).toBe('core/plan')
    expect(draft.allowedCapabilities).toContain('security_audit')
    expect(draft.prohibitedCapabilities).toContain('file_mutation')
    expect(draft.tools).not.toContain('edit_file')
    expect(draft.tools).toContain('read_file')
    expect(draft.plainSummary).toContain('read-only analysis tier')
  })

  it('builds a workspace mode when editing capabilities are allowed', () => {
    const draft = ModeDraftBuilder.buildDraft({
      naturalLanguage: 'React performance optimizer refactoring components'
    })

    expect(draft.id).toBe('custom/react-performance-optimizer')
    expect(draft.securityTier).toBe('workspace')
    expect(draft.extendsMode).toBe('core/build')
    expect(draft.allowedCapabilities).toContain('edit_files')
    expect(draft.tools).toContain('edit_file')
    expect(draft.tools).toContain('run_command')
  })

  it('enforces authority ceiling when ceiling is read-only', () => {
    const draft = ModeDraftBuilder.buildDraft({
      naturalLanguage: 'Full stack builder with write permissions',
      authorityCeiling: 'read-only'
    })

    expect(draft.securityTier).toBe('read-only')
    expect(draft.prohibitedCapabilities).toContain('file_mutation')
  })

  it('forbids overwriting core modes or prefixing core', () => {
    expect(() =>
      ModeDraftBuilder.buildDraft({
        naturalLanguage: 'core build mode'
      })
    ).toThrow('Custom modes cannot overwrite or namespace under core/*')
  })
})
