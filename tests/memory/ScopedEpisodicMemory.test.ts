import fs from 'fs';
import os from 'os';
import path from 'path';
import { ContextEngine } from '../../src/domain/memory/application/context-engine/ContextEngine.js';
import { EpisodicMemoryBridge } from '../../src/domain/memory/application/context-engine/EpisodicMemoryBridge.js';
import { MemoryService } from '../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { MemoryScopeResolver } from '../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import { SessionAnchorService } from '../../src/domain/memory/application/scope/SessionAnchorService.js';
import { RepositorySignatureReader } from '../../src/domain/memory/infrastructure/workspace/RepositorySignatureReader.js';
import {
  canonicalScopeId,
  createProfileScope,
  createProjectScope,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';
import { Database } from '../../src/shared/infrastructure/storage/Database.js';
import { config } from '../../src/shared/config/index.js';
import type { ToolDefinition } from '../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const ANCHOR = createProjectScope({ profileId: 'p1', projectId: 'proj-api' });
const OTHER_PROJECT = createProjectScope({ profileId: 'p1', projectId: 'proj-web' });
const PERSONAL = createProfileScope({ profileId: 'p1' });

const anchorId = canonicalScopeId(ANCHOR);
const otherProjectId = canonicalScopeId(OTHER_PROJECT);
const personalId = canonicalScopeId(PERSONAL);

const ANCHOR_OPTIONS = {
  scopeId: anchorId,
  scopeIdentity: 'project:p1/proj-api',
  scopeLabel: 'proj-api',
};

const OTHER_PROJECT_OPTIONS = {
  scopeId: otherProjectId,
  scopeIdentity: 'project:p1/proj-web',
  scopeLabel: 'proj-web',
};

const PERSONAL_OPTIONS = {
  scopeId: personalId,
  scopeIdentity: 'profile:p1',
  scopeLabel: 'p1 (personal)',
};

describe('Scoped episodic memory (Fase 1.2/1.3 — the scope is part of the identity)', () => {
  const originalDbPath = config.dbPath;
  const originalDbEncryptionKey = config.dbEncryptionKey;
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-scoped-memory-'));
    (asPartial(config)).dbPath = path.join(tempDir, 'memory.db');
    (asPartial(config)).dbEncryptionKey = 'memory-test-key';
  });

  afterEach(() => {
    ((asPartial(Database)).instance as Database | null)?.close?.();
    (asPartial(config)).dbPath = originalDbPath;
    (asPartial(config)).dbEncryptionKey = originalDbEncryptionKey;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe('isolation between scopes', () => {
    it('hides an anchor memory from a read scoped to another project', async () => {
      const memoryService = new MemoryService();
      const userId = 'scope-isolation-user';

      await memoryService.remember(
        userId,
        'api_deploy',
        'Deploy window is Sunday',
        'episode',
        ANCHOR_OPTIONS,
      );

      const own = await memoryService.listRelevant(userId, 'deploy window sunday', 8, {
        scopeIds: [anchorId],
      });
      const foreign = await memoryService.listRelevant(userId, 'deploy window sunday', 8, {
        scopeIds: [otherProjectId],
      });

      expect(own.map((entry) => entry.key)).toContain('api_deploy');
      expect(foreign.map((entry) => entry.key)).not.toContain('api_deploy');
    });

    it('carries the scope of the row it returns', async () => {
      const memoryService = new MemoryService();
      const userId = 'scope-identity-user';

      await memoryService.remember(
        userId,
        'scoped_fact',
        'The API uses pino logging',
        'general',
        ANCHOR_OPTIONS,
      );

      const [entry] = await memoryService.listRelevant(userId, 'pino logging', 8, {
        scopeIds: [anchorId],
      });

      expect(entry?.scope_id).toBe(anchorId);
    });

    it('refuses a read without a scope instead of returning everything', async () => {
      const memoryService = new MemoryService();

      await expect(
        memoryService.listRelevant('scope-empty-user', 'anything', 8, { scopeIds: [] }),
      ).rejects.toThrow(/scope/i);
    });

    it('refuses a write without a scope', async () => {
      const memoryService = new MemoryService();

      await expect(
        memoryService.remember('scope-empty-user', 'no_scope', 'value', 'general', { scopeId: '' }),
      ).rejects.toThrow(/scope/i);
    });
  });

  describe('the recall ladder', () => {
    it('reads the personal profile of the same profile alongside the anchor', async () => {
      const memoryService = new MemoryService();
      const userId = 'scope-ladder-user';

      await memoryService.remember(
        userId,
        'personal_preference',
        'The operator prefers Portuguese',
        'general',
        PERSONAL_OPTIONS,
      );

      const withLadder = await memoryService.listRelevant(userId, 'prefers portuguese', 8, {
        scopeIds: [anchorId, personalId],
      });
      const anchorOnly = await memoryService.listRelevant(userId, 'prefers portuguese', 8, {
        scopeIds: [anchorId],
      });

      expect(withLadder.map((entry) => entry.key)).toContain('personal_preference');
      expect(anchorOnly.map((entry) => entry.key)).not.toContain('personal_preference');
    });

    it('never reads another profile', async () => {
      const memoryService = new MemoryService();
      const userId = 'scope-cross-profile-user';
      const otherProfile = canonicalScopeId(createProfileScope({ profileId: 'p2' }));

      await memoryService.remember(
        userId,
        'other_profile_fact',
        'Private to p2',
        'general',
        {
          scopeId: otherProfile,
          scopeIdentity: 'profile:p2',
          scopeLabel: 'p2 (personal)',
        },
      );

      const hits = await memoryService.listRelevant(userId, 'private to p2', 8, {
        scopeIds: [anchorId, personalId],
      });

      expect(hits.map((entry) => entry.key)).not.toContain('other_profile_fact');
    });
  });

  describe('the episodic bridge', () => {
    it('persists an episode in the scope it was given', async () => {
      const memoryService = new MemoryService();
      const bridge = new EpisodicMemoryBridge({ autoPersist: true, autoRecall: true });
      bridge.attach(memoryService);
      const userId = 'scope-bridge-user';

      const base = Date.parse('2026-02-01T09:00:00.000Z');
      const events = [
        {
          id: 'e1',
          timestamp: new Date(base).toISOString(),
          surface: 'cli',
          chatId: 'c1',
          userId,
          role: 'user' as const,
          content: 'In Zavorth we always run npm run check before commits.',
        },
        {
          id: 'e2',
          timestamp: new Date(base + 1000).toISOString(),
          surface: 'cli',
          chatId: 'c1',
          userId,
          role: 'assistant' as const,
          content: 'Understood.',
        },
      ];

      await bridge.persistEpisode(events, userId, anchorId);

      const own = await bridge.recall('npm run check before commits', userId, [anchorId]);
      const foreign = await bridge.recall('npm run check before commits', userId, [otherProjectId]);

      expect(own.memories.length).toBeGreaterThanOrEqual(1);
      expect(foreign.memories).toHaveLength(0);
    });

    it('refuses to persist an episode without a scope', async () => {
      const memoryService = new MemoryService();
      const bridge = new EpisodicMemoryBridge({ autoPersist: true, autoRecall: true });
      bridge.attach(memoryService);

      await expect(
        bridge.persistEpisode(
          [
            {
              id: 'x1',
              timestamp: new Date().toISOString(),
              surface: 'cli',
              chatId: 'c1',
              userId: 'scope-bridge-empty-user',
              role: 'user' as const,
              content: 'text',
            },
          ],
          'scope-bridge-empty-user',
          '',
        ),
      ).rejects.toThrow(/scope/i);
    });

    it('refuses to recall without a scope', async () => {
      const memoryService = new MemoryService();
      const bridge = new EpisodicMemoryBridge({ autoPersist: true, autoRecall: true });
      bridge.attach(memoryService);

      await expect(
        bridge.recall('anything', 'scope-bridge-empty-user', []),
      ).rejects.toThrow(/scope/i);
    });
  });

  describe('the context engine', () => {
    it('threads the scope ladder into the recall of the turn', async () => {
      const noFacts = {
        projectForCwd: async () => null,
        activeProjectForProfile: async () => null,
      };
      const engine = new ContextEngine({
        sessionAnchorService: new SessionAnchorService(
          new MemoryScopeResolver({ projectFacts: noFacts }),
          noFacts,
          new RepositorySignatureReader(),
        ),
      });
      const recallSpy = jest.fn().mockResolvedValue({
        memories: [],
        contextBlock: '',
        totalSearched: 0,
        searchTimeMs: 0,
      });
      engine.attachEpisodicBridge({
        recall: recallSpy,
      } as never);

      const tools: ToolDefinition[] = [];
      await engine.prepareAsync(
        'question',
        'user-9',
        'chat-9',
        'cli',
        tools,
        'system',
        null,
        null,
        {
          sessionId: 'chat-9::user-9',
          surface: 'cli',
          profileId: 'p1',
        },
      );

      expect(recallSpy).toHaveBeenCalledTimes(1);
      const [, , scopes] = recallSpy.mock.calls[0] as [string, string, string[]];
      expect(scopes[0]).toContain('profile:p1');
      expect(scopes).toContain(`profile:p1@profile`);
    });
  });
});
