import type { ZavorthConfig } from "../config/types.zavorth.js";
import type { ZavorthHubTrustErrorCode } from "../infra/zavorthhub-install-trust.js";
import { isPackageVersionDowngrade } from "../infra/package-update-utils.js";
import type { UpdateChannel } from "../infra/update-channels.js";
import { ZAVORTHHUB_INSTALL_ERROR_CODE, isUnavailableZavorthHubTarget } from "./zavorthhub-error-codes.js";
import { installPluginFromZavorthHub } from "./zavorthhub.js";
import { installPluginFromGitSpec } from "./git-install.js";
import { installWithChannelFallback, installWithSourceFallback } from "./install-channel-specs.js";
import type { InstallSafetyOverrides } from "./install-security-scan.types.js";
import { copyPluginInstallTransactionRequest } from "./install-transaction.js";
import {
  PLUGIN_INSTALL_ERROR_CODE,
  type PluginInstallArtifactConsentHandler,
} from "./install-types.js";
import { installPluginFromNpmSpec } from "./install.js";
import { installPluginFromMarketplace } from "./marketplace.js";
import {
  formatBetaChannelFallbackOutcomeSuffix,
  resolveExactNpmSpecVersion,
  resolveNewerExactPinnedZavorthHubDefaultLine,
  resolveNewerExactPinnedNpmDefaultLine,
  type PluginUpdateIntegrityDriftParams,
  type PluginUpdateLogger,
  type PluginUpdateOutcome,
  type UpdatablePluginInstallRecord,
} from "./update-source.js";

export function formatNewerExactPinnedNpmDefaultLineMessage(params: {
  pluginId: string;
  recordedSpec: string;
  currentVersion: string;
  newer: { packageName: string; registryLine: "beta" | "latest"; version: string };
}): string {
  return (
    `${params.pluginId} is pinned to ${params.recordedSpec} (installed ${params.currentVersion}); ` +
    `registry ${params.newer.registryLine} resolves to ${params.newer.version}. ` +
    `Pass \`zavorth plugins update ${params.newer.packageName}@${params.newer.registryLine}\` to replace this version pin.`
  );
}

function formatNewerExactPinnedZavorthHubDefaultLineMessage(params: {
  pluginId: string;
  recordedSpec: string;
  currentVersion: string;
  newer: { packageName: string; registryLine: "beta" | "latest"; version: string };
}): string {
  const selector = params.newer.registryLine === "beta" ? "@beta" : "";
  return (
    `${params.pluginId} is pinned to ${params.recordedSpec} (installed ${params.currentVersion}); ` +
    `ZavorthHub ${params.newer.registryLine} resolves to ${params.newer.version}. ` +
    `Pass \`zavorth plugins install zavorthhub:${params.newer.packageName}${selector} --force\` to replace this version pin.`
  );
}

export function formatNpmInstallFailure(params: {
  pluginId: string;
  spec: string;
  phase: "check" | "update";
  result: { error: string; code?: string };
}): string {
  if (params.result.code === PLUGIN_INSTALL_ERROR_CODE.NPM_PACKAGE_NOT_FOUND) {
    return `Failed to ${params.phase} ${params.pluginId}: npm package not found for ${params.spec}.`;
  }
  return `Failed to ${params.phase} ${params.pluginId}: ${params.result.error}`;
}

export function formatZavorthHubInstallFailure(params: {
  pluginId: string;
  spec: string;
  phase: "check" | "update";
  error: string;
}): string {
  return `Failed to ${params.phase} ${params.pluginId}: ${params.error} (ZavorthHub ${params.spec}).`;
}

export function resolveZavorthHubTrustSkipCode(params: {
  result: { ok: false; code?: string; version?: string };
  currentVersion: string | undefined;
}): ZavorthHubTrustErrorCode | undefined {
  const { result, currentVersion } = params;
  if (!currentVersion) {
    return undefined;
  }
  if (
    result.code === ZAVORTHHUB_INSTALL_ERROR_CODE.ZAVORTHHUB_SECURITY_UNAVAILABLE ||
    (result.code === ZAVORTHHUB_INSTALL_ERROR_CODE.ZAVORTHHUB_DOWNLOAD_BLOCKED &&
      result.version &&
      result.version !== currentVersion)
  ) {
    return result.code;
  }
  return undefined;
}

