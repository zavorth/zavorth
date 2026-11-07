import { canonicalToLegacyIsolationMode, toLegacyPersona, legacyCreateToCanonical } from '../../../src/infrastructure/personas/LegacyPersonaAdapter.js';
import { createPersona } from '../../../src/domain/personas/Persona.js';

describe('LegacyPersonaAdapter', () => {
  it('maps canonical isolation modes to legacy without silent downgrade of unknowns', () => {
    expect(canonicalToLegacyIsolationMode('docker')).toBe('docker');
    expect(canonicalToLegacyIsolationMode('microvm')).toBe('external-sandbox');
    expect(canonicalToLegacyIsolationMode('desktop')).toBe('direct');
  });

  it('converts a canonical persona to a legacy persona for the task runner', () => {
    const persona = createPersona({ id: 'researcher', displayName: 'Researcher', vocation: 'Finds answers', systemPrompt: 'R.', isolationMode: 'direct' });
    const legacy = toLegacyPersona(persona);
    expect(legacy.id).toBe('researcher');
    expect(legacy.name).toBe('Researcher');
    expect(legacy.role).toBe('Finds answers');
  });

  it('converts a legacy create input to canonical', () => {
    const canonical = legacyCreateToCanonical({ id: 'a', name: 'A', role: 'V', systemPrompt: 'P.', isolationMode: 'wsl' });
    expect(canonical.displayName).toBe('A');
    expect(canonical.vocation).toBe('V');
    expect(canonical.isolationMode).toBe('wsl');
  });
});
