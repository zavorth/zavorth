import { z } from 'zod';
import type { ZavorthEnsembleIsolationMode } from '../../../../../domain/execution/agents/ZavorthEnsembleTypes.js';

export type PersonaIsolationMode = ZavorthEnsembleIsolationMode;

/**
 * Every isolation mode a persona may run in, in the order the contract
 * validates them.
 *
 * The list lives here, next to the type it enumerates, so a caller that
 * receives a mode from the wire can narrow it against the same source the
 * validator reads instead of keeping a private copy that drifts.
 */
export const PERSONA_ISOLATION_MODES: readonly PersonaIsolationMode[] = [
  'direct',
  'temp-worktree',
  'docker',
  'wsl',
  'external-sandbox',
];

export const PersonaPostureSchema = z.record(
  z.string().min(1),
  z.number().min(0).max(1),
);

export type PersonaPosture = z.infer<typeof PersonaPostureSchema>;

export interface IMemoryProvider {
  query(namespace: string, text: string, limit?: number): Promise<string[]>;
  store(namespace: string, entry: string, metadata?: Record<string, unknown>): Promise<void>;
  clear(namespace: string): Promise<void>;
}

export interface LivingPersonaContract {
  id: string;
  name: string;
  posture: PersonaPosture;
  compiledPosturePrompt?: string;
  memoryNamespace: string;
  isolationMode: PersonaIsolationMode;
  allowedTools: string[];
}

export interface PersonaRoutine {
  id: string;
  name: string;
  cronExpression: string;
  taskPrompt: string;
  targetChannel?: string | null;
  enabled: boolean;
  lastRunAt?: string | null;
}

export interface Persona {
  id: string;
  name: string;
  role: string;
  avatar: string;
  systemPrompt: string;
  modelPreference?: string | null;
  allowedTools?: string[] | null;
  allowedDomains?: string[] | null;
  isolationMode: PersonaIsolationMode;
  passiveInspectionEnabled: boolean;
  scheduleRoutines?: PersonaRoutine[];
  posture?: PersonaPosture;
  metadata?: Record<string, unknown>;
  /**
   * Which other personas this persona may hand off work to.
   * Empty array means no handoff targets (this persona is a leaf).
   * Absent means handoff is not configured for this persona.
   */
  mayAddress?: readonly string[] | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePersonaInput {
  id: string;
  name: string;
  role: string;
  avatar?: string;
  systemPrompt: string;
  modelPreference?: string | null;
  allowedTools?: string[] | null;
  allowedDomains?: string[] | null;
  isolationMode?: PersonaIsolationMode;
  passiveInspectionEnabled?: boolean;
  scheduleRoutines?: PersonaRoutine[];
  posture?: PersonaPosture;
  metadata?: Record<string, unknown>;
  /** Which other personas this persona may hand off work to. */
  mayAddress?: readonly string[] | null;
}

export interface UpdatePersonaInput {
  name?: string;
  role?: string;
  avatar?: string;
  systemPrompt?: string;
  modelPreference?: string | null;
  allowedTools?: string[] | null;
  allowedDomains?: string[] | null;
  isolationMode?: PersonaIsolationMode;
  passiveInspectionEnabled?: boolean;
  scheduleRoutines?: PersonaRoutine[];
  posture?: PersonaPosture;
  metadata?: Record<string, unknown>;
  /** Which other personas this persona may hand off work to. */
  mayAddress?: readonly string[] | null;
}

export function sanitizePersonaId(rawId: string): string {
  let cleaned = String(rawId || '').trim().toLowerCase();
  while (cleaned.startsWith('@')) {
    cleaned = cleaned.slice(1);
  }
  const allowedChars: string[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    const code = char.charCodeAt(0);
    const isAlpha = (code >= 97 && code <= 122); // a-z
    const isDigit = (code >= 48 && code <= 57);  // 0-9
    const isSpecial = char === '_' || char === '-';
    if (isAlpha || isDigit || isSpecial) {
      allowedChars.push(char);
    } else {
      if (allowedChars.length > 0 && allowedChars[allowedChars.length - 1] !== '-') {
        allowedChars.push('-');
      }
    }
  }
  let result = allowedChars.join('');
  while (result.startsWith('-')) {
    result = result.slice(1);
  }
  while (result.endsWith('-')) {
    result = result.slice(0, -1);
  }
  return result;
}

export function validatePersonaInput(input: CreatePersonaInput): { valid: boolean; error?: string } {
  const sanitizedId = sanitizePersonaId(input.id);
  if (!sanitizedId) {
    return { valid: false, error: 'Persona ID is required and must contain alphanumeric characters.' };
  }
  if (!input.name || !input.name.trim()) {
    return { valid: false, error: 'Persona name is required.' };
  }
  if (!input.role || !input.role.trim()) {
    return { valid: false, error: 'Persona role is required.' };
  }
  if (!input.systemPrompt || !input.systemPrompt.trim()) {
    return { valid: false, error: 'Persona systemPrompt is required.' };
  }

  const validIsolationModes = PERSONA_ISOLATION_MODES;

  if (input.isolationMode && !validIsolationModes.includes(input.isolationMode)) {
    return {
      valid: false,
      error: `Invalid isolationMode '${input.isolationMode}'. Valid modes: ${validIsolationModes.join(', ')}`,
    };
  }

  return { valid: true };
}
