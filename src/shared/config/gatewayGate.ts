import { loadZavorthYaml } from './zavorthYaml.js';

export interface GatewayYamlSection {
  readonly acpxBridgeEnabled?: boolean;
  readonly acpxBridgeServerId?: string;
  readonly acpxBridgeStdioCommand?: string;
  readonly acpxBridgeStdioArgs?: string;
  readonly acpxBridgeSessionTimeoutMs?: number;
  readonly codexAcpBridgeEnabled?: boolean;
  readonly claudeCodeCliBridgeEnabled?: boolean;
  readonly aigatewayGatewayEnabled?: boolean;
  readonly externalAgentGatewayRegistry?: string;
  readonly firecrackerWslBridgeIdleMs?: number;
}

export interface BridgeYamlSection {
  readonly profileName?: string;
  readonly mode?: string;
  readonly windowTitle?: string;
  readonly windowStrategy?: string;
  readonly reuseLiveSession?: boolean;
  readonly startNewConversationPerTask?: boolean;
  readonly autoCleanBeforeTask?: boolean;
  readonly cli?: string;
  readonly cliPath?: string;
  readonly mcpServer?: string;
  readonly endpoint?: string;
  readonly remoteSidecarEnabled?: boolean;
  readonly remoteDoctorRepairCooldownMinutes?: number;
  readonly remoteDoctorFlappingWindowMinutes?: number;
  readonly remoteDoctorFlappingThreshold?: number;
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

export function loadGatewayYaml(projectRoot?: string): GatewayYamlSection {
  const section = loadZavorthYaml(projectRoot).gateway;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
  acpxBridgeEnabled: pickBoolean(section.acpxBridgeEnabled),
  acpxBridgeServerId: pickString(section.acpxBridgeServerId),
  acpxBridgeStdioCommand: pickString(section.acpxBridgeStdioCommand),
  acpxBridgeStdioArgs: pickString(section.acpxBridgeStdioArgs),
  acpxBridgeSessionTimeoutMs: pickNumber(section.acpxBridgeSessionTimeoutMs),
    codexAcpBridgeEnabled: pickBoolean(section.codexAcpBridgeEnabled),
    claudeCodeCliBridgeEnabled: pickBoolean(section.claudeCodeCliBridgeEnabled),
    aigatewayGatewayEnabled: pickBoolean(section.aigatewayGatewayEnabled),
    externalAgentGatewayRegistry: pickString(section.externalAgentGatewayRegistry),
    firecrackerWslBridgeIdleMs: pickNumber(section.firecrackerWslBridgeIdleMs),
  };
}

export function loadBridgeYaml(projectRoot?: string): BridgeYamlSection {
  const section = loadZavorthYaml(projectRoot).bridge;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
  profileName: pickString(section.profileName),
  mode: pickString(section.mode),
  windowTitle: pickString(section.windowTitle),
  windowStrategy: pickString((section as Record<string, unknown>).windowStrategy),
    reuseLiveSession: pickBoolean(section.reuseLiveSession),
    startNewConversationPerTask: pickBoolean(section.startNewConversationPerTask),
    autoCleanBeforeTask: pickBoolean(section.autoCleanBeforeTask),
  cli: pickString(section.cli),
  cliPath: pickString(section.cliPath),
  mcpServer: pickString(section.mcpServer),
  endpoint: pickString(section.endpoint),
  remoteSidecarEnabled: pickBoolean(section.remoteSidecarEnabled),
  remoteDoctorRepairCooldownMinutes: pickNumber(section.remoteDoctorRepairCooldownMinutes),
  remoteDoctorFlappingWindowMinutes: pickNumber(section.remoteDoctorFlappingWindowMinutes),
  remoteDoctorFlappingThreshold: pickNumber(section.remoteDoctorFlappingThreshold),
  };
}
