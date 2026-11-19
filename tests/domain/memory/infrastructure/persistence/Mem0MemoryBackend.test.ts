import { Mem0MemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/Mem0MemoryBackend';
import { createMemoryCitation } from '../../../../../src/domain/memory/domain/MemoryCitation.js';

const CITATION = createMemoryCitation({
  origin: 'owner',
  eventIds: ['test-event'],
  references: ['test:memory'],
});

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('Mem0MemoryBackend', () => {
  it('stays unavailable when no API key is configured', async () => {
    const importer = jest.fn();
    const backend = new Mem0MemoryBackend('', asPartial(importer));

    await expect(backend.isAvailable()).resolves.toBe(false);
    expect(importer).not.toHaveBeenCalled();
  });

  it('loads the client dynamically when the SDK is available', async () => {
    const add = jest.fn().mockResolvedValue({ id: 'mem-1' });
    const search = jest.fn().mockResolvedValue([
      { id: 'mem-1', memory: 'usuario prefere respostas curtas', metadata: { scope_id: 'scope-1' } },
    ]);
    const importer = jest.fn().mockResolvedValue({
      MemoryClient: class {
        public add = add;
        public search = search;
      },
    });
    const backend = new Mem0MemoryBackend('mem0-test-key', asPartial(importer));

    await expect(backend.isAvailable()).resolves.toBe(true);
    await backend.addMemory('u1', 'fato importante', { scopeId: 'scope-1', citation: CITATION });
    // A remote record is visible only to a caller that asks for its scope: the
    // backend never serves a memory whose scope it cannot prove.
    await expect(backend.searchMemory('u1', 'respostas', { scopeIds: ['scope-1'] })).resolves.toEqual([
      'usuario prefere respostas curtas',
    ]);
    expect(add).toHaveBeenCalledWith(
      'fato importante',
      expect.objectContaining({
        user_id: 'u1',
        metadata: expect.objectContaining({ scope_id: 'scope-1', citation_origin: 'owner' }),
      }),
    );
    expect(search).toHaveBeenCalledWith(
      'respostas',
      expect.objectContaining({ user_id: 'u1' }),
    );
  });
});
