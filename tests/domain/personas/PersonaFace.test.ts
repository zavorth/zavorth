import { deriveFace, hashPersonaId } from '../../../src/domain/personas/PersonaFace.js';
import { toCanonicalIsolationMode } from '../../../src/domain/personas/IsolationMode.js';
import { migrateLegacyPersonaToV2, PersonaV2Schema } from '../../../src/domain/personas/schemas.js';

describe('PersonaFace', () => {
  it('derives the same face for the same id', () => {
    expect(deriveFace('researcher')).toEqual(deriveFace('researcher'));
  });

  it('derives different seeds for different ids', () => {
    expect(hashPersonaId('researcher')).not.toBe(hashPersonaId('executor'));
  });
});

describe('IsolationMode', () => {
  it('maps legacy sandbox to temp-worktree', () => {
    expect(toCanonicalIsolationMode('sandbox')).toBe('temp-worktree');
  });

  it('refuses unknown modes instead of downgrading silently', () => {
    expect(() => toCanonicalIsolationMode('unknown-mode')).toThrow('Unknown isolation mode');
  });
});

describe('Migration v1 to v2', () => {
  it('migrates a legacy persona record to v2 with a derived face', () => {
    const legacy = {
      id: 'researcher',
      name: 'Researcher',
      role: 'Finds answers',
      avatar: 'robot',
      systemPrompt: 'You research.',
      isolationMode: 'wsl',
      allowedTools: ['read_file'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const migrated = migrateLegacyPersonaToV2(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.id).toBe('researcher');
    expect(migrated.displayName).toBe('Researcher');
    expect(migrated.vocation).toBe('Finds answers');
    expect(migrated.face?.seed).toBe('researcher');
    expect(() => PersonaV2Schema.parse(migrated)).not.toThrow();
  });
});
