import {
  FORGE_ISOLATION_STEPS,
  describeIsolationStep,
  exportPersona,
  forkToCreateInput,
  importedToCreateInput,
  isForgeIsolationStep,
  parsePersonaExport,
  serializePersonaExport,
  slugifyForgeId,
} from '../../../src/domain/personas/Forge.js';
import { createPersona } from '../../../src/domain/personas/Persona.js';

function makePersona() {
  return createPersona({
    id: 'database-specialist',
    displayName: 'Database Specialist',
    vocation: 'Database Performance, SQL & Schema Specialist',
    systemPrompt: 'You optimize SQL.',
    isolationMode: 'direct',
  });
}

describe('Forge domain', () => {
  it('exposes ordered isolation steps with transparent permissions', () => {
    expect(FORGE_ISOLATION_STEPS).toEqual(['direct', 'docker', 'wsl', 'temp-worktree', 'desktop', 'microvm', 'wasm']);
    expect(isForgeIsolationStep('docker')).toBe(true);
    expect(isForgeIsolationStep('nope')).toBe(false);
    expect(describeIsolationStep('microvm').permissions.length).toBeGreaterThan(0);
    expect(describeIsolationStep('direct').permissions.length).toBeGreaterThan(0);
    expect(describeIsolationStep('wasm').securityLevel).toBe('wasm');
  });

  it('round-trips a persona through .zavorth-persona.json', () => {
    const persona = makePersona();
    const json = serializePersonaExport(exportPersona(persona));
    const parsed = parsePersonaExport(json);
    expect(parsed.format).toBe('zavorth-persona');
    const input = importedToCreateInput(parsed);
    expect(input.id).toBe('database-specialist');
    expect(input.systemPrompt).toBe('You optimize SQL.');
  });

  it('rejects foreign payloads and forks with a fresh id', () => {
    expect(() => parsePersonaExport('{"format":"nope"}')).toThrow('not supported');
    const persona = makePersona();
    const fork = forkToCreateInput(persona, 'database-specialist-fork');
    expect(fork.id).toBe('database-specialist-fork');
    expect(fork.systemPrompt).toBe('You optimize SQL.');
    expect(slugifyForgeId('Create a Database Bot')).toBe('create-a-database-bot');
  });
});
