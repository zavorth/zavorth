import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { resolveVoiceRuntimeRoot, type VoiceRuntimeRootSources } from './voice-runtime-root'

const resolved = (value: string): string => path.resolve(value)

const sources = (overrides: Partial<VoiceRuntimeRootSources> = {}): VoiceRuntimeRootSources => ({
  env: {},
  sourceRepoRoot: 'C:/repo',
  activeRuntimeRoot: 'C:/home/.zavorth/agent',
  zavorthHome: 'C:/home/.zavorth',
  isRuntimeRoot: (root) => root.startsWith('C:/repo') || root.startsWith('C:/home/.zavorth/agent'),
  ...overrides,
})

describe('resolveVoiceRuntimeRoot', () => {
  it('honors the override the runtime itself honors', () => {
    const root = resolveVoiceRuntimeRoot(
      sources({ env: { ZAVORTH_PROJECT_ROOT: 'C:/pinned/worktree' } }),
    )

    expect(root).toBe(resolved('C:/pinned/worktree'))
  })

  it('uses the source checkout in development', () => {
    expect(resolveVoiceRuntimeRoot(sources())).toBe(resolved('C:/repo'))
  })

  it('uses the canonical install when there is no source checkout', () => {
    expect(
      resolveVoiceRuntimeRoot(sources({ sourceRepoRoot: null })),
    ).toBe(resolved('C:/home/.zavorth/agent'))
  })

  it('falls back to the profile home when no runtime root is known', () => {
    const root = resolveVoiceRuntimeRoot(
      sources({
        sourceRepoRoot: null,
        activeRuntimeRoot: null,
        isRuntimeRoot: () => false,
      }),
    )

    expect(root).toBe(resolved('C:/home/.zavorth'))
  })

  it('says nothing when nothing is known, so the runtime resolves its own root', () => {
    const root = resolveVoiceRuntimeRoot(
      sources({
        sourceRepoRoot: null,
        activeRuntimeRoot: null,
        zavorthHome: null,
        isRuntimeRoot: () => false,
      }),
    )

    expect(root).toBeUndefined()
  })

  it('ignores a blank override', () => {
    const root = resolveVoiceRuntimeRoot(
      sources({ env: { ZAVORTH_PROJECT_ROOT: '   ' } }),
    )

    expect(root).toBe(resolved('C:/repo'))
  })
})
