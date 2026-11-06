import {
  MemoryScopeResolver,
  type ProjectFactsPort,
} from '../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import {
  canonicalScopeId,
  createProfileScope,
  createProjectScope,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';
import { profileScopeId } from '../../src/domain/memory/domain/scope/MemoryScopeLadder.js';

const factsPort = (overrides: Partial<ProjectFactsPort> = {}): ProjectFactsPort => ({
  projectForCwd: async () => null,
  activeProjectForProfile: async () => null,
  ...overrides,
});

describe('MemoryScopeResolver (Fase 1.0/1.3 — one anchor per session, ladder for reads)', () => {
  describe('session anchor', () => {
    it('fixes the anchor on the first bind and never re-derives it', () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });

      const first = resolver.anchorForSession({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        workspaceRoot: 'C:\\work\\api',
      });
      const second = resolver.anchorForSession({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        workspaceRoot: 'D:\\elsewhere\\api',
      });

      expect(second.canonicalScopeId).toBe(first.canonicalScopeId);
    });

    it('exposes the ladder of scopes a read may touch', () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });
      const anchor = resolver.anchorForSession({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        boundProjectId: 'proj-7',
      });

      expect(resolver.recallScopeIds(anchor.scope)).toEqual([
        canonicalScopeId(anchor.scope),
        profileScopeId('p1'),
      ]);
    });

    it('releases the anchor when the session ends', () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });
      resolver.anchorForSession({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        workspaceRoot: 'C:\\work\\api',
      });

      resolver.releaseSession('s1');

      expect(resolver.anchorFor('s1')).toBeNull();
    });

    it('carries the working directory as the root of the project', () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });

      const anchor = resolver.anchorForSession({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        cwdProjectId: 'proj-cwd',
        workspaceRoot: 'C:\\work\\api',
      });

      expect(anchor.scope.rootPath).toBe('C:\\work\\api');
    });
  });

  describe('profile scope — a channel with no project', () => {
    it('uses the active project of the profile when there is one', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({ activeProjectForProfile: async () => 'proj-active' }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(scope.identity).toEqual({ kind: 'project', profileId: 'p1', projectId: 'proj-active' });
    });

    it('falls back to the personal profile when no project is active', async () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });

      const scope = await resolver.scopeForProfile('p1');

      expect(canonicalScopeId(scope)).toBe(profileScopeId('p1'));
    });

    it('falls back to the personal profile when the gateway is unreachable', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({
          activeProjectForProfile: async () => {
            throw new Error('gateway offline');
          },
        }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(canonicalScopeId(scope)).toBe(profileScopeId('p1'));
    });

    it('never returns another profile scope', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({ activeProjectForProfile: async () => 'proj-of-p2' }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(scope.identity.profileId).toBe('p1');
    });

    it('carries the root of the project when the gateway knows it', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({
          activeProjectForProfile: async () => 'proj-active',
          projectRootFor: async () => 'C:\\work\\api',
        }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(scope.rootPath).toBe('C:\\work\\api');
    });

    it('keeps the scope without a root when the gateway cannot answer', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({
          activeProjectForProfile: async () => 'proj-active',
          projectRootFor: async () => {
            throw new Error('gateway offline');
          },
        }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(scope.rootPath).toBeNull();
    });
  });

  describe('profile scope without a gateway', () => {
    it('degrades to the personal profile instead of failing', async () => {
      const resolver = new MemoryScopeResolver();

      const scope = await resolver.scopeForProfile('p1');

      expect(canonicalScopeId(scope)).toBe(profileScopeId('p1'));
    });
  });

  describe('illegal input', () => {
    it('rejects an empty profile id', async () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });

      await expect(resolver.scopeForProfile('  ')).rejects.toThrow(/profile/i);
    });
  });

  describe('compatibility', () => {
    it('produces the same profile scope as the domain value object', async () => {
      const resolver = new MemoryScopeResolver({ projectFacts: factsPort() });

      const scope = await resolver.scopeForProfile('p1');

      expect(canonicalScopeId(scope)).toBe(
        canonicalScopeId(createProfileScope({ profileId: 'p1' })),
      );
    });

    it('produces the same project scope as the domain value object', async () => {
      const resolver = new MemoryScopeResolver({
        projectFacts: factsPort({ activeProjectForProfile: async () => 'proj-7' }),
      });

      const scope = await resolver.scopeForProfile('p1');

      expect(canonicalScopeId(scope)).toBe(
        canonicalScopeId(createProjectScope({ profileId: 'p1', projectId: 'proj-7' })),
      );
    });
  });
});
