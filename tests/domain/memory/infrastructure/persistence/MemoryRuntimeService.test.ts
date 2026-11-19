import type { IMemoryBackend, MemoryRecord } from '../../../../../src/domain/memory/domain/ports/IMemoryBackend';
import { LocalMemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/LocalMemoryBackend';
import { MemoryRuntimeService } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryRuntimeService';
import { createMemoryCitation } from '../../../../../src/domain/memory/domain/MemoryCitation.js';

const CITATION = createMemoryCitation({
  origin: 'owner',
  eventIds: ['test-event'],
  references: ['test:memory'],
});

function makeLocalMock(overrides: Record<string, unknown> = {}): LocalMemoryBackend {
 return {
 name: 'local',
 contractVersion: 2,
 isAvailable: jest.fn().mockResolvedValue(true),
 addMemory: jest.fn().mockResolvedValue(undefined),
 searchMemory: jest.fn().mockResolvedValue(['[contexto] zavorth']),
 addMemoryRecord: jest.fn().mockImplementation(async (userId: string, content: string) => {
 const now = new Date().toISOString();
 return {
 id: 'local-1',
 userId,
 content,
 metadata: { category: 'general', source: 'local', key: 'local-1' },
 createdAt: now,
 updatedAt: now,
 deletedAt: null,
 scopeId: 'scope-record',
 } satisfies MemoryRecord;
 }),
 searchMemoryRecords: jest.fn().mockResolvedValue([]),
 listMemoryRecords: jest.fn().mockResolvedValue([]),
 getMemoryRecord: jest.fn().mockResolvedValue(null),
 deleteMemory: jest.fn().mockResolvedValue(true),
 restoreMemory: jest.fn().mockResolvedValue(true),
 getMemoryService: jest.fn().mockReturnValue({}),
 ...overrides,
 } as unknown as LocalMemoryBackend;
}

describe('MemoryRuntimeService', () => {
 const SCOPE = 'scope-a';

 it('always persists locally in auto mode and syncs remote memory when available', async () => {
 const localBackend = makeLocalMock();
 const mem0Backend: IMemoryBackend = {
 name: 'mem0',
 contractVersion: 2,
 isAvailable: jest.fn().mockResolvedValue(true),
 addMemory: jest.fn().mockResolvedValue(undefined),
 searchMemory: jest.fn().mockResolvedValue(['usuario prefere zavorth']),
 };
 const runtime = new MemoryRuntimeService(localBackend, mem0Backend);

 const message = await runtime.addMemory('u1', 'usuario trabalha no Zavorth', {
 backend: 'auto',
 write: { scopeId: SCOPE, citation: CITATION },
 });

 expect(localBackend.addMemory).toHaveBeenCalledWith(
 'u1',
 'usuario trabalha no Zavorth',
 expect.objectContaining({ scopeId: SCOPE }),
 );
 expect(mem0Backend.addMemory).toHaveBeenCalledWith(
 'u1',
 'usuario trabalha no Zavorth',
 expect.objectContaining({ scopeId: SCOPE }),
 );
 expect(message).toContain('synced with Mem0');
 });

 it('falls back to local search when Mem0 is unavailable', async () => {
 const localBackend = makeLocalMock({
 searchMemory: jest.fn().mockResolvedValue(['[preferencia] respostas objetivas']),
 });
 const mem0Backend: IMemoryBackend = {
 name: 'mem0',
 isAvailable: jest.fn().mockResolvedValue(false),
 addMemory: jest.fn().mockResolvedValue(undefined),
 searchMemory: jest.fn().mockResolvedValue([]),
 };
 const runtime = new MemoryRuntimeService(localBackend, mem0Backend);

 const results = await runtime.searchMemory('u1', 'como voce responde?', {
 backend: 'auto',
 limit: 5,
 scopeIds: [SCOPE],
 });

 expect(results).toEqual(['[preferencia] respostas objetivas']);
 expect(mem0Backend.searchMemory).not.toHaveBeenCalled();
 });

 it('supports structured add with metadata write options', async () => {
 const localBackend = makeLocalMock();
 const mem0Backend: IMemoryBackend = {
 name: 'mem0',
 isAvailable: jest.fn().mockResolvedValue(false),
 addMemory: jest.fn().mockResolvedValue(undefined),
 searchMemory: jest.fn().mockResolvedValue([]),
 };
 const runtime = new MemoryRuntimeService(localBackend, mem0Backend);

 const record = await runtime.addMemoryRecord('u1', 'prefers dark mode', {
 backend: 'local',
 write: {
 key: 'pref_theme',
 metadata: { category: 'preference', tags: ['ui'] },
 scopeId: SCOPE,
  citation: CITATION,
 },
 });

 expect(record.content).toBe('prefers dark mode');
 expect(localBackend.addMemoryRecord).toHaveBeenCalledWith(
 'u1',
 'prefers dark mode',
 expect.objectContaining({ key: 'pref_theme', scopeId: SCOPE }),
 );
 });
});
