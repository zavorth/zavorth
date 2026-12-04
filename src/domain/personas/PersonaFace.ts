export type FaceArchetype = 'orb' | 'leaf' | 'cube' | 'bud' | 'puff' | 'sun';

export interface PersonaFace {
  readonly seed: string;
  readonly archetype: FaceArchetype;
  readonly palette: string;
  readonly locked: boolean;
}

const ARCHETYPES: readonly FaceArchetype[] = ['orb', 'leaf', 'cube', 'bud', 'puff', 'sun'];

const PALETTES: readonly string[] = [
  '#7c6cff', '#2dd4bf', '#f59e0b', '#ef4444', '#22c55e',
  '#3b82f6', '#ec4899', '#a78bfa', '#14b8a6', '#f97316',
];

export function hashPersonaId(personaId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < personaId.length; index += 1) {
    hash ^= personaId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export function deriveFace(personaId: string): PersonaFace {
  const hash = hashPersonaId(personaId);
  return {
    seed: personaId,
    archetype: ARCHETYPES[hash % ARCHETYPES.length],
    palette: PALETTES[Math.floor(hash / ARCHETYPES.length) % PALETTES.length],
    locked: false,
  };
}

export function lockFace(face: PersonaFace): PersonaFace {
  return { seed: face.seed, archetype: face.archetype, palette: face.palette, locked: true };
}