export function buildZavorthHubTrustSkippedOutcome(params: {
  pluginId: string;
  phase: "check" | "update";
  error: string;
  code: ZavorthHubTrustErrorCode;
  warning?: string;
  currentVersion?: string;
}): PluginUpdateOutcome {
  return {
    pluginId: params.pluginId,
    status: "skipped",
    code: params.code,
    ...(params.currentVersion ? { currentVersion: params.currentVersion } : {}),
    ...(params.warning ? { warning: params.warning } : {}),
    message: `Skipped ${params.pluginId} ZavorthHub ${params.phase}: ${params.error} Existing installed plugin left unchanged.`,
  };
}

export function isZavorthHubTrustSkippedOutcome(outcome: { status: string; code?: string }): boolean {
  return (
    outcome.status === "skipped" &&
    (outcome.code === ZAVORTHHUB_INSTALL_ERROR_CODE.ZAVORTHHUB_DOWNLOAD_BLOCKED ||
      outcome.code === ZAVORTHHUB_INSTALL_ERROR_CODE.ZAVORTHHUB_SECURITY_UNAVAILABLE)
  );
}

type PluginUpdateSpecPlan = {
  installSpec?: string;
  recordSpec?: string;
  fallbackSpec?: string;
  fallbackLabel?: string;
};

type PluginUpdateInstallResult =
  | Awaited<ReturnType<typeof installPluginFromNpmSpec>>
  | Awaited<ReturnType<typeof installPluginFromZavorthHub>>
  | Awaited<ReturnType<typeof installPluginFromGitSpec>>
  | Awaited<ReturnType<typeof installPluginFromMarketplace>>;

export type NpmPluginUpdateSuccess = Extract<
  Awaited<ReturnType<typeof installPluginFromNpmSpec>>,
  { ok: true }
>;
export type ZavorthHubPluginUpdateSuccess = Extract<
  Awaited<ReturnType<typeof installPluginFromZavorthHub>>,
  { ok: true }
>;
export type GitPluginUpdateSuccess = Extract<
  Awaited<ReturnType<typeof installPluginFromGitSpec>>,
  { ok: true }
>;
export type MarketplacePluginUpdateSuccess = Extract<
  Awaited<ReturnType<typeof installPluginFromMarketplace>>,
  { ok: true }
>;
type PluginUpdateSuccess = Extract<PluginUpdateInstallResult, { ok: true }>;

type PluginUpdateAttemptState = {
  activeZavorthHubInstallSpec?: string;
  npmFallbackSpec?: string;
  channelFallbackSuffix: string;
};

type PluginUpdateAttemptResult = {
  kind: "result";
  result: PluginUpdateInstallResult;
} & PluginUpdateAttemptState;

type PluginUpdateVersionOutcomeParams = {
  pluginId: string;
  record: UpdatablePluginInstallRecord;
  result: PluginUpdateSuccess;
  currentVersion?: string;
  nextVersion?: string;
  channelFallbackSuffix: string;
  checkNewerExactPinnedZavorthHubDefaultLine?: boolean;
  updateChannel?: UpdateChannel;
  timeoutMs?: number;
};

export async function buildDryRunPluginUpdateOutcome(
  params: Omit<PluginUpdateVersionOutcomeParams, "nextVersion"> & {
    effectiveSpec?: string;
    hasSpecOverride: boolean;
  },
): Promise<PluginUpdateOutcome> {
  const npmProbeVersion =
    params.record.source === "npm" ? params.result.npmResolution?.version : undefined;
  const resolvedProbeVersion =
    params.result.version ??
    npmProbeVersion ??
    (params.record.source === "npm" ? resolveExactNpmSpecVersion(params.effectiveSpec) : undefined);
  return await buildPluginUpdateVersionOutcome(
    { ...params, nextVersion: resolvedProbeVersion },
    "check",
    npmProbeVersion,
  );
}

