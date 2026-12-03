import path from 'node:path';
import type { ZavorthPluginRegistrationContext } from '../../contracts/core/PluginRuntimeContract.js';
import { SharedRuntimeMeetingBrowserDriver } from '../browser/SharedRuntimeMeetingBrowserDriver.js';
import { CanonicalMeetingParticipationFactory } from './CanonicalMeetingParticipationFactory.js';
import type { MeetingAgentConsult } from './MeetingAgentParticipationContract.js';
import type { MeetingProviderBindingSnapshot } from './PluginMeetingProviderAdapters.js';
import type { MeetingAdapterFabric } from './FabricMeetingProviderAdapters.js';
import {
  CanonicalMeetingBrowserRuntime,
  type CanonicalMeetingRuntimeOptions,
  type MeetingProviderRuntimeConfig,
} from './CanonicalMeetingRuntime.js';
import {
  loadMeetingConfiguration,
  mergeMeetingRuntimeConfigs,
  toMeetingRuntimeConfig,
} from './MeetingConfiguration.js';
import { meetingProviderProfile, type MeetingProviderProfile } from './MeetingProviderCatalog.js';
import type { CanonicalMeetingMode } from './MeetingRuntimeContract.js';

export type MeetingPluginRegistrationContext = Pick<
  ZavorthPluginRegistrationContext,
  'getConfig' | 'getWorkspacePath' | 'registerHook' | 'registerMeetingAdapter'
>;

type SharedRuntimeOptions = Omit<CanonicalMeetingRuntimeOptions, 'workspacePath'>;

const sharedRuntimes = new Map<string, CanonicalMeetingBrowserRuntime>();
let runtimeComposition: {
  readonly bindings?: () => MeetingProviderBindingSnapshot;
  readonly fabric?: MeetingAdapterFabric;
  readonly consultAgent?: MeetingAgentConsult;
} = {};

export function configureMeetingPluginRuntime(composition: {
  readonly bindings?: () => MeetingProviderBindingSnapshot;
  readonly fabric?: MeetingAdapterFabric;
  readonly consultAgent?: MeetingAgentConsult;
}): void {
  runtimeComposition = composition;
}

/** Returns the single canonical browser/session owner for a workspace. */
export function getSharedMeetingRuntime(
  workspacePath: string,
  options?: SharedRuntimeOptions,
): CanonicalMeetingBrowserRuntime {
  const workspace = path.resolve(workspacePath);
  let runtime = sharedRuntimes.get(workspace);
  if (!runtime) {
    const participationFactory = options?.participationFactory || new CanonicalMeetingParticipationFactory({
      bindings: () => runtimeComposition.bindings?.() || {},
      fabric: runtimeComposition.fabric,
      agentAvailable: () => Boolean(runtimeComposition.consultAgent),
      consultAgent: async (request) => {
        const consult = runtimeComposition.consultAgent;
        if (!consult) throw new Error('The canonical Zavorth agent gateway is not available.');
        return await consult(request);
      },
    });
    runtime = new CanonicalMeetingBrowserRuntime({
      ...options,
      browserDriver: options?.browserDriver || new SharedRuntimeMeetingBrowserDriver(),
      participationFactory,
      workspacePath: workspace,
    });
    applyPersistedMeetingConfiguration(runtime, workspace);
    sharedRuntimes.set(workspace, runtime);
  }
  return runtime;
}

/** Registers one provider adapter against the shared workspace-owned Meeting runtime. */
export function registerMeetingPlugin(
  context: MeetingPluginRegistrationContext,
  providerId: MeetingProviderProfile['id'],
): CanonicalMeetingBrowserRuntime {
  const profile = meetingProviderProfile(providerId);
  const workspacePath = context.getWorkspacePath();
  const runtime = getSharedMeetingRuntime(workspacePath);
  const persisted = loadMeetingConfiguration(workspacePath).providers[profile.id];
  const pluginConfig = providerConfig(context.getConfig(), workspacePath);
  runtime.configureProvider(
    profile.id,
    persisted
      ? mergeMeetingRuntimeConfigs(pluginConfig, toMeetingRuntimeConfig(persisted, workspacePath))
      : pluginConfig,
  );
  const capabilityId = meetingCapabilityId(profile.id);

  context.registerMeetingAdapter({
    kind: 'meeting',
    id: profile.id,
    capabilityId,
    label: profile.label,
    metadata: {
      providerId: profile.id,
      hosts: [...profile.hosts],
    },
    handler: async (input) => await invokeMeetingRuntime(
      runtime,
      profile,
      input,
      () => loadMeetingConfiguration(workspacePath).providers[profile.id]?.mode,
    ),
  });
  context.registerHook('shutdown.before', async () => {
    await runtime.close();
  });
  return runtime;
}

