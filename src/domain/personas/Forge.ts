import type { CreatePersonaInput, Persona } from './Persona.js';
import type { CanonicalIsolationMode } from './IsolationMode.js';

// The Forge wizard is a view over the central Sparks isolation taxonomy
// (SparkContracts.SparkIsolationMode + SparkExecutor's CRM security levels).
// It does not invent its own modes: every step below maps to a central level.
export const FORGE_ISOLATION_STEPS = ['direct', 'docker', 'wsl', 'temp-worktree', 'desktop', 'microvm', 'wasm'] as const;

export type ForgeIsolationStep = (typeof FORGE_ISOLATION_STEPS)[number];

export interface IsolationStepDescriptor {
  readonly step: ForgeIsolationStep;
  readonly canonicalMode: CanonicalIsolationMode;
  readonly securityLevel: 'local-jail' | 'container' | 'microvm' | 'wasm';
  readonly title: string;
  readonly summary: string;
  readonly permissions: readonly string[];
}

const DESCRIPTORS: readonly IsolationStepDescriptor[] = [
  {
    step: 'direct',
    canonicalMode: 'direct',
    securityLevel: 'local-jail',
    title: 'Direct',
    summary: 'Runs inside the gateway process with the same access as the gateway itself.',
    permissions: ['process environment', 'filesystem as gateway', 'network as gateway'],
  },
  {
    step: 'docker',
    canonicalMode: 'docker',
    securityLevel: 'container',
    title: 'Docker',
    summary: 'Runs inside a container with an isolated filesystem.',
    permissions: ['container filesystem', 'limited network', 'no host mounts unless configured'],
  },
  {
    step: 'wsl',
    canonicalMode: 'wsl',
    securityLevel: 'container',
    title: 'WSL',
    summary: 'Runs inside the Linux subsystem for Linux-native toolchains.',
    permissions: ['Linux subsystem filesystem', 'Linux network namespace'],
  },
  {
    step: 'temp-worktree',
    canonicalMode: 'temp-worktree',
    securityLevel: 'container',
    title: 'Temp worktree',
    summary: 'Runs in a disposable git worktree, discarded after the turn.',
    permissions: ['temporary worktree checkout', 'no access to the main checkout'],
  },
  {
    step: 'desktop',
    canonicalMode: 'desktop',
    securityLevel: 'container',
    title: 'Desktop',
    summary: 'Runs with graphical desktop access for browser and UI automation.',
    permissions: ['desktop session', 'VNC display', 'window automation'],
  },
  {
    step: 'microvm',
    canonicalMode: 'microvm',
    securityLevel: 'microvm',
    title: 'MicroVM (Firecracker)',
    summary: 'Runs in a hardware-isolated micro virtual machine.',
    permissions: ['dedicated kernel boundary', 'minimal device surface', 'no direct host access'],
  },
  {
    step: 'wasm',
    canonicalMode: 'wasm',
    securityLevel: 'wasm',
    title: 'Wasm',
    summary: 'Runs in a WebAssembly sandbox with no daemon and no host access.',
    permissions: ['wasm sandbox', 'no host filesystem', 'no host network'],
  },
];

export function isForgeIsolationStep(value: string): value is ForgeIsolationStep {
  return (FORGE_ISOLATION_STEPS as readonly string[]).includes(value);
}

export function describeIsolationStep(step: ForgeIsolationStep): IsolationStepDescriptor {
  const descriptor = DESCRIPTORS.find((entry) => entry.step === step);
  if (!descriptor) throw new Error(`Unknown forge isolation step: ${step}`);
  return descriptor;
}

export function slugifyForgeId(value: string): string {
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(slug)) throw new Error(`Forge could not derive a valid persona id from: ${value}`);
  return slug;
}

export const PERSONA_EXPORT_FORMAT = 'zavorth-persona' as const;
export const PERSONA_EXPORT_VERSION = 1 as const;

export interface PersonaExportPayload {
  readonly format: typeof PERSONA_EXPORT_FORMAT;
  readonly version: typeof PERSONA_EXPORT_VERSION;
  readonly persona: {
    readonly id: string;
    readonly displayName: string;
    readonly vocation: string;
    readonly summary: string | null;
    readonly systemPrompt: string;
    readonly modelPreference: string | null;
    readonly allowedTools: readonly string[] | null;
    readonly allowedDomains: readonly string[] | null;
    readonly isolationMode: CanonicalIsolationMode;
    readonly posture: Readonly<Record<string, number>>;
  };
}

export function exportPersona(persona: Persona): PersonaExportPayload {
  return {
    format: PERSONA_EXPORT_FORMAT,
    version: PERSONA_EXPORT_VERSION,
    persona: {
      id: persona.id,
      displayName: persona.displayName,
      vocation: persona.vocation,
      summary: persona.summary,
      systemPrompt: persona.systemPrompt,
      modelPreference: persona.modelPreference,
      allowedTools: persona.allowedTools ? [...persona.allowedTools] : null,
      allowedDomains: persona.allowedDomains ? [...persona.allowedDomains] : null,
      isolationMode: persona.isolationMode,
      posture: { ...persona.posture },
    },
  };
}

export function serializePersonaExport(payload: PersonaExportPayload): string {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function parsePersonaExport(json: string): PersonaExportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    throw new Error('Persona export is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Persona export payload is invalid.');
  const record = parsed as Record<string, unknown>;
  if (record.format !== PERSONA_EXPORT_FORMAT) throw new Error('Persona export format is not supported.');
  if (record.version !== PERSONA_EXPORT_VERSION) throw new Error('Persona export version is not supported.');
  return parsed as PersonaExportPayload;
}

export function importedToCreateInput(payload: PersonaExportPayload, overrides?: { id?: string }): CreatePersonaInput {
  const source = payload.persona;
  return {
    id: overrides?.id ? overrides.id.trim() : source.id,
    displayName: source.displayName,
    vocation: source.vocation,
    summary: source.summary,
    systemPrompt: source.systemPrompt,
    modelPreference: source.modelPreference,
    allowedTools: source.allowedTools ? [...source.allowedTools] : null,
    allowedDomains: source.allowedDomains ? [...source.allowedDomains] : null,
    isolationMode: source.isolationMode,
    posture: source.posture ? { ...source.posture } : undefined,
  };
}

export function forkToCreateInput(source: Persona, newId: string): CreatePersonaInput {
  return {
    id: newId,
    displayName: source.displayName,
    vocation: source.vocation,
    summary: source.summary,
    systemPrompt: source.systemPrompt,
    modelPreference: source.modelPreference,
    allowedTools: source.allowedTools ? [...source.allowedTools] : null,
    allowedDomains: source.allowedDomains ? [...source.allowedDomains] : null,
    isolationMode: source.isolationMode,
    posture: { ...source.posture },
  };
}