export async function buildPluginUpdateVersionOutcome(
  params: PluginUpdateVersionOutcomeParams & { hasSpecOverride?: boolean },
  phase: "check" | "update" = "update",
  npmProbeVersion?: string,
): Promise<PluginUpdateOutcome> {
  const currentLabel = params.currentVersion ?? "unknown";
  const { record, result, currentVersion, nextVersion } = params;
  const nextCommit = record.source === "git" && "git" in result ? result.git.commit : undefined;
  const unchanged =
    record.gitCommit && nextCommit
      ? record.gitCommit === nextCommit
      : Boolean(currentVersion && nextVersion && currentVersion === nextVersion);
  const newerExactPinnedDefaultLine =
    phase === "check" && unchanged && params.record.source === "npm" && !params.hasSpecOverride
      ? await resolveNewerExactPinnedNpmDefaultLine({
          currentVersion: params.currentVersion,
          recordedSpec: params.record.spec,
          probeNpmVersion: npmProbeVersion,
          updateChannel: params.updateChannel,
          timeoutMs: params.timeoutMs,
        })
      : undefined;
  const newerExactPinnedZavorthHubDefaultLine =
    unchanged &&
    params.record.source === "zavorthhub" &&
    params.checkNewerExactPinnedZavorthHubDefaultLine
      ? await resolveNewerExactPinnedZavorthHubDefaultLine({
          currentVersion: params.currentVersion,
          recordedSpec: params.record.spec,
          probeZavorthHubVersion: params.nextVersion,
          baseUrl: params.record.zavorthhubUrl,
          updateChannel: params.updateChannel,
          timeoutMs: params.timeoutMs,
        })
      : undefined;

  const newer = newerExactPinnedDefaultLine ?? newerExactPinnedZavorthHubDefaultLine;
  let message: string;
  if (!unchanged) {
    const downgrade = isPackageVersionDowngrade(params.currentVersion, params.nextVersion);
    const verb =
      phase === "check"
        ? `Would ${downgrade ? "downgrade" : "update"}`
        : downgrade
          ? "Downgraded"
          : "Updated";
    message = `${verb} ${params.pluginId}: ${currentLabel} -> ${params.nextVersion ?? "unknown"}.`;
  } else if (newer && params.record.spec) {
    const formatPinned = newerExactPinnedDefaultLine
      ? formatNewerExactPinnedNpmDefaultLineMessage
      : formatNewerExactPinnedZavorthHubDefaultLineMessage;
    message = formatPinned({
      pluginId: params.pluginId,
      recordedSpec: params.record.spec,
      currentVersion: currentLabel,
      newer,
    });
  } else {
    message =
      phase === "check"
        ? `${params.pluginId} is up to date (${currentLabel}).`
        : `${params.pluginId} already at ${currentLabel}.`;
  }
  return {
    pluginId: params.pluginId,
    status: unchanged ? "unchanged" : "updated",
    currentVersion: params.currentVersion,
    nextVersion: newer?.version ?? params.nextVersion,
    message: message + params.channelFallbackSuffix,
  };
}

