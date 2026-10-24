import { describe, expect, it } from 'vitest'

import type { ArtifactRecord } from '@/store/artifacts'
import type { SessionInfo } from '@/types/zavorth'

import { filterDesignsBySpace, groupSessionsByWorkspace, matchesStudioSearch, pathsMatch, resolveStoredStudioSessionId, selectStudioSpaceId } from './studioHomeModel'

function session(overrides: Partial<SessionInfo> & Pick<SessionInfo, 'id'>): SessionInfo {
  return {
    ended_at: null,
    input_tokens: 0,
    is_active: false,
    last_active: 0,
    message_count: 0,
    model: null,
    output_tokens: 0,
    preview: null,
    source: null,
    started_at: 0,
    title: null,
    tool_call_count: 0,
    ...overrides
  }
}

const artifact: ArtifactRecord = {
  createdAt: 1,
  id: 'session-1:report',
  kind: 'code',
  language: 'typescript',
  sessionId: 'session-1',
  slug: 'report',
  title: 'Quarterly Report',
  updatedAt: 2,
  versions: [{ content: 'export const report = true', createdAt: 2, hash: 'revision-1' }]
}

describe('Studio home model', () => {
  it('resolves exact, lineage-root, and intermediate lineage ids to the current stored session', () => {
    const current = session({ id: 'tip-3', _lineage_root_id: 'root-1', _lineage_ids: ['root-1', 'tip-2', 'tip-3'] })

    expect(resolveStoredStudioSessionId([current], ['tip-3'])).toBe('tip-3')
    expect(resolveStoredStudioSessionId([current], ['root-1'])).toBe('tip-3')
    expect(resolveStoredStudioSessionId([current], ['tip-2'])).toBe('tip-3')
  })

  it('uses candidate precedence and ignores unresolved candidates', () => {
    const first = session({ id: 'session-first', _lineage_root_id: 'root-first' })
    const second = session({ id: 'session-second', _lineage_root_id: 'root-second' })

    expect(resolveStoredStudioSessionId([first, second], ['missing', 'root-second', 'root-first'])).toBe('session-second')
    expect(resolveStoredStudioSessionId([first, second], [null, 'missing'])).toBeNull()
  })

  it('groups sessions by normalized repository root, falling back to cwd', () => {
    const sessions = [
      session({ id: 'one', git_repo_root: 'C:\\Work\\Project\\', cwd: 'C:\\Work\\Project\\src' }),
      session({ id: 'two', git_repo_root: 'c:/work/project', cwd: 'c:/work/project/tests' }),
      session({ id: 'three', cwd: '/tmp/Another' }),
      session({ id: 'without-workspace' })
    ]

    expect(groupSessionsByWorkspace(sessions)).toEqual([
      { id: '/tmp/Another', name: 'Another', sessionIds: ['three'] },
      { id: 'c:/work/project', name: 'Project', sessionIds: ['one', 'two'] }
    ])
  })

  it('matches literal search against title, kind, and language', () => {
    expect(matchesStudioSearch(artifact, '')).toBe(true)
    expect(matchesStudioSearch(artifact, 'quarterly')).toBe(true)
    expect(matchesStudioSearch(artifact, 'typescript')).toBe(true)
    expect(matchesStudioSearch(artifact, 'unrelated')).toBe(false)
  })

  it('compares workspace paths without case or trailing-separator differences', () => {
    expect(pathsMatch('c:/work/project', 'C:\\Work\\Project\\')).toBe(true)
    expect(pathsMatch('/tmp/project', '/tmp/project/')).toBe(true)
    expect(pathsMatch('/tmp/project', null)).toBe(false)
    expect(pathsMatch('/tmp/project', '/tmp/project-copy')).toBe(false)
    expect(pathsMatch('/tmp/Project', '/tmp/project')).toBe(false)
  })

  it('keeps the selected Space and falls back to the personal Space when the selection disappears', () => {
    const spaces = [
      { id: 'space:team', isDefault: false },
      { id: 'space:personal', isDefault: true }
    ]

    expect(selectStudioSpaceId(spaces, 'space:team')).toBe('space:team')
    expect(selectStudioSpaceId(spaces, 'space:removed')).toBe('space:personal')
    expect(selectStudioSpaceId(spaces, null)).toBe('space:personal')
    expect(selectStudioSpaceId([{ id: 'space:only', isDefault: false }], null)).toBe('space:only')
    expect(selectStudioSpaceId([], null)).toBeNull()
  })

  it('shows only the designs that belong to the selected Space', () => {
    const designs = [
      { itemId: 'design:a', spaceId: 'space:personal' },
      { itemId: 'design:b', spaceId: 'space:team' }
    ]

    expect(filterDesignsBySpace(designs, 'space:team')).toEqual([{ itemId: 'design:b', spaceId: 'space:team' }])
    expect(filterDesignsBySpace(designs, 'space:personal')).toHaveLength(1)
    expect(filterDesignsBySpace(designs, null)).toEqual([])
  })
})
