// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sessionMatchesSearch, type SessionSummary } from '../src/features/sidebar';

function makeSession(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: 'sess-20260603_090200_abcd12',
    title: 'Desktop Search Feature',
    isPinned: false,
    createdAt: 1000,
    updatedAt: 2000,
    cwd: '/home/user/projects/zavorth-agent',
    preview: 'Fix session search',
    ...overrides,
  };
}

describe('sessionMatchesSearch', () => {
  it('matches everything for a blank query', () => {
    expect(sessionMatchesSearch(makeSession(), '')).toBe(true);
    expect(sessionMatchesSearch(makeSession(), '   ')).toBe(true);
  });

  it('matches full and partial durable ids, case-insensitively', () => {
    const session = makeSession();

    expect(sessionMatchesSearch(session, 'sess-20260603_090200_abcd12')).toBe(true);
    expect(sessionMatchesSearch(session, '090200')).toBe(true);
    expect(sessionMatchesSearch(session, 'ABCD12')).toBe(true);
  });

  it('matches title and last-message preview', () => {
    const session = makeSession();

    expect(sessionMatchesSearch(session, 'desktop search')).toBe(true);
    expect(sessionMatchesSearch(session, 'fix session')).toBe(true);
  });

  it('folds accents and separators on both sides of the comparison', () => {
    const session = makeSession({ title: 'Ação de Revisão', cwd: 'C:\\Projetos\\Ação' });

    expect(sessionMatchesSearch(session, 'acao')).toBe(true);
    expect(sessionMatchesSearch(session, 'revisao')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ worktreeBranch: 'feat/sidebar-search' }), 'sidebar search')).toBe(true);
  });

  it('matches cwd, branch, repo, project, model and source', () => {
    expect(sessionMatchesSearch(makeSession(), 'zavorth-agent')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ worktreeBranch: 'feat/cool-thing' }), 'cool')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ repoName: 'zavorth' }), 'zavorth')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ projectName: 'Core Platform' }), 'core platform')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ modelId: 'deepseek-v4.1' }), 'v4 1')).toBe(true);
    expect(sessionMatchesSearch(makeSession({ source: 'automation' }), 'automation')).toBe(true);
  });

  it('rejects unrelated queries', () => {
    expect(sessionMatchesSearch(makeSession(), 'totally-unrelated')).toBe(false);
  });
});