export function meetingCapabilityId(providerId: MeetingProviderProfile['id']): string {
  return `meeting.${providerId}.runtime`;
}

async function invokeMeetingRuntime(
  runtime: CanonicalMeetingBrowserRuntime,
  profile: MeetingProviderProfile,
  input: Record<string, unknown>,
  governedMode: () => CanonicalMeetingMode | undefined,
): Promise<unknown> {
  switch (requiredString(input, 'action')) {
    case 'join':
      if (input.transport !== 'chrome') {
        throw new Error('Meeting join requires the chrome transport.');
      }
      return await runtime.join({
        url: requiredString(input, 'url'),
        transport: 'chrome',
        mode: input.mode === undefined ? governedMode() || 'agent' : meetingMode(input.mode),
        agentId: requiredString(input, 'agentId'),
        providerId: profile.id,
      });
    case 'leave':
      return await runtime.leave(requiredString(input, 'sessionId'));
    case 'status':
      return await runtime.status(requiredString(input, 'sessionId'));
    case 'transcript':
      return await runtime.transcript(requiredString(input, 'sessionId'), {
        sinceIndex: optionalIndex(input.sinceIndex),
      });
    case 'setup':
      return await runtime.setupProvider(
        profile.id,
        setupAction(input.setupAction),
        input.mode === undefined ? governedMode() || 'agent' : meetingMode(input.mode),
      );
    default:
      throw new Error(`Unsupported ${profile.label} Meeting action.`);
  }
}

function providerConfig(
  value: Readonly<Record<string, unknown>>,
  workspacePath: string,
): MeetingProviderRuntimeConfig {
  const profileDirectory = optionalString(value.profileDirectory);
  return {
    ...(profileDirectory
      ? { profileDirectory: path.resolve(workspacePath, profileDirectory) }
      : {}),
    ...(optionalString(value.executablePath)
      ? { executablePath: optionalString(value.executablePath) }
      : {}),
    ...(typeof value.headless === 'boolean' ? { headless: value.headless } : {}),
    ...(optionalString(value.guestName) ? { guestName: optionalString(value.guestName) } : {}),
    ...(typeof value.autoJoin === 'boolean' ? { autoJoin: value.autoJoin } : {}),
    ...(optionalTimeout(value.navigationTimeoutMs)
      ? { navigationTimeoutMs: optionalTimeout(value.navigationTimeoutMs) }
      : {}),
    ...(optionalTimeout(value.joinTimeoutMs)
      ? { joinTimeoutMs: optionalTimeout(value.joinTimeoutMs) }
      : {}),
    ...(isRecord(value.realtime) ? { realtime: { ...value.realtime } } : {}),
  };
}

function applyPersistedMeetingConfiguration(
  runtime: CanonicalMeetingBrowserRuntime,
  workspacePath: string,
): void {
  const state = loadMeetingConfiguration(workspacePath);
  for (const config of Object.values(state.providers)) {
    runtime.configureProvider(config.providerId, toMeetingRuntimeConfig(config, workspacePath));
  }
}

function requiredString(input: Readonly<Record<string, unknown>>, key: string): string {
  const value = optionalString(input[key]);
  if (!value) throw new Error(`Meeting ${key} is required.`);
  return value;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function optionalTimeout(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 600_000
    ? value
    : undefined;
}

function optionalIndex(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Meeting sinceIndex must be a non-negative safe integer.');
  }
  return value;
}

function meetingMode(value: unknown): CanonicalMeetingMode {
  if (value === 'agent' || value === 'bidi' || value === 'transcribe') return value;
  throw new Error('Meeting mode must be agent, bidi, or transcribe.');
}

function setupAction(value: unknown): 'status' | 'open-login' | 'test' {
  if (value === undefined) return 'status';
  if (value === 'status' || value === 'open-login' || value === 'test') return value;
  throw new Error('Meeting setupAction must be status, open-login, or test.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
