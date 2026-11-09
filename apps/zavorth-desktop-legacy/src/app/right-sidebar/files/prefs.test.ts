import { beforeEach, describe, expect, it } from 'vitest'

import { $showIgnoredRoots, setShowIgnoredFiles, showsIgnoredFiles } from './prefs'

describe('Ignored Files Preferences State', () => {
  beforeEach(() => {
    $showIgnoredRoots.set([])
  })

  it('filters ignored files by default and activates strictly for targeted root path', () => {
    expect(showsIgnoredFiles('/workspace/project')).toBe(false)

    setShowIgnoredFiles('/workspace/project', true)

    expect(showsIgnoredFiles('/workspace/project')).toBe(true)
    expect(showsIgnoredFiles('/workspace/other')).toBe(false)
  })

  it('toggles visibility state off and clears persistent collection', () => {
    setShowIgnoredFiles('/workspace/project', true)
    setShowIgnoredFiles('/workspace/project', false)

    expect(showsIgnoredFiles('/workspace/project')).toBe(false)
    expect($showIgnoredRoots.get()).toEqual([])
  })

  it('normalizes operating system path variations to unified repository key', () => {
    setShowIgnoredFiles('C:\\Workspace\\Project\\', true)
    expect(showsIgnoredFiles('c:/workspace/project')).toBe(true)
  })

  it('normalizes trailing slash separators on posix path configurations', () => {
    setShowIgnoredFiles('/workspace/repo/', true)
    expect(showsIgnoredFiles('/workspace/repo')).toBe(true)
  })

  it('preserves strict case-sensitivity for posix directory paths', () => {
    setShowIgnoredFiles('/Workspace/Repo', true)
    expect(showsIgnoredFiles('/workspace/repo')).toBe(false)
  })

  it('ignores empty root strings without registering invalid blank entries', () => {
    setShowIgnoredFiles('', true)

    expect(showsIgnoredFiles('')).toBe(false)
    expect($showIgnoredRoots.get()).toEqual([])
  })

  it('deduplicates identical paths and prevents duplicate storage entries', () => {
    setShowIgnoredFiles('/workspace/repo', true)
    setShowIgnoredFiles('/workspace/repo/', true)

    expect($showIgnoredRoots.get()).toHaveLength(1)
  })
})
