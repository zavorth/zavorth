import { loadZavorthYaml } from './zavorthYaml.js';

export interface UiYamlSection {
  readonly skin?: string;
  readonly reducedMotion?: boolean;
  readonly asciiLogo?: boolean;
  readonly quiet?: boolean;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function loadUiYaml(projectRoot?: string): UiYamlSection {
  const section = loadZavorthYaml(projectRoot).ui;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    skin: pickString(section.skin),
    reducedMotion: pickBoolean(section.reducedMotion),
    asciiLogo: pickBoolean(section.asciiLogo),
    quiet: pickBoolean(section.quiet),
  };
}
