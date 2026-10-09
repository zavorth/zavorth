import { loadZavorthYaml } from './zavorthYaml.js';

export interface CompanionYamlSection {
  readonly mobileLeaseTtlMs?: number;
  readonly echoEdgeRateLimitWindowMs?: number;
  readonly nodeId?: string;
  readonly label?: string;
  readonly surface?: string;
  readonly heartbeatIntervalMs?: number;
  readonly capabilities?: string;
  readonly deviceModel?: string;
  readonly appVersion?: string;
  readonly networkType?: string;
  readonly locationLabel?: string;
  readonly meshBaseUrl?: string;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function loadCompanionYaml(projectRoot?: string): CompanionYamlSection {
  const section = loadZavorthYaml(projectRoot).companion;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    mobileLeaseTtlMs: pickNumber(section.mobileLeaseTtlMs),
    echoEdgeRateLimitWindowMs: pickNumber(section.echoEdgeRateLimitWindowMs),
    nodeId: pickString(section.nodeId),
    label: pickString(section.label),
    surface: pickString(section.surface),
    heartbeatIntervalMs: pickNumber(section.heartbeatIntervalMs),
    capabilities: pickString(section.capabilities),
    deviceModel: pickString(section.deviceModel),
    appVersion: pickString(section.appVersion),
    networkType: pickString(section.networkType),
    locationLabel: pickString(section.locationLabel),
    meshBaseUrl: pickString(section.meshBaseUrl),
  };
}
