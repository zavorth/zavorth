import type { CanonicalIsolationMode } from './IsolationMode.js';
import { deriveFace, type PersonaFace } from './PersonaFace.js';
import type { PersonaHabit } from './PersonaHabit.js';
import type { PersonaHome } from './PersonaHome.js';

export type { CanonicalIsolationMode } from './IsolationMode.js';

export type PersonaPosture = Readonly<Record<string, number>>;

export interface PresentationHints {
  readonly collectionId: string | null;
  readonly collectionName: string | null;
  readonly shelved: boolean;
  readonly pinned: boolean;
}

export interface Persona {
  readonly id: string;
  readonly displayName: string;
  readonly vocation: string;
  readonly summary: string | null;
  readonly systemPrompt: string;
  readonly modelPreference: string | null;
  readonly allowedTools: readonly string[] | null;
  readonly allowedDomains: readonly string[] | null;
  readonly isolationMode: CanonicalIsolationMode;
  readonly posture: PersonaPosture;
  readonly face: PersonaFace;
  readonly home: PersonaHome | null;
  readonly habits: readonly PersonaHabit[];
  readonly presentation: PresentationHints;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreatePersonaInput {
  readonly id: string;
  readonly displayName: string;
  readonly vocation: string;
  readonly summary?: string | null;
  readonly systemPrompt: string;
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[] | null;
  readonly allowedDomains?: readonly string[] | null;
  readonly isolationMode: CanonicalIsolationMode;
  readonly posture?: PersonaPosture;
}

export interface RevisePersonaPatch {
  readonly displayName?: string;
  readonly vocation?: string;
  readonly summary?: string | null;
  readonly systemPrompt?: string;
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[] | null;
  readonly allowedDomains?: readonly string[] | null;
  readonly isolationMode?: CanonicalIsolationMode;
  readonly posture?: PersonaPosture;
  readonly face?: PersonaFace;
  readonly home?: PersonaHome | null;
  readonly habits?: readonly PersonaHabit[];
  readonly presentation?: PresentationHints;
}

const PERSONA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const PRINTABLE_LIMITS = { displayName: 80, vocation: 160 } as const;

export function isValidPersonaId(value: string): boolean {
  return PERSONA_ID_PATTERN.test(value);
}

function assertDisplayName(value: string): void {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Persona displayName is required.');
  if (trimmed.length > PRINTABLE_LIMITS.displayName) throw new Error('Persona displayName is too long.');
}

function assertVocation(value: string): void {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Persona vocation is required.');
  if (trimmed.length > PRINTABLE_LIMITS.vocation) throw new Error('Persona vocation is too long.');
}

function assertSystemPrompt(value: string): void {
  if (!value.trim()) throw new Error('Persona systemPrompt is required.');
}

function assertPosture(posture: PersonaPosture): void {
  for (const [trait, value] of Object.entries(posture)) {
    if (!trait.trim()) throw new Error('Posture trait must not be empty.');
    if (value < 0 || value > 1) throw new Error(`Posture trait ${trait} must be between 0 and 1.`);
  }
}

export function validateCreatePersona(input: CreatePersonaInput): void {
  if (!isValidPersonaId(input.id)) throw new Error(`Invalid persona id: ${input.id}`);
  assertDisplayName(input.displayName);
  assertVocation(input.vocation);
  assertSystemPrompt(input.systemPrompt);
  if (input.posture) assertPosture(input.posture);
}

export function createPersona(input: CreatePersonaInput): Persona {
  validateCreatePersona(input);
  const now = new Date().toISOString();
  return {
    id: input.id,
    displayName: input.displayName.trim(),
    vocation: input.vocation.trim(),
    summary: input.summary ? input.summary.trim() : null,
    systemPrompt: input.systemPrompt.trim(),
    modelPreference: input.modelPreference ?? null,
    allowedTools: input.allowedTools ? [...input.allowedTools] : null,
    allowedDomains: input.allowedDomains ? [...input.allowedDomains] : null,
    isolationMode: input.isolationMode,
    posture: { ...(input.posture ?? {}) },
    face: deriveFace(input.id),
    home: null,
    habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: now,
    updatedAt: now,
  };
}

export function revisePersona(persona: Persona, patch: RevisePersonaPatch): Persona {
  const revised: Persona = {
    id: persona.id,
    displayName: patch.displayName ? patch.displayName.trim() : persona.displayName,
    vocation: patch.vocation ? patch.vocation.trim() : persona.vocation,
    summary: patch.summary !== undefined ? (patch.summary ? patch.summary.trim() : null) : persona.summary,
    systemPrompt: patch.systemPrompt ? patch.systemPrompt.trim() : persona.systemPrompt,
    modelPreference: patch.modelPreference !== undefined ? patch.modelPreference : persona.modelPreference,
    allowedTools: patch.allowedTools !== undefined ? patch.allowedTools : persona.allowedTools,
    allowedDomains: patch.allowedDomains !== undefined ? patch.allowedDomains : persona.allowedDomains,
    isolationMode: patch.isolationMode ?? persona.isolationMode,
    posture: patch.posture ? { ...patch.posture } : { ...persona.posture },
    face: patch.face ?? persona.face,
    home: patch.home !== undefined ? patch.home : persona.home,
    habits: patch.habits ? [...patch.habits] : [...persona.habits],
    presentation: patch.presentation ?? persona.presentation,
    createdAt: persona.createdAt,
    updatedAt: new Date().toISOString(),
  };
  assertDisplayName(revised.displayName);
  assertVocation(revised.vocation);
  assertSystemPrompt(revised.systemPrompt);
  assertPosture(revised.posture);
  return revised;
}

export function shelvePersona(persona: Persona): Persona {
  return revisePersona(persona, { presentation: { ...persona.presentation, shelved: true } });
}

export function unshelvePersona(persona: Persona): Persona {
  return revisePersona(persona, { presentation: { ...persona.presentation, shelved: false } });
}

export function canDismissPersona(persona: Persona, defaultPersonaId: string): boolean {
  return persona.id !== defaultPersonaId;
}
