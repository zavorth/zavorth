import {
  ZavorthSessionForkEngine,
  type ZavorthForkSessionResult,
  type ZavorthSessionLineage,
  type ZavorthSessionRecord,
  type ZavorthSessionStoreAdapter,
} from '../../src/domain/execution/infrastructure/sessions/ZavorthSessionForkEngine';

class OwnerBackedTestStore implements ZavorthSessionStoreAdapter {
  public readonly sessions = new Map<string, ZavorthSessionRecord>();
  public readonly forkByPrefix = jest.fn(
    async (
      sourceSessionId: string,
      retainedTurns: number,
      options: {
        newSessionId?: string;
        title?: string;
        surface?: string;
        metadata?: Record<string, unknown>;
      } = {},
    ): Promise<ZavorthForkSessionResult> => {
      const source = this.sessions.get(sourceSessionId);
      if (!source) {
        return {
          ok: false,
          forkedSessionId: null,
          sourceSessionId,
          messagesCopied: 0,
          lineage: null,
          error: `Source session not found: ${sourceSessionId}`,
        };
      }

      const forkedSessionId = options.newSessionId ?? `ses_owner_${sourceSessionId}`;
      const branchTitle = options.title ?? `${source.title} (Fork #${retainedTurns})`;
      const lineage: ZavorthSessionLineage = {
        parentSessionId: sourceSessionId,
        forkPointMessageId: source.messages[retainedTurns - 1]?.id ?? null,
        forkPointTurnIndex: retainedTurns - 1,
        branchTitle,
        forkedAt: Date.now(),
        originatingSurface: options.surface ?? 'generic',
      };
      const branch: ZavorthSessionRecord = {
        id: forkedSessionId,
        title: branchTitle,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: source.messages.slice(0, retainedTurns).map((message) => ({
          ...message,
          id: `copied_${message.id}`,
          metadata: {
            ...(message.metadata ?? {}),
            forkSourceMessageId: message.id,
          },
        })),
        lineage,
        metadata: options.metadata ?? {},
      };
      this.sessions.set(forkedSessionId, branch);

      return {
        ok: true,
        forkedSessionId,
        sourceSessionId,
        messagesCopied: retainedTurns,
        lineage,
        error: null,
      };
    },
  );

  public async getSession(sessionId: string): Promise<ZavorthSessionRecord | null> {
    return this.sessions.get(sessionId) ?? null;
  }

  public async saveSession(session: ZavorthSessionRecord): Promise<void> {
    this.sessions.set(session.id, session);
  }

  public async listBranches(parentSessionId: string): Promise<ZavorthSessionRecord[]> {
    return [...this.sessions.values()].filter(
      (session) => session.lineage?.parentSessionId === parentSessionId,
    );
  }
}

describe('ZavorthSessionForkEngine', () => {
  let store: OwnerBackedTestStore;
  let engine: ZavorthSessionForkEngine;

  beforeEach(async () => {
    store = new OwnerBackedTestStore();
    engine = new ZavorthSessionForkEngine(store);

    const initialSession: ZavorthSessionRecord = {
      id: 'session-main-1',
      title: 'Architecture Discussion',
      createdAt: 1000,
      updatedAt: 1000,
      messages: [
        { id: 'm1', role: 'user', text: 'Plan a microservice system' },
        { id: 'm2', role: 'assistant', text: 'Here is approach A using REST' },
        { id: 'm3', role: 'user', text: 'What about approach B using GraphQL?' },
        { id: 'm4', role: 'assistant', text: 'Here is approach B using GraphQL' },
      ],
    };

    await store.saveSession(initialSession);
    store.forkByPrefix.mockClear();
  });

  it('forks a session from a specific message ID with full previous context', async () => {
    const result = await engine.forkSession({
      sourceSessionId: 'session-main-1',
      messageId: 'm2',
      branchTitle: 'REST Exploration Branch',
      surface: 'web',
    });

    expect(result.ok).toBe(true);
    expect(result.forkedSessionId).toBeDefined();
    expect(result.messagesCopied).toBe(2);
    expect(result.lineage).toEqual({
      parentSessionId: 'session-main-1',
      forkPointMessageId: 'm2',
      forkPointTurnIndex: 1,
      branchTitle: 'REST Exploration Branch',
      forkedAt: expect.any(Number),
      originatingSurface: 'web',
    });

    const forkedSession = await store.getSession(result.forkedSessionId!);
    expect(forkedSession).toBeDefined();
    expect(forkedSession?.messages.length).toBe(2);
    expect(forkedSession?.messages[0].text).toBe('Plan a microservice system');
    expect(forkedSession?.messages[1].text).toBe('Here is approach A using REST');
    expect(forkedSession?.messages[0].metadata?.forkSourceMessageId).toBe('m1');
    expect(forkedSession?.messages[1].metadata?.forkSourceMessageId).toBe('m2');
  });

  it('forks a session by turn index correctly', async () => {
    const result = await engine.forkSession({
      sourceSessionId: 'session-main-1',
      turnIndex: 0,
      surface: 'telegram',
    });

    expect(result.ok).toBe(true);
    expect(result.messagesCopied).toBe(1);
    expect(result.lineage?.originatingSurface).toBe('telegram');
    expect(result.lineage?.forkPointTurnIndex).toBe(0);

    const forked = await store.getSession(result.forkedSessionId!);
    expect(forked?.messages.length).toBe(1);
  });

  it('delegates the cut and metadata to the owner-backed store', async () => {
    await engine.forkSession({
      sourceSessionId: 'session-main-1',
      turnIndex: 1,
      metadata: { reason: 'architecture-review' },
    });

    expect(store.forkByPrefix).toHaveBeenCalledWith(
      'session-main-1',
      2,
      expect.objectContaining({
        metadata: expect.objectContaining({
          reason: 'architecture-review',
          isFork: true,
        }),
      }),
    );
  });

  it('returns error when source session does not exist', async () => {
    const result = await engine.forkSession({
      sourceSessionId: 'non-existent-session',
      turnIndex: 0,
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Source session not found');
  });

  it('returns error when messageId is not found in source session', async () => {
    const result = await engine.forkSession({
      sourceSessionId: 'session-main-1',
      messageId: 'unknown-msg-id',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('Message ID unknown-msg-id not found');
  });

  it('lists all child branches of a parent session', async () => {
    await engine.forkSession({
      sourceSessionId: 'session-main-1',
      turnIndex: 1,
      branchTitle: 'Branch 1',
    });

    await engine.forkSession({
      sourceSessionId: 'session-main-1',
      turnIndex: 3,
      branchTitle: 'Branch 2',
    });

    const branches = await engine.listBranches('session-main-1');
    expect(branches.length).toBe(2);
    expect(branches.map((branch) => branch.title)).toEqual(['Branch 1', 'Branch 2']);
  });
});
