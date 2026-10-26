/**
 * ChannelsRuntimePort
 *
 * Identity type re-exports plus lazy factories and call-throughs for the
 * collaborators the guarded channels domain tier constructs: the first-run
 * services, the gateway channel adapter registry, the channel approval
 * strings, the runtime inbound message vocabulary and the local state file
 * resolver. The re-exported types ARE the originals (no drift is possible).
 */

export type { FirstRunPersonalizationService } from '../../application/services/FirstRunPersonalizationService.js';
export type { ZavorthFirstRunHumanOnboardingService } from '../../domain/workspace/application/ZavorthFirstRunHumanOnboardingService.js';
export type { GatewayChannelAdapterRegistryService } from '../../domain/channels/infrastructure/gateway/GatewayChannelAdapterRegistryService.js';
export type { ChannelApprovalMessageKey } from '../../i18n/localization/channelApprovalStrings.js';
export type { NormalizedInboundMessage } from '../../domain/execution/infrastructure/agent/contracts/index.js';
export type { VoiceTelemetryService } from '../../domain/observability/infrastructure/VoiceTelemetryService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class ChannelsRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Channels runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'ChannelsRuntimePortUnavailableError';
  }
}

type FirstRunPersonalizationModule = typeof import('../../application/services/FirstRunPersonalizationService.js');

/** Creates the first-run personalization service used by the mesh onboarding gate. */
export function createFirstRunPersonalizationService(
  ...args: ConstructorParameters<FirstRunPersonalizationModule['FirstRunPersonalizationService']>
): InstanceType<FirstRunPersonalizationModule['FirstRunPersonalizationService']> {
  const module = lazyRequire(
    '../../application/services/FirstRunPersonalizationService.js',
    'FirstRunPersonalizationService',
  ) as FirstRunPersonalizationModule;
  return new module.FirstRunPersonalizationService(...args);
}

type FirstRunHumanOnboardingModule = typeof import('../../domain/workspace/application/ZavorthFirstRunHumanOnboardingService.js');

/** Creates the first-run human onboarding service used by the mesh onboarding gate. */
export function createZavorthFirstRunHumanOnboardingService(
  ...args: ConstructorParameters<FirstRunHumanOnboardingModule['ZavorthFirstRunHumanOnboardingService']>
): InstanceType<FirstRunHumanOnboardingModule['ZavorthFirstRunHumanOnboardingService']> {
  const module = lazyRequire(
    '../../domain/workspace/application/ZavorthFirstRunHumanOnboardingService.js',
    'ZavorthFirstRunHumanOnboardingService',
  ) as FirstRunHumanOnboardingModule;
  return new module.ZavorthFirstRunHumanOnboardingService(...args);
}

type GatewayChannelAdapterRegistryModule = typeof import('../../domain/channels/infrastructure/gateway/GatewayChannelAdapterRegistryService.js');

/** Creates the gateway channel adapter registry used by the channel mesh service. */
export function createGatewayChannelAdapterRegistryService(
  ...args: ConstructorParameters<GatewayChannelAdapterRegistryModule['GatewayChannelAdapterRegistryService']>
): InstanceType<GatewayChannelAdapterRegistryModule['GatewayChannelAdapterRegistryService']> {
  const module = lazyRequire(
    '../../domain/channels/infrastructure/gateway/GatewayChannelAdapterRegistryService.js',
    'GatewayChannelAdapterRegistryService',
  ) as GatewayChannelAdapterRegistryModule;
  return new module.GatewayChannelAdapterRegistryService(...args);
}

type ChannelApprovalStringsModule = typeof import('../../i18n/localization/channelApprovalStrings.js');

/** Formats a channel approval string with locale cascade (call-through). */
export function formatChannelApprovalStringViaPort(
  ...args: Parameters<ChannelApprovalStringsModule['formatChannelApprovalString']>
): ReturnType<ChannelApprovalStringsModule['formatChannelApprovalString']> {
  const module = lazyRequire(
    '../../i18n/localization/channelApprovalStrings.js',
    'formatChannelApprovalString',
  ) as ChannelApprovalStringsModule;
  return module.formatChannelApprovalString(...args);
}

type LocalStatePathsModule = typeof import('../../shared/config/localStatePaths.js');

/** Resolves a canonical `.zavorth` local state file path (call-through). */
export function resolveZavorthLocalStateFileViaPort(
  ...args: Parameters<LocalStatePathsModule['resolveZavorthLocalStateFile']>
): ReturnType<LocalStatePathsModule['resolveZavorthLocalStateFile']> {
  const module = lazyRequire('../../shared/config/localStatePaths.js', 'resolveZavorthLocalStateFile') as LocalStatePathsModule;
  return module.resolveZavorthLocalStateFile(...args);
}

type VoiceTelemetryModule = typeof import('../../domain/observability/infrastructure/VoiceTelemetryService.js');

/** Creates the voice telemetry service used by the telegram audio handler. */
export function createVoiceTelemetryService(): InstanceType<VoiceTelemetryModule['VoiceTelemetryService']> {
  const module = lazyRequire(
    '../../domain/observability/infrastructure/VoiceTelemetryService.js',
    'VoiceTelemetryService',
  ) as VoiceTelemetryModule;
  return new module.VoiceTelemetryService();
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ChannelsRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