export async function runPluginUpdateAttempt(params: {
  pluginId: string;
  record: UpdatablePluginInstallRecord;
  config: ZavorthConfig;
  dryRun: boolean;
  effectiveSpec?: string;
  npmMetadata?: Parameters<typeof installPluginFromNpmSpec>[0]["npmMetadata"];
  extensionsDir?: string;
  timeoutMs?: number;
  workTimeoutMs?: number | null;
  onInstallPolicyWarning?: InstallSafetyOverrides["onInstallPolicyWarning"];
  onBeforePluginArtifactCommit?: PluginInstallArtifactConsentHandler;
  expectedIntegrity?: string;
  zavorthhubSpecs?: PluginUpdateSpecPlan;
  officialNpmFallback?: { installSpec: string; recordSpec: string; expectedIntegrity?: string };
  trustedSourceLinkedOfficialInstall: boolean;
  expectedReplacementPluginId?: string;
  onNpmInstall: () => void;
  logger: PluginUpdateLogger;
  onIntegrityDrift?: (params: PluginUpdateIntegrityDriftParams) => boolean | Promise<boolean>;
}): Promise<PluginUpdateAttemptResult> {
  const dryRunOption = params.dryRun ? { dryRun: true } : {};
  const commonInstallOptions = copyPluginInstallTransactionRequest(params, {
    config: params.config,
    mode: "update" as const,
    extensionsDir: params.extensionsDir,
    timeoutMs: params.timeoutMs,
    workTimeoutMs: params.workTimeoutMs,
    ...dryRunOption,
    onInstallPolicyWarning: params.onInstallPolicyWarning,
    onBeforePluginArtifactCommit: params.onBeforePluginArtifactCommit,
    expectedPluginId: params.pluginId,
    logger: params.logger,
  });
  if (params.record.source === "npm" && !params.dryRun) {
    params.onNpmInstall();
  }
  const zavorthhubFallbackSpec = params.zavorthhubSpecs?.fallbackSpec;
  let activeZavorthHubInstallSpec = params.effectiveSpec;
  let channelFallbackSuffix = "";
  const result: PluginUpdateInstallResult =
    params.record.source === "npm"
      ? await installPluginFromNpmSpec({
          spec: params.effectiveSpec!,
          npmMetadata: params.npmMetadata,
          ...commonInstallOptions,
          trustedSourceLinkedOfficialInstall: params.trustedSourceLinkedOfficialInstall,
          expectedReplacementPluginId: params.expectedReplacementPluginId,
          expectedIntegrity: params.expectedIntegrity,
          onIntegrityDrift: async (drift) => {
            const payload: PluginUpdateIntegrityDriftParams = {
              pluginId: params.pluginId,
              spec: drift.spec,
              expectedIntegrity: drift.expectedIntegrity,
              actualIntegrity: drift.actualIntegrity,
              resolvedSpec: drift.resolution.resolvedSpec,
              resolvedVersion: drift.resolution.version,
              dryRun: params.dryRun,
            };
            if (params.onIntegrityDrift) {
              return await params.onIntegrityDrift(payload);
            }
            params.logger.warn?.(
              `Integrity drift for "${params.pluginId}" (${payload.resolvedSpec ?? payload.spec}): expected ${payload.expectedIntegrity}, got ${payload.actualIntegrity}`,
            );
            return false;
          },
        })
      : params.record.source === "zavorthhub"
        ? await installWithChannelFallback({
            installSpec: params.effectiveSpec ?? `zavorthhub:${params.record.zavorthhubPackage!}`,
            fallbackSpec: zavorthhubFallbackSpec,
            install: (spec) =>
              installPluginFromZavorthHub({
                spec,
                baseUrl: params.record.zavorthhubUrl,
                ...commonInstallOptions,
              }),
            isRetryable: (attempt) => !attempt.ok && isUnavailableZavorthHubTarget(attempt),
            onFallback: () => {
              channelFallbackSuffix = formatBetaChannelFallbackOutcomeSuffix({
                fallbackLabel: params.zavorthhubSpecs?.fallbackLabel ?? params.effectiveSpec,
                fallbackSpec: zavorthhubFallbackSpec,
                verb: params.dryRun ? "would use" : "used",
              });
              params.logger.info?.(
                `Plugin "${params.pluginId}" has no beta ZavorthHub release for ${params.zavorthhubSpecs?.fallbackLabel ?? params.effectiveSpec}; using ${zavorthhubFallbackSpec} instead. Core update can still complete.`,
              );
              activeZavorthHubInstallSpec = zavorthhubFallbackSpec;
            },
          })
        : params.record.source === "git"
          ? await installPluginFromGitSpec({
              spec: params.effectiveSpec!,
              ...commonInstallOptions,
            })
          : await installPluginFromMarketplace({
              marketplace: params.record.marketplaceSource!,
              plugin: params.record.marketplacePlugin!,
              ...commonInstallOptions,
            });

  const attempt: PluginUpdateAttemptResult = {
    kind: "result",
    result,
    activeZavorthHubInstallSpec,
    channelFallbackSuffix,
  };
  const fallback = params.officialNpmFallback;
  if (params.record.source !== "zavorthhub" || !fallback || !activeZavorthHubInstallSpec) {
    return attempt;
  }
  const selected = await installWithSourceFallback<PluginUpdateAttemptResult>({
    sources: [
      { source: "zavorthhub", spec: activeZavorthHubInstallSpec },
      { source: "npm", spec: fallback.installSpec },
    ],
    install: async (source) => {
      if (source.source === "zavorthhub") {
        return attempt;
      }
      const npmAttempt = await runPluginUpdateAttempt(
        copyPluginInstallTransactionRequest(params, {
          ...params,
          record: { source: "npm", spec: fallback.recordSpec },
          effectiveSpec: fallback.installSpec,
          npmMetadata: undefined,
          expectedIntegrity: fallback.expectedIntegrity,
          trustedSourceLinkedOfficialInstall: true,
          officialNpmFallback: undefined,
        }),
      );
      return { ...npmAttempt, npmFallbackSpec: fallback.recordSpec, channelFallbackSuffix };
    },
    result: (entry) => entry.result,
    onFallback: (message) => {
      channelFallbackSuffix += ` ${message}`;
      params.logger.warn?.(message);
    },
  });
  return selected.attempt;
}
