import type {
  PlatformImplementationState,
  PlatformKey,
  PlatformReadiness,
  PlatformTransport,
} from '../../../contracts/core/PlatformContract.js';

export type CapabilityDescriptor = {
  platform: PlatformKey;
  implementationState: PlatformImplementationState;
  readiness: PlatformReadiness;
  configured: boolean;
  transport: PlatformTransport;
  envKeys: string[];
  notes: string[];
};

export type DiscordBridgeRuntimeStatus = {
  mode: 'bridge' | 'native' | 'unknown';
  enabled: boolean;
  started: boolean;
  lastError: string | null;
};

export type WhatsAppRuntimeStatus = {
  mode: 'local' | 'cloud-api' | 'baileys' | 'unknown';
  enabled: boolean;
  started: boolean;
  recipientsConfigured: number;
  provider: 'local' | 'cloud-api' | 'baileys' | 'unknown';
  providerConfigured: boolean;
  providerDecision: string | null;
  webhookConfigured: boolean;
  sessionDirConfigured: boolean;
  lastError: string | null;
};

export type SlackRuntimeStatus = {
  mode: 'local' | 'native' | 'unknown';
  enabled: boolean;
  started: boolean;
  recipientsConfigured: number;
  transport: 'native' | 'local' | 'unknown';
  nativeConfigured: boolean;
  apiBaseUrl: string | null;
  workspaceConfigured: boolean;
  lastError: string | null;
};

export type PlannedChannelRuntimeStatus = {
  enabled: boolean;
  started: boolean;
  recipientsConfigured: number;
  mode: string;
  transport: PlatformTransport | 'unknown';
  providerConfigured: boolean;
  platform: string | null;
  lastError: string | null;
};

export type PlatformCapabilityRuntime = {
  readDiscordBridgeRuntimeStatus: () => DiscordBridgeRuntimeStatus | null;
  readWhatsAppRuntimeStatus: () => WhatsAppRuntimeStatus | null;
  readSlackRuntimeStatus: () => SlackRuntimeStatus | null;
  readPlannedChannelRuntimeStatus: (filePath: string) => PlannedChannelRuntimeStatus | null;
  envValue: (key: string) => string;
  envList: (key: string) => string[];
  envBoolean: (key: string, fallback?: boolean) => boolean;
};
