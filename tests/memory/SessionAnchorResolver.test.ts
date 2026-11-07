import {
  resolveSessionAnchor,
  SessionAnchorRegistry,
  InvalidSessionAnchorError,
  isWorkspaceAnchorSurface,
  type SessionAnchorFacts,
} from '../../src/domain/memory/domain/scope/SessionAnchorResolver.js';

const baseFacts: SessionAnchorFacts = {
  sessionId: 's1',
  surface: 'desktop',
  profileId: 'p1',
  boundProjectId: null,
  cwdProjectId: null,
  activeProjectId: null,
  workspaceRoot: null,
  repositorySignature: null,
};

describe('SessionAnchorResolver (Fase 1.0 — one anchor per session, resolved by evidence)', () => {
  describe('the ladder — strongest evidence first', () => {
    it('prefers the project bound to the session over everything else', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        boundProjectId: 'proj-session',
        cwdProjectId: 'proj-cwd',
        activeProjectId: 'proj-active',
        workspaceRoot: 'C:\\work\\api',
        repositorySignature: 'github.com/acme/api',
      });

      expect(decision.source).toBe('session-project');
      expect(decision.scope.level).toBe('anchor');
      expect(decision.scope.label).toBe('proj-session');
    });

    it('falls back to the project the gateway resolved for the cwd', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        cwdProjectId: 'proj-cwd',
        activeProjectId: 'proj-active',
        workspaceRoot: 'C:\\work\\api',
      });

      expect(decision.source).toBe('cwd-project');
      expect(decision.scope.label).toBe('proj-cwd');
    });

    it('prefers the git remote signature over a bare workspace root', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        workspaceRoot: 'C:\\work\\api',
        repositorySignature: 'github.com/acme/api',
      });

      expect(decision.source).toBe('repository');
      expect(decision.scope.label).toBe('github.com/acme/api');
    });

    it('falls back to the workspace root when there is no repository signature', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        workspaceRoot: 'C:\\work\\api',
      });

      expect(decision.source).toBe('workspace-root');
      expect(decision.scope.level).toBe('anchor');
      expect(decision.scope.label).toBe('C:\\work\\api');
    });

    it('falls back to the active project of the profile for a channel with no project', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        surface: 'telegram',
        activeProjectId: 'proj-active',
      });

      expect(decision.source).toBe('profile-active-project');
      expect(decision.scope.label).toBe('proj-active');
    });

    it('degrades safely to the profile scope instead of a global scope', () => {
      const decision = resolveSessionAnchor({ ...baseFacts, surface: 'telegram' });

      expect(decision.source).toBe('profile-personal');
      expect(decision.scope.level).toBe('profile');
    });
  });

  describe('the voice surface — a dictation that happens outside the app', () => {
    it('resolves the voice surface instead of rejecting it as unknown', () => {
      const decision = resolveSessionAnchor({
        ...baseFacts,
        surface: 'voice',
        activeProjectId: 'proj-active',
      });

      expect(decision.source).toBe('profile-active-project');
      expect(decision.scope.label).toBe('proj-active');
    });

    it('degrades to the profile scope when the operator has no active project', () => {
      const decision = resolveSessionAnchor({ ...baseFacts, surface: 'voice' });

      expect(decision.source).toBe('profile-personal');
      expect(decision.scope.level).toBe('profile');
    });

    it('is not a workspace surface: nobody opened a folder to dictate', () => {
      expect(isWorkspaceAnchorSurface('voice')).toBe(false);
    });
  });

  describe('no drift — the anchor is resolved once and never re-derived', () => {
    it('keeps the first anchor when later facts point elsewhere', () => {
      const registry = new SessionAnchorRegistry();
      const first = registry.bind('s1', { ...baseFacts, workspaceRoot: 'C:\\work\\api' });
      const second = registry.bind('s1', { ...baseFacts, workspaceRoot: 'C:\\work\\api-renamed' });

      expect(second.canonicalScopeId).toBe(first.canonicalScopeId);
      expect(second.source).toBe(first.source);
    });

    it('keeps the first anchor when a later turn reports no context at all', () => {
      const registry = new SessionAnchorRegistry();
      const first = registry.bind('s1', { ...baseFacts, boundProjectId: 'proj-1' });
      const second = registry.bind('s1', { ...baseFacts });

      expect(second.canonicalScopeId).toBe(first.canonicalScopeId);
      expect(second.scope.label).toBe('proj-1');
    });

    it('is idempotent: rebinding the same facts returns the same anchor', () => {
      const registry = new SessionAnchorRegistry();
      const facts = { ...baseFacts, workspaceRoot: 'C:\\work\\api' };
      const first = registry.bind('s1', facts);
      const again = registry.bind('s1', facts);

      expect(again.canonicalScopeId).toBe(first.canonicalScopeId);
    });

    it('isolates anchors per session', () => {
      const registry = new SessionAnchorRegistry();
      const a = registry.bind('s1', { ...baseFacts, workspaceRoot: 'C:\\work\\api' });
      const b = registry.bind('s2', { ...baseFacts, workspaceRoot: 'D:\\outro\\api' });

      expect(a.canonicalScopeId).not.toBe(b.canonicalScopeId);
    });

    it('releases the anchor when a session ends', () => {
      const registry = new SessionAnchorRegistry();
      registry.bind('s1', { ...baseFacts, workspaceRoot: 'C:\\work\\api' });

      registry.release('s1');

      expect(registry.anchorFor('s1')).toBeNull();
    });
  });

  describe('illegal input — fail loudly instead of guessing', () => {
    it('rejects facts without a session id', () => {
      expect(() => resolveSessionAnchor({ ...baseFacts, sessionId: '  ' })).toThrow(InvalidSessionAnchorError);
    });

    it('rejects facts without a profile id', () => {
      expect(() => resolveSessionAnchor({ ...baseFacts, profileId: '' })).toThrow(InvalidSessionAnchorError);
    });

    it('rejects an unknown surface instead of treating it as a default', () => {
      expect(() => resolveSessionAnchor({ ...baseFacts, surface: 'carrier-pigeon' })).toThrow(InvalidSessionAnchorError);
    });
  });
});
