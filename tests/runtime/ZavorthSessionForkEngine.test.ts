import type { ZavorthSessionRecord } from '../../src/domain/execution/infrastructure/sessions/ZavorthSessionForkEngine';
import { ZavorthSessionForkEngine, ZavorthInMemorySessionStore } from '../../src/domain/execution/infrastructure/sessions/ZavorthSessionForkEngine';;

describe('ZavorthSessionForkEngine', () => {
  let store: ZavorthInMemorySessionStore;
  let engine: ZavorthSessionForkEngine;

  beforeEach(async () => {
    store = new ZavorthInMemorySessionStore();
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
    expect(branches.map((b) => b.title)).toEqual(['Branch 1', 'Branch 2']);
  });
});
