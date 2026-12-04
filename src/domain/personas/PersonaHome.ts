export interface PersonaHome {
  readonly personaId: string;
  readonly conversationId: string;
}

export function validateHome(home: PersonaHome): void {
  if (!home.personaId.trim()) {
    throw new Error('Home persona id is required.');
  }
  if (!home.conversationId.trim()) {
    throw new Error('Home conversation id is required.');
  }
}

export function createHome(personaId: string, conversationId: string): PersonaHome {
  const home: PersonaHome = { personaId, conversationId };
  validateHome(home);
  return home;
}
