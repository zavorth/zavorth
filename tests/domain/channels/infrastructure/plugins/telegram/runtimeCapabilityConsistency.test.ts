import {
  BUILTIN_SURFACE_DESCRIPTORS,
  telegramDescriptor,
  instagramDescriptor,
} from '../../../../../../src/domain/channels/infrastructure/gateway/channelDescriptorCatalog.js';
import { listBootableChannelDescriptors } from '../../../../../../src/domain/channels/infrastructure/gateway/channelGatewayBoot.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../../../../../../src/domain/channels/infrastructure/gateway/managedShutdown.js';
import { buildCapabilityManifests } from '../../../../../../src/domain/ecosystem/capability-lifecycle/CapabilityLifecycleManifests.js';
import { ZavorthChannelCapabilityAwarenessService } from '../../../../../../src/domain/channels/application/capabilities/ZavorthChannelCapabilityAwarenessService.js';
import { ServiceTokens } from '../../../../../../src/bootstrap/ServiceTokens.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CapabilityManifest } from '../../../../../../src/domain/ecosystem/application/CapabilityLifecycleService.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];

const NEUTRAL_OPERATOR_SURFACE_SOURCES = [
  'src/bootstrap/operatorSurfaceComposition.ts',
  'src/bootstrap/operatorSurfaceFactories.ts',
  'src/domain/governance/application/services/SurfaceDecisionSpineComposer.ts',
];

const NEUTRAL_TASK_SOURCES = [
  'src/domain/execution/application/TaskSurfaceSecurityService.ts',
  'src/domain/execution/infrastructure/context/TaskWorkflowRouteOutcomeService.ts',
];

const CHANNEL_BOOTSTRAP_SOURCES = [
  'src/domain/channels/infrastructure/plugins/telegram/bot-gateway/BotGatewayOperationsBootstrap.ts',
  'src/domain/channels/infrastructure/plugins/telegram/bot-gateway/BotGatewayFoundationBootstrap.ts',
  'src/domain/channels/infrastructure/plugins/telegram/bot-gateway/BotGatewayTaskRuntimeBootstrap.ts',
  'src/domain/channels/infrastructure/plugins/telegram/bot-gateway/BotGatewayControllerBootstrap.ts',
];

const VENDOR_LITERAL_PATTERN =
  /['"`](telegram|discord|whatsapp|instagram|slack|signal|imessage|teams|email|gemini|openai|anthropic|claude)['"`]/;

function readRepoSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}

function importLines(source: string): string[] {
  return source.split('\n').filter((line) => /^\s*import/.test(line));
}

function channelManifests(manifests: CapabilityManifest[]): CapabilityManifest[] {
  return manifests.filter((manifest) => WIRING_KEYS.includes(manifest.id));
}

