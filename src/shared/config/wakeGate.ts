import { loadZavorthYaml } from './zavorthYaml.js';

export interface WakeYamlSection {
  readonly ttlSeconds?: number;
  readonly embedded?: boolean;
  readonly command?: string;
  readonly args?: string;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function loadWakeYaml(projectRoot?: string): WakeYamlSection {
  const section = loadZavorthYaml(projectRoot).wake;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    ttlSeconds: pickNumber(section.ttlSeconds),
    embedded: pickBoolean(section.embedded),
    command: pickString(section.command),
    args: pickString(section.args),
  };
}
