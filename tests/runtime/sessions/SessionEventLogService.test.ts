import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  SessionEventLogService,
  SessionEventLogMirror,
  type SessionEvent,
} from '../../../src/domain/execution/infrastructure/sessions/SessionEventLogService.js';
import {
  SessionPersistenceService,
  type StoredSession,
} from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

function createTempEventsDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-events-'));
}

function appendMessageTurns(
  log: SessionEventLogService,
  sessionId: string,
  turnCount: number,
): void {
  for (let turnIndex = 0; turnIndex < turnCount; turnIndex += 1) {
    log.append(sessionId, {
      kind: 'message.appended',
      turnIndex,
      role: 'user',
      content: `turn ${turnIndex}`,
    });
  }
}

describe('SessionEventLogService', () => {
  let eventsDir: string;
  let log: SessionEventLogService;

  beforeEach(() => {
    eventsDir = createTempEventsDir();
    log = new SessionEventLogService({ eventsDir });
  });

  afterEach(() => {
    fs.rmSync(eventsDir, { recursive: true, force: true });
  });

  it('appends events and replays them with a verified hash chain', () => {
    log.append('ses_roundtrip', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(log, 'ses_roundtrip', 3);

    const replay = log.replay('ses_roundtrip');

    expect(replay.integrity).toBe('ok');
    expect(replay.truncated).toBe(false);
    expect(replay.events).toHaveLength(4);
    expect(replay.events[0].payload.kind).toBe('session.created');
    expect(replay.events[3].seq).toBe(4);
    expect(replay.events[3].prevHash).toBe(replay.events[2].hash);
  });

  it('replays a session without events as missing', () => {
    const replay = log.replay('ses_absent');
    expect(replay.integrity).toBe('missing');
    expect(replay.events).toHaveLength(0);
  });

  it('detects tampering: a modified line fails hash verification', () => {
    log.append('ses_tamper', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    log.append('ses_tamper', { kind: 'session.closed' });

    const file = path.join(eventsDir, 'ses_tamper.jsonl');
    const lines = fs.readFileSync(file, 'utf-8').split('\n');
    const first = JSON.parse(lines[0]) as Record<string, unknown>;
    first.emittedAt = '2030-01-01T00:00:00.000Z';
    lines[0] = JSON.stringify(first);
    fs.writeFileSync(file, lines.join('\n'), 'utf-8');

    const replay = log.replay('ses_tamper');

    expect(replay.integrity).toBe('broken');
    expect(replay.events).toHaveLength(0);
    expect(replay.error).toContain('fails hash verification');
    expect(log.isChainBroken('ses_tamper')).toBe(true);
  });

  it('refuses to append onto a broken chain instead of building on corrupt history', () => {
    log.append('ses_broken', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    const file = path.join(eventsDir, 'ses_broken.jsonl');
    fs.appendFileSync(file, '{not json}\n', 'utf-8');

    const replay = log.replay('ses_broken');
    expect(replay.integrity).toBe('broken');
    expect(replay.error).toContain('not valid JSON');

    expect(() => log.append('ses_broken', { kind: 'session.closed' })).toThrow(/broken hash chain/);
  });

  it('rejects invalid session ids at the boundary', () => {
    expect(() => log.append('../evil', { kind: 'session.closed' })).toThrow(/Invalid session id/);
  });

  describe('forkByPrefix', () => {
    const sessionId = 'ses_fork_source';

    beforeEach(() => {
      log.append(sessionId, { kind: 'session.created', title: 'Source', directory: '/d', model: 'm' });
      appendMessageTurns(log, sessionId, 5);
    });

    it('copies the prefix and records the lineage event without touching the source', () => {
      const result = log.forkByPrefix(sessionId, 3);

      expect(result.ok).toBe(true);
      expect(result.copiedEvents).toBe(4);

      const forkReplay = log.replay(result.newSessionId);
      expect(forkReplay.integrity).toBe('ok');
      expect(forkReplay.events).toHaveLength(5);
      expect(forkReplay.events[0].payload.kind).toBe('session.created');
      expect(forkReplay.events[3].payload).toMatchObject({ kind: 'message.appended', turnIndex: 2 });
      expect(forkReplay.events[4].payload).toMatchObject({
        kind: 'session.forked',
        parentSessionId: sessionId,
        forkPointTurnIndex: 3,
      });

      const sourceReplay = log.replay(sessionId);
      expect(sourceReplay.events).toHaveLength(6);
    });

    it('rejects out-of-bounds fork points', () => {
      const result = log.forkByPrefix(sessionId, 9);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('out of bounds');
    });

    it('rejects forking a session whose log is corrupt', () => {
      const file = path.join(eventsDir, `${sessionId}.jsonl`);
      fs.appendFileSync(file, 'corrupted\n', 'utf-8');

      const result = log.forkByPrefix(sessionId, 2);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('corrupt');
    });

    it('rejects forking a session without an event log', () => {
      const result = log.forkByPrefix('ses_never_logged', 0);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('No event log exists');
    });
  });

  it('lists session ids that own event logs', () => {
    log.append('ses_list_a', { kind: 'session.created', title: 'A', directory: '/d', model: 'm' });
    log.append('ses_list_b', { kind: 'session.created', title: 'B', directory: '/d', model: 'm' });

    const ids = log.listSessionIdsWithEvents();
    expect(ids.sort()).toEqual(['ses_list_a', 'ses_list_b']);
  });
});

describe('SessionEventLogMirror', () => {
  let eventsDir: string;
  let log: SessionEventLogService;
  let mirror: SessionEventLogMirror;
  let sessionId: string;

  beforeEach(() => {
    eventsDir = createTempEventsDir();
    log = new SessionEventLogService({ eventsDir });
    mirror = new SessionEventLogMirror(log);
    sessionId = `ses_mirror_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  });

  afterEach(() => {
    mirror.detach();
    SessionPersistenceService.deleteSession(sessionId);
    fs.rmSync(eventsDir, { recursive: true, force: true });
  });

  it('mirrors saveSession lifecycle into created + message.appended events', () => {
    mirror.attach();

    const session: StoredSession = {
      id: sessionId,
      title: 'Mirror test',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        { id: 'm1', role: 'user', content: 'first', timestamp: Date.now() },
        { id: 'm2', role: 'assistant', content: 'second', timestamp: Date.now() },
      ],
      todos: [],
    };
    SessionPersistenceService.saveSession(session);

    const replay = log.replay(sessionId);
    expect(replay.integrity).toBe('ok');
    expect(replay.events[0].payload).toMatchObject({ kind: 'session.created', title: 'Mirror test' });
    expect(replay.events[1].payload).toMatchObject({ kind: 'message.appended', turnIndex: 0, content: 'first' });
    expect(replay.events[2].payload).toMatchObject({ kind: 'message.appended', turnIndex: 1, content: 'second' });
  });

  it('mirrors new messages from subsequent updates and the close event', () => {
    mirror.attach();

    const session: StoredSession = {
      id: sessionId,
      title: 'Mirror test',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [{ id: 'm1', role: 'user', content: 'first', timestamp: Date.now() }],
      todos: [],
    };
    SessionPersistenceService.saveSession(session);
    SessionPersistenceService.updateSession(sessionId, {
      messages: [
        { id: 'm1', role: 'user', content: 'first', timestamp: Date.now() },
        { id: 'm2', role: 'assistant', content: 'reply', timestamp: Date.now() },
      ],
    });
    SessionPersistenceService.closeSession(sessionId);

    const replay = log.replay(sessionId);
    const kinds = replay.events.map((event: SessionEvent) => event.payload.kind);
    expect(kinds).toEqual(['session.created', 'message.appended', 'message.appended', 'session.closed']);
  });
});