describe('runtime capability consistency gate', () => {
  const manifests = buildCapabilityManifests();
  const publicDescriptors = BUILTIN_SURFACE_DESCRIPTORS.filter((descriptor) => descriptor.isPublicSurface);
  const manifestIds = new Set(manifests.map((manifest) => manifest.id));

  it('grants every public channel descriptor a capability manifest (no forgotten channels)', () => {
    for (const descriptor of publicDescriptors) {
      expect(manifestIds.has(descriptor.id)).toBe(true);
    }
  });

  it('includes the previously forgotten telegram and instagram manifests', () => {
    expect(manifestIds.has(telegramDescriptor.id)).toBe(true);
    expect(manifestIds.has(instagramDescriptor.id)).toBe(true);
  });

  it('keeps every channel manifest tied to a real public descriptor (no ghost channels)', () => {
    const publicIds = new Set(publicDescriptors.map((descriptor) => descriptor.id));
    for (const manifest of channelManifests(manifests)) {
      expect(publicIds.has(manifest.id)).toBe(true);
    }
  });

  it('keeps the bootable set inside the bootstrap wiring keys', () => {
    const wiringSet = new Set(WIRING_KEYS);
    for (const descriptor of listBootableChannelDescriptors()) {
      expect(wiringSet.has(descriptor.id)).toBe(true);
    }
  });

  it('derives external management from descriptors only (single source)', () => {
    const declared = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.boot?.externallyManaged)
      .map((descriptor) => descriptor.id)
      .sort();
    expect(Array.from(EXTERNALLY_MANAGED_CHANNEL_KEYS).sort()).toEqual(declared);
  });

  it('declares non-empty sensory modalities on every builtin channel descriptor (open mesh data)', () => {
    for (const descriptor of BUILTIN_SURFACE_DESCRIPTORS) {
      expect(descriptor.sensory.modalities.length).toBeGreaterThan(0);
      expect(descriptor.sensory.modalities).toContain('streaming_text');
    }
  });

  it('keeps capability profiles in sync with descriptor sensory declarations (mesh derives from descriptors)', () => {
    const snapshot = new ZavorthChannelCapabilityAwarenessService().buildSnapshot();
    const descriptorById = new Map(BUILTIN_SURFACE_DESCRIPTORS.map((descriptor) => [descriptor.id, descriptor]));
    expect(snapshot.profiles.length).toBe(BUILTIN_SURFACE_DESCRIPTORS.length);
    for (const profile of snapshot.profiles) {
      const descriptor = descriptorById.get(profile.channel);
      expect(descriptor).toBeDefined();
      expect(profile.sensoryMesh.supportedModalities).toEqual(descriptor?.sensory.modalities);
      expect(profile.sensoryMesh.streamingEnabled).toBe(true);
    }
  });

  it('keeps externally managed channels out of the loop-bootable set but inside the wiring', () => {
    const bootableIds = new Set(listBootableChannelDescriptors().map((descriptor) => descriptor.id));
    const wiringSet = new Set(WIRING_KEYS);
    for (const key of EXTERNALLY_MANAGED_CHANNEL_KEYS) {
      expect(bootableIds.has(key)).toBe(false);
      expect(wiringSet.has(key)).toBe(true);
      expect(manifestIds.has(key)).toBe(true);
    }
  });

  it('treats every builtin channel as loop-bootable: no channel owns a private boot path', () => {
    expect(Array.from(EXTERNALLY_MANAGED_CHANNEL_KEYS)).toEqual([]);
    expect(listBootableChannelDescriptors().map((descriptor) => descriptor.id).sort()).toEqual([...WIRING_KEYS].sort());
  });

  it('boots the telegram control surface on every runtime profile', () => {
    const telegramManifest = manifests.find((manifest) => manifest.id === telegramDescriptor.id);
    expect(telegramManifest?.enabledByDefaultProfiles).toEqual(['core', 'ops', 'full']);
  });

  it('declares channel feature flags on descriptors instead of parallel service tables', () => {
    const editingCapable = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.supportsMessageEditing === true)
      .map((descriptor) => descriptor.id)
      .sort();
    const draftCapable = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.supportsDrafts === true)
      .map((descriptor) => descriptor.id)
      .sort();
    expect(editingCapable).toEqual(['discord', 'slack', 'teams', 'telegram'].sort());
    expect(draftCapable).toEqual(['discord', 'slack', 'telegram'].sort());
  });

  it('keeps the operator surface sources free of channel and platform imports', () => {
    for (const relativePath of NEUTRAL_OPERATOR_SURFACE_SOURCES) {
      const offending = importLines(readRepoSource(relativePath))
        .filter((line) => /gateways\/channels|grammy/.test(line));
      expect({ file: relativePath, offending }).toEqual({ file: relativePath, offending: [] });
    }
  });

  it('keeps vendor literals out of neutral surface and task sources', () => {
    for (const relativePath of [...NEUTRAL_OPERATOR_SURFACE_SOURCES, ...NEUTRAL_TASK_SOURCES]) {
      const offenders = readRepoSource(relativePath).match(VENDOR_LITERAL_PATTERN) || [];
      expect({ file: relativePath, offenders }).toEqual({ file: relativePath, offenders: [] });
    }
  });

  it('keeps neutral task services outside the channel directories', () => {
    expect(existsSync(join(process.cwd(), 'src/domain/execution/application/TaskSurfaceSecurityService.ts'))).toBe(true);
    expect(existsSync(join(process.cwd(), 'src/domain/execution/infrastructure/context/TaskWorkflowRouteOutcomeService.ts'))).toBe(true);
    expect(existsSync(join(process.cwd(), 'src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramTaskSurfaceSecurityService.ts'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramTaskWorkflowRouteOutcomeService.ts'))).toBe(false);
  });

  it('declares the full operator surface token set in the container', () => {
    const operatorSurfaceTokens = [
      ServiceTokens.OperatorSurfacePermissionService,
      ServiceTokens.OperatorSurfaceModeService,
      ServiceTokens.OperatorSurfaceHostIdentityService,
      ServiceTokens.OperatorSurfaceOutputStageService,
      ServiceTokens.OperatorWebControlService,
      ServiceTokens.OperatorChannelActionService,
      ServiceTokens.OperatorOperationsReportService,
      ServiceTokens.OperatorWorkflowRunService,
      ServiceTokens.OperatorProductObservabilityService,
      ServiceTokens.OperatorSurfaceDecisionSpine,
      ServiceTokens.OperatorSurfaceTaskDispatchService,
      ServiceTokens.OperatorAuditLogger,
      ServiceTokens.OperatorSecurityLockService,
      ServiceTokens.OperatorWslControlService,
    ];
    for (const token of operatorSurfaceTokens) {
      expect(token.description).toBeTruthy();
    }
  });

  it('declares the bootstrap foundation token set in the container', () => {
    const foundationTokens = [
      ServiceTokens.FoundationBootstrap,
      ServiceTokens.FoundationLogRepository,
      ServiceTokens.FoundationTaskManager,
      ServiceTokens.FoundationMcpRuntimeService,
      ServiceTokens.FoundationMcpCapabilityControlPlaneService,
      ServiceTokens.FoundationLegacyUnifiedGateway,
      ServiceTokens.FoundationAgentGateway,
    ];
    for (const token of foundationTokens) {
      expect(token.description).toBeTruthy();
    }
  });

  it('keeps channel bootstraps consuming shared services through the container', () => {
    for (const relativePath of CHANNEL_BOOTSTRAP_SOURCES) {
      const usesResolveOrFallback = readRepoSource(relativePath).includes('ServiceRegistry.has(');
      expect({ file: relativePath, usesResolveOrFallback }).toEqual({ file: relativePath, usesResolveOrFallback: true });
    }
  });

  it('ships the channel recipe guardrail at the repository root', () => {
    const guidePath = join(process.cwd(), 'ADDING_A_CHANNEL.md');
    expect(existsSync(guidePath)).toBe(true);
    const guide = readFileSync(guidePath, 'utf8');
    for (const anchor of [
      'registerBuiltinChannels',
      'composeChannelBootWiring',
      'composeSurfaceDecisionSpine',
      'ServiceTokens',
      'agnostic-ratchet',
    ]) {
      expect(guide).toContain(anchor);
    }
  });
});
