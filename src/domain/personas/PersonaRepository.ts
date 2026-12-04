import type { Persona, RevisePersonaPatch } from './Persona.js';

export interface PersonaRepository {
  list(): Promise<readonly Persona[]>;
  get(personaId: string): Promise<Persona | null>;
  create(persona: Persona): Promise<void>;
  revise(personaId: string, patch: RevisePersonaPatch): Promise<Persona>;
  dismiss(personaId: string): Promise<void>;
}
