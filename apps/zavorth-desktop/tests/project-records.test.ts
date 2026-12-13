import { describe, expect, it } from 'vitest';
import { dropFabricatedProjectRecords } from '../electron/bridge/ProjectRecords';
import type { ProjectRecord } from '../src/core/contracts/IpcContracts.js';

function record(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: 'proj-1',
    name: 'Operator project',
    path: 'C:\\projects\\operator',
    createdAt: 1,
    ...overrides,
  };
}

describe('dropFabricatedProjectRecords', () => {
  it('removes the two ids the old demo seed wrote', () => {
    const kept = dropFabricatedProjectRecords([
      record({ id: 'dev-workspace', name: 'DEV WORKSPACE', path: 'C:\\DEV WORKSPACE' }),
      record({ id: 'quantbrasil', name: 'QuantBrasil Redesign', path: 'C:\\DEV WORKSPACE\\Projetos\\QuantBrasil' }),
      record({ id: 'app-mobile', name: 'app', path: 'C:\\DEV WORKSPACE\\Projetos\\Zavorth\\apps\\android' }),
    ]);

    expect(kept.map((project) => project.id)).toEqual(['dev-workspace']);
  });

  it('keeps an operator project that shares a seeded directory', () => {
    const kept = dropFabricatedProjectRecords([
      record({
        id: 'proj-1712345678901',
        name: 'My QuantBrasil',
        path: 'C:\\DEV WORKSPACE\\Projetos\\QuantBrasil',
      }),
    ]);

    expect(kept).toHaveLength(1);
    expect(kept[0]?.id).toBe('proj-1712345678901');
  });

  it('keeps every record whose id the operator path generates', () => {
    const records = [record({ id: 'proj-1' }), record({ id: 'proj-2' }), record({ id: 'anything-else' })];

    expect(dropFabricatedProjectRecords(records)).toEqual(records);
  });

  it('returns an empty list unchanged and does not mutate the input', () => {
    const records = [record({ id: 'quantbrasil' }), record({ id: 'proj-1' })];

    expect(dropFabricatedProjectRecords([])).toEqual([]);
    dropFabricatedProjectRecords(records);
    expect(records).toHaveLength(2);
  });
});
