import type { PlatformKey } from '../../../../contracts/core/PlatformContract.js';
import type { EnvFileEntry } from '../../../workspace/application/EnvFileService.js';

export type ChannelInstallMode =
  | 'native'
  | 'bridge'
  | 'local'
  | 'stub'
  | 'cloud-api'
  | 'baileys'
  | 'signal-cli'
  | 'mac-bridge'
  | 'graph-bot'
  | 'meta-messaging'
  | 'local-outbox'
  | 'smtp-imap';

export type ChannelModeDefinition = {
  requiredEnvKeys: string[];
  recommendedMode: ChannelInstallMode;
  webhookPath: string | null;
  summary: string;
  scaffoldEntries: (root: string) => EnvFileEntry[];
  directories: (root: string) => string[];
  nextSteps: (webhookUrl: string | null) => string[];
};

/**
 * Scaffold recipe registered per channel. Each channel owns its mode
 * detection, supported modes and mode-specific env recipes, so the installer
 * stays a generic orchestration pipeline. `channelId: null` marks the generic
 * fallback strategy for channels without a dedicated registration.
 */
export type ChannelScaffoldStrategy = {
  channelId: PlatformKey | null;
  modes: readonly ChannelInstallMode[];
  recommendedMode: ChannelInstallMode;
  detectCurrentMode: (envMap: Record<string, string>) => ChannelInstallMode | null;
  buildModeDefinition: (mode: ChannelInstallMode) => ChannelModeDefinition;
};
