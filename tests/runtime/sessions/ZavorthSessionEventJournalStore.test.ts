import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  SessionEventJournal,
  type SessionEvent,
} from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { ZavorthSessionEventJournalStore } from '../../../src/domain/execution/infrastructure/sessions/ZavorthSessionEventJournalStore.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionForkService } from '../../../src/domain/execution/infrastructure/sessions/SessionForkService.js';
import {
  ZavorthSessionForkEngine,
  type ZavorthSessionRecord,
} from '../../../src/domain/execution/infrastructure/sessions/ZavorthSessionForkEngine.js';

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-journal-store-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

function forkShapedRecord(sessionId: string, parentSessionId: string, messageCount: number): ZavorthSessionRecord {
  return {
    id: sessionId,
    title: `${parentSessionId} branch`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: Array.from({ length: messageCount }, (_, index) => ({
      id: `copied_${index}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
      text: `copied turn ${index}`,
      metadata: {},
    })),
    lineage: {
      parentSessionId,
      forkPointMessageId: `copied_${messageCount - 1}`,
      forkPointTurnIndex: messageCount - 1,
      branchTitle: `${parentSessionId} branch`,
      forkedAt: Date.now(),
      originatingSurface: 'test',
    },
    metadata: { isFork: true },
  };
}

describe('ZavorthSessionEventJournalStore', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;
  let projection: SessionJournalProjection;
  let forkService: SessionForkService;
  let store: ZavorthSessionEventJournalStore;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    journal = new SessionEventJournal({ dbPath });
    projection = new SessionJournalProjection(journal);
    forkService = new SessionForkService(journal, projection);
    store = new ZavorthSessionEventJournalStore({
      journal,
      projection,
      forkOwner: forkService,
    });
  });

  afterEach(() => {
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('returns null for a session without an event journal', async () => {
    expect(await store.getSession('ses_unknown')).toBeNull();
  });

  it('delegates branching to the bound fork owner', async () => {
    const forkFromTurn = jest.fn(() => ({
      ok: true,
      newSessionId: 'ses_owner_branch',
      parentSessionId: 'ses_owner_source',
      retainedTurns: 2,
      title: 'Owner branch',
      forkedAt: '2026-11-15T00:00:00.000Z',
      surface: 'web',
    }));
    const delegatingStore = new ZavorthSessionEventJournalStore({
      journal,
      projection,
      forkOwner: {
        forkFromTurn,
        forkWholeSession: jest.fn(() => ({
          ok: false,
          newSessionId: '',
          parentSessionId: '',
          retainedTurns: 0,
          title: '',
          forkedAt: '',
          surface: 'web',
          error: 'not used',
          reason: 'not-found' as const,
        })),
      },
    });

    const result = await delegatingStore.forkByPrefix('ses_owner_source', 2, { surface: 'web' });

    expect(forkFromTurn).toHaveBeenCalledWith('ses_owner_source', 2, { surface: 'web' });
    expect(result.ok).toBe(true);
    expect(result.forkedSessionId).toBe('ses_owner_branch');
    expect(result.lineage?.originatingSurface).toBe('web');
  });

  it('persists a fork-shaped record as appends and reconstructs it by replay', async () => {
    const record = forkShapedRecord('ses_branch_1', 'ses_parent_1', 3);
    await store.saveSession(record);

    const replay = journal.replay('ses_branch_1');
    const kinds = replay.events.map((event: SessionEvent) => event.payload.kind);
    expect(kinds).toEqual(['session.created', 'message.appended', 'message.appended', 'message.appended', 'session.forked']);
    expect(replay.events[4].payload).toMatchObject({ parentSessionId: 'ses_parent_1', forkPointTurnIndex: 3 });

    const loaded = await store.getSession('ses_branch_1');
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe('ses_parent_1 branch');
    expect(loaded?.messages).toHaveLength(3);
    expect(loaded?.lineage?.parentSessionId).toBe('ses_parent_1');
    expect(loaded?.lineage?.forkPointTurnIndex).toBe(2);
  });

  it('is idempotent: saving the same record twice does not duplicate events', async () => {
    const record = forkShapedRecord('ses_branch_idem', 'ses_parent_idem', 2);
    await store.saveSession(record);
    const firstReplay = journal.replay('ses_branch_idem');
    await store.saveSession(record);
    const secondReplay = journal.replay('ses_branch_idem');

    expect(secondReplay.events).toHaveLength(firstReplay.events.length);
    expect(secondReplay.integrity).toBe('ok');
  });

  it('rejects writes that would truncate the append-only journal', async () => {
    const full = forkShapedRecord('ses_branch_trunc', 'ses_parent_trunc', 4);
    await store.saveSession(full);

    const truncated: ZavorthSessionRecord = { ...full, messages: full.messages.slice(0, 2) };
    await expect(store.saveSession(truncated)).rejects.toThrow(/would truncate/);
  });

  it('lists sibling branches of a parent session', async () => {
    await store.saveSession(forkShapedRecord('ses_branch_a', 'ses_parent_list', 1));
    await store.saveSession(forkShapedRecord('ses_branch_b', 'ses_parent_list', 2));
    await store.saveSession(forkShapedRecord('ses_branch_other', 'ses_other_parent', 1));

    const branches = await store.listBranches('ses_parent_list');
    const branchIds = branches.map((branch) => branch.id).sort();
    expect(branchIds).toEqual(['ses_branch_a', 'ses_branch_b']);
  });
});

describe('ZavorthSessionForkEngine over the event journal store', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;
  let projection: SessionJournalProjection;
  let forkService: SessionForkService;
  let store: ZavorthSessionEventJournalStore;
  let engine: ZavorthSessionForkEngine;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    journal = new SessionEventJournal({ dbPath });
    projection = new SessionJournalProjection(journal);
    forkService = new SessionForkService(journal, projection);
    store = new ZavorthSessionEventJournalStore({
      journal,
      projection,
      forkOwner: forkService,
    });
    engine = new ZavorthSessionForkEngine(store);
  });

  afterEach(() => {
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('forks a session by turn index with full lineage', async () => {
    await store.saveSession({
      id: 'ses_engine_source',
      title: 'Source',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        { id: 'm0', role: 'user', text: 'first question', metadata: {} },
        { id: 'm1', role: 'assistant', text: 'first answer', metadata: {} },
        { id: 'm2', role: 'user', text: 'second question', metadata: {} },
      ],
      lineage: null,
      metadata: {},
    });

    const result = await engine.forkSession({ sourceSessionId: 'ses_engine_source', turnIndex: 1 });

    expect(result.ok).toBe(true);
    expect(result.messagesCopied).toBe(2);
    expect(result.lineage?.parentSessionId).toBe('ses_engine_source');

    const forked = await store.getSession(result.forkedSessionId as string);
    expect(forked?.messages).toHaveLength(2);
    expect(forked?.lineage?.parentSessionId).toBe('ses_engine_source');
    expect(forked?.lineage?.forkPointTurnIndex).toBe(1);

    const branches = await store.listBranches('ses_engine_source');
    expect(branches.map((branch) => branch.id)).toEqual([result.forkedSessionId]);
  });

  it('reports a missing source session without throwing', async () => {
    const result = await engine.forkSession({ sourceSessionId: 'ses_ghost' });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('not found');
  });
});
