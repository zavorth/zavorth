import { createPersona, revisePersona, canDismissPersona, shelvePersona } from '../../../src/domain/personas/Persona.js';

function makeInput() {
  return {
    id: 'researcher',
    displayName: 'Researcher',
    vocation: 'Finds answers with receipts',
    systemPrompt: 'You research with receipts.',
    isolationMode: 'direct' as const,
  };
}

describe('Persona aggregate', () => {
  it('creates a persona with derived face and empty home', () => {
    const persona = createPersona(makeInput());
    expect(persona.id).toBe('researcher');
    expect(persona.face.seed).toBe('researcher');
    expect(persona.home).toBeNull();
    expect(persona.habits).toEqual([]);
  });

  it('refuses an invalid id', () => {
    expect(() => createPersona({ ...makeInput(), id: 'Not A Valid Id!' })).toThrow('Invalid persona id');
  });

  it('refuses an empty vocation', () => {
    expect(() => createPersona({ ...makeInput(), vocation: ' ' })).toThrow('vocation is required');
  });

  it('revises displayName without touching id', () => {
    const persona = createPersona(makeInput());
    const revised = revisePersona(persona, { displayName: 'Deep Researcher' });
    expect(revised.displayName).toBe('Deep Researcher');
    expect(revised.id).toBe('researcher');
    expect(revised.updatedAt).not.toBe('');
  });

  it('shelves and unshelves via presentation hints', () => {
    const persona = createPersona(makeInput());
    const shelved = shelvePersona(persona);
    expect(shelved.presentation.shelved).toBe(true);
    expect(shelved.displayName).toBe(persona.displayName);
  });

  it('protects the default persona from dismissal', () => {
    const persona = createPersona(makeInput());
    expect(canDismissPersona(persona, 'researcher')).toBe(false);
    expect(canDismissPersona(persona, 'executor')).toBe(true);
  });
});
