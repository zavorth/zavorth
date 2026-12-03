import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GatewayRoomTranscriptService } from '../../../../src/domain/gateway/application/GatewayRoomTranscriptService.js';

describe('GatewayRoomTranscriptService', () => {
  let tempDir: string;
  let service: GatewayRoomTranscriptService;

  const entry = (overrides: {
    id?: string;
    groupId?: string;
    turnId?: string;
    role?: 'user' | 'assistant';
    sessionId?: string | null;
    content?: string;
    at?: string;
  } = {}) => ({
    id: overrides.id ?? 'line-1',
    groupId: overrides.groupId ?? 'group-1',
    turnId: overrides.turnId ?? 'turn-1',
    role: overrides.role ?? ('assistant' as const),
    sessionId: overrides.sessionId === undefined ? 'session-a' : overrides.sessionId,
    content: overrides.content ?? 'hello',
    at: overrides.at ?? '2026-11-17T10:00:00.000Z',
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-transcript-'));
    service = new GatewayRoomTranscriptService({ directory: path.join(tempDir, 'rooms') });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('keeps the lines of the room in the order they were said', () => {
    service.append(entry({ id: 'line-1', content: 'first' }));
    service.append(entry({ id: 'line-2', content: 'second', role: 'user', sessionId: null }));

    const page = service.read('group-1');

    expect(page.entries.map((item) => item.content)).toEqual(['first', 'second']);
    expect(page.entries[1].role).toBe('user');
    expect(page.entries[1].sessionId).toBeNull();
    expect(page.hasMore).toBe(false);
    expect(page.nextBefore).toBe('line-1');
  });

  it('reads nothing for a room that never spoke', () => {
    const page = service.read('group-silent');

    expect(page.entries).toEqual([]);
    expect(page.hasMore).toBe(false);
    expect(page.nextBefore).toBeNull();
  });

  it('keeps the rooms apart', () => {
    service.append(entry({ id: 'a-1', groupId: 'group-a' }));
    service.append(entry({ id: 'b-1', groupId: 'group-b' }));

    expect(service.read('group-a').entries.map((item) => item.id)).toEqual(['a-1']);
    expect(service.read('group-b').entries.map((item) => item.id)).toEqual(['b-1']);
  });

  it('pages backwards through the transcript', () => {
    for (let index = 1; index <= 5; index += 1) {
      service.append(entry({ id: `line-${index}`, content: `line ${index}` }));
    }

    const newest = service.read('group-1', { limit: 2 });
    expect(newest.entries.map((item) => item.id)).toEqual(['line-4', 'line-5']);
    expect(newest.hasMore).toBe(true);

    const older = service.read('group-1', { limit: 2, before: newest.nextBefore });
    expect(older.entries.map((item) => item.id)).toEqual(['line-2', 'line-3']);
    expect(older.hasMore).toBe(true);

    const oldest = service.read('group-1', { limit: 2, before: older.nextBefore });
    expect(oldest.entries.map((item) => item.id)).toEqual(['line-1']);
    expect(oldest.hasMore).toBe(false);
  });

  it('drops the oldest lines when the room is over its retention limit', () => {
    const bounded = new GatewayRoomTranscriptService({
      directory: path.join(tempDir, 'rooms'),
      maxEntriesPerRoom: 3,
    });

    for (let index = 1; index <= 5; index += 1) {
      bounded.append(entry({ id: `line-${index}`, content: `line ${index}` }));
    }

    const page = bounded.read('group-1');
    expect(page.entries.map((item) => item.id)).toEqual(['line-3', 'line-4', 'line-5']);
  });

  it('removes the transcript of a room that no longer exists', () => {
    service.append(entry({ id: 'line-1' }));
    expect(service.read('group-1').entries).toHaveLength(1);

    const removed = service.remove('group-1');

    expect(removed).toBe(true);
    expect(service.read('group-1').entries).toEqual([]);
    expect(service.remove('group-1')).toBe(false);
  });

  it('skips a torn line and keeps the rest of the conversation', () => {
    service.append(entry({ id: 'line-1', content: 'intact' }));
    const filePath = path.join(tempDir, 'rooms', fs.readdirSync(path.join(tempDir, 'rooms'))[0]);
    fs.appendFileSync(filePath, '{"id":"torn","groupId":"gro\n', 'utf8');

    const page = service.read('group-1');

    expect(page.entries.map((item) => item.content)).toEqual(['intact']);
  });
});
