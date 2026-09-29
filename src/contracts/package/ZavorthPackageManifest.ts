/**
 * Zavorth Package Manifest (UPC) — the single spine contract (Fase 27, U0.1).
 *
 * One manifest for everything that enters Zavorth: skills (declarative),
 * capabilities (executable), providers, and channels. This contract is the
 * superset of the four legacy dialects (plugin-sdk PluginManifest,
 * ZavorthPluginManifest, ProviderPluginManifest, ChannelPluginManifest) and
 * extends the F26.0 Capability Package lineage: governance, activation, and
 * requirements come directly from the capability import contract.
 *
 * Self-contained by design: it must not import the legacy dialect types that
 * die in the final sweep — adapters in PackageManifestAdapterService own the
 * translation. Vendor `x-*` fields are preserved verbatim with warnings.
 */

import type {
  CapabilityImportManifestGovernance,
  CapabilityImportManifestActivation,
  CapabilityImportManifestItem,
  CapabilityImportManifestRequirement,
} from '../capability/CapabilityImportContract.js';

export const ZAVORTH_PACKAGE_CONTRACT_VERSION = 'zavorth.package/v1';

export const ZAVORTH_PACKAGE_KINDS = [
  'skill',
  'capability',
  'provider',
  'channel',
] as const;

export type ZavorthPackageKind = (typeof ZAVORTH_PACKAGE_KINDS)[number];

export const ZAVORTH_PACKAGE_PERMISSION_KINDS = [
  'filesystem.read',
  'filesystem.write',
  'network.http',
  'network.websocket',
  'network.external',
  'network.local',
  'shell.exec',
  'process.spawn',
  'audio.capture',
  'audio.playback',
  'screen.capture',
  'memory.read',
  'memory.write',
  'session.read',
  'secret.read',
  'artifact.read',
  'artifact.write',
  'channel.send',
  'provider.call',
  'node.invoke',
] as const;

export type ZavorthPackagePermissionKind = (typeof ZAVORTH_PACKAGE_PERMISSION_KINDS)[number];

export const ZAVORTH_PACKAGE_PERMISSION_SCOPES = [
  'none',
  'local',
  'workspace',
  'external',
  'system',
] as const;

export type ZavorthPackagePermissionScope = (typeof ZAVORTH_PACKAGE_PERMISSION_SCOPES)[number];

export const ZAVORTH_PACKAGE_AUTH_TYPES = [
  'api_key',
  'oauth',
  'aws_credentials',
  'none',
] as const;

export type ZavorthPackageAuthType = (typeof ZAVORTH_PACKAGE_AUTH_TYPES)[number];

export const ZAVORTH_PACKAGE_TRUST_LEVELS = ['review', 'trusted', 'blocked'] as const;

export type ZavorthPackageTrustLevel = (typeof ZAVORTH_PACKAGE_TRUST_LEVELS)[number];

export const ZAVORTH_PACKAGE_SANDBOX_PROFILES = [
  'metadata-only',
  'restricted',
  'networked',
  'local-exec',
] as const;

export type ZavorthPackageSandboxProfile = (typeof ZAVORTH_PACKAGE_SANDBOX_PROFILES)[number];

export const ZAVORTH_PACKAGE_SOURCE_KINDS = [
  'registry',
  'local',
  'workspace',
  'vendor',
  'generated',
] as const;

export type ZavorthPackageSourceKind = (typeof ZAVORTH_PACKAGE_SOURCE_KINDS)[number];

export type ZavorthPackageSourceDescriptor = {
  kind: ZavorthPackageSourceKind;
  locator: string;
  digest: string | null;
  trusted: boolean;
};

export type ZavorthPackageCompatibility = {
  zavorthVersion: string;
  minimumNodeVersion: string | null;
};

export type ZavorthPackageCapabilityBinding = {
  id: string;
  intent: string;
  label: string;
  summary: string;
  artifactKinds: string[];
  command: {
    name: string;
    aliases: string[];
    usage: string | null;
  } | null;
};

