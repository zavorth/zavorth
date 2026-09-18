import { loadZavorthYaml } from './zavorthYaml.js';

export interface DesktopYamlSection {
  readonly resourceHistoryMaxEntries?: number;
}

export function loadDesktopYaml(projectRoot?: string): DesktopYamlSection {
  const section = loadZavorthYaml(projectRoot).desktop;
  if (!section || typeof section !== 'object') {
    return {};
  }
  const resourceHistoryMaxEntries =
    typeof section.resourceHistoryMaxEntries === 'number' &&
    Number.isFinite(section.resourceHistoryMaxEntries)
      ? section.resourceHistoryMaxEntries
      : undefined;
  return { resourceHistoryMaxEntries };
}
