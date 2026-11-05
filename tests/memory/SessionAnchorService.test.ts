import {
  SessionAnchorService,
  resolveProfileId,
} from '../../src/domain/memory/application/scope/SessionAnchorService.js';
import { MemoryScopeResolver } from '../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import { RepositorySignatureReader } from '../../src/domain/memory/infrastructure/workspace/RepositorySignatureReader.js';
import { canonicalScopeId } from '../../src/domain/memory/domain/scope/MemoryScope.js';

const noFacts = {
  projectForCwd: async () => null,
  activeProjectForProfile: async () => null,
};

describe('SessionAnchorService (Fase 1.0 — the anchor ladder, end to end)', () => {
  describe('profile id', () => {
    it('uses the profile of the session when it is known', () => {
      expect(resolveProfileId('coder')).toBe('coder');
    });

    it('falls back to the default profile instead of an empty identity', () => {
      expect(resolveProfileId(null)).toBe('default');
      expect(resolveProfileId('   ')).toBe('default');
    });
  });

  describe('the ladder, from the strongest evidence down', () => {
    it('prefers the project bound to the session', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({ projectFacts: noFacts }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        boundProjectId: 'proj-session',
        cwd: 'C:\\work\\api',
      });

      expect(anchor.source).toBe('session-project');
      expect(anchor.scope.label).toBe('proj-session');
    });

    it('uses the project the gateway resolves for the working directory', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({
          projectFacts: {
            ...noFacts,
            projectForCwd: async () => ({ projectId: 'proj-cwd', cwd: 'C:\\work\\api' }),
          },
        }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        cwd: 'C:\\work\\api',
      });

      expect(anchor.source).toBe('cwd-project');
      expect(anchor.scope.label).toBe('proj-cwd');
    });

    it('falls back to the working directory when the gateway knows no project', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({ projectFacts: noFacts }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        cwd: 'C:\\work\\solo',
      });

      expect(anchor.source).toBe('workspace-root');
    });

    it('falls back to the personal profile when the session has no working directory', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({ projectFacts: noFacts }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'telegram',
        profileId: 'p1',
      });

      expect(anchor.source).toBe('profile-personal');
    });

    it('anchors a channel on the active project of the profile', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({
          projectFacts: { ...noFacts, activeProjectForProfile: async () => 'proj-active' },
        }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'telegram',
        profileId: 'p1',
      });

      expect(anchor.source).toBe('profile-active-project');
      expect(anchor.scope.label).toBe('proj-active');
    });

    it('never anchors a channel on the project of another profile', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({
          projectFacts: { ...noFacts, activeProjectForProfile: async () => 'proj-of-p2' },
        }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'telegram',
        profileId: 'p1',
      });

      expect(anchor.scope.identity.profileId).toBe('p1');
    });

    it('degrades to the personal profile when the gateway fails', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({
          projectFacts: {
            ...noFacts,
            projectForCwd: async () => {
              throw new Error('gateway offline');
            },
          },
        }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'desktop',
        profileId: 'p1',
        cwd: 'C:\\work\\api',
      });

      expect(anchor.source).toBe('workspace-root');
    });
  });

  describe('repository identity — the anchor survives a move', () => {
    it('anchors on the remote signature when the working directory is a repository', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({ projectFacts: noFacts }),
        new RepositorySignatureReader(),
      );

      const anchor = await service.anchorFor({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        cwd: process.cwd(),
      });

      // The repository of this project is read from its own .git/config.
      expect(anchor.source).toBe('repository');
      expect(canonicalScopeId(anchor.scope)).toContain('repo:p1/');
    });
  });

  describe('no drift', () => {
    it('keeps the first anchor when the session moves to another folder', async () => {
      const service = new SessionAnchorService(
        new MemoryScopeResolver({ projectFacts: noFacts }),
        new RepositorySignatureReader(),
      );

      const first = await service.anchorFor({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        cwd: 'C:\\work\\api',
      });
      const second = await service.anchorFor({
        sessionId: 's1',
        surface: 'cli',
        profileId: 'p1',
        cwd: 'D:\\elsewhere\\other',
      });

      expect(second.canonicalScopeId).toBe(first.canonicalScopeId);
    });
  });
});