export type ZavorthPackagePermission = {
  kind: ZavorthPackagePermissionKind;
  scope: ZavorthPackagePermissionScope;
  reason: string;
  required: boolean;
};

export type ZavorthPackageEntrypoint = {
  module: string;
  exportName: string;
  runtime: 'node' | 'browser' | 'remote' | 'none';
};

export type ZavorthPackageLifecycleAction =
  | 'install'
  | 'enable'
  | 'disable'
  | 'uninstall'
  | 'invoke'
  | 'doctor'
  | 'upgrade';

export type ZavorthPackageLifecycle = {
  actions: ZavorthPackageLifecycleAction[];
  defaultAction: ZavorthPackageLifecycleAction;
};

export type ZavorthPackagePolicy = {
  defaultTrust: ZavorthPackageTrustLevel;
  requiresApproval: boolean;
  allowNetworkByDefault: boolean;
  allowFilesystemWriteByDefault: boolean;
  allowProcessSpawnByDefault: boolean;
  sandboxProfile: ZavorthPackageSandboxProfile;
};

export type ZavorthPackageSettingField = {
  type: 'string' | 'number' | 'boolean' | 'select' | 'secret';
  label: string;
  description: string | null;
  defaultValue: string | number | boolean | null;
  options: Array<{ label: string; value: string }>;
  required: boolean;
};

export type ZavorthPackageSettingsSchema = {
  /** JSON Schema (draft-07 style object) rendered by CLI, agent, and Desktop. */
  jsonSchema: Record<string, unknown>;
  /** Ergonomic field descriptors derived from the same schema. */
  fields: Record<string, ZavorthPackageSettingField>;
};

export type ZavorthPackageProviderSection = {
  aliases: string[];
  envVars: string[];
  baseUrl: string | null;
  authType: ZavorthPackageAuthType;
  defaultModel: string | null;
};

export type ZavorthPackageChannelSection = {
  maxMessageLength: number | null;
  supportsMedia: boolean;
  supportsInteractiveApprovals: boolean;
  isPublicSurface: boolean;
};

export type ZavorthPackageSkillSection = {
  /** Declarative entry document (a skill is a document that enters context). */
  document: string;
};

export type ZavorthPackageCapabilitySection = {
  /** Items in the F26.0 Capability Package lineage. */
  items: CapabilityImportManifestItem[];
};

export type ZavorthPackageManifest = {
  schemaVersion: typeof ZAVORTH_PACKAGE_CONTRACT_VERSION;
  id: string;
  version: string;
  label: string;
  summary: string;
  description: string;
  /** Primary kind. */
  kind: ZavorthPackageKind;
  /** All kinds this package carries — mixed kinds are valid. */
  kinds: ZavorthPackageKind[];
  tags: string[];
  author: string | null;
  license: string | null;
  homepage: string | null;
  source: ZavorthPackageSourceDescriptor;
  compatibility: ZavorthPackageCompatibility | null;
  capabilities: ZavorthPackageCapabilityBinding[];
  permissions: ZavorthPackagePermission[];
  entrypoint: ZavorthPackageEntrypoint | null;
  lifecycle: ZavorthPackageLifecycle | null;
  policy: ZavorthPackagePolicy | null;
  settingsSchema: ZavorthPackageSettingsSchema | null;
  governance: CapabilityImportManifestGovernance | null;
  activation: CapabilityImportManifestActivation | null;
  requirements: CapabilityImportManifestRequirement | null;
  provider: ZavorthPackageProviderSection | null;
  channel: ZavorthPackageChannelSection | null;
  skill: ZavorthPackageSkillSection | null;
  capability: ZavorthPackageCapabilitySection | null;
  /** Vendor extensions (`x-*` fields), preserved verbatim. */
  extensions: Record<string, unknown>;
};
