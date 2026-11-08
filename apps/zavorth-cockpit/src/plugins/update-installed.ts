import { PLUGIN_CAPABILITY_CONSENT_REQUIRED } from "../../packages/gateway-protocol/src/capability-consent-error-details.js";
import { formatCliCommand } from "../cli/command-format.js";
import type { PluginInstallRecord } from "../config/types.plugins.js";
import { resolveNpmSpecMetadata } from "../infra/install-source-utils.js";
import { parseRegistryNpmSpec } from "../infra/npm-registry-spec.js";
import {
  comparePackageUpdateVersions,
  readInstalledPackageManifest,
  readInstalledPackageVersion,
} from "../infra/package-update-utils.js";
import { resolveUserPath } from "../utils.js";
import {
  resolveBundledPluginSources,
  resolveSourceCheckoutBundledPluginIds,
} from "./bundled-sources.js";
import { capturePluginCapabilityConsentHandlerErrors } from "./capability-consent.js";
import { buildZavorthHubPluginInstallRecordFields } from "./zavorthhub-install-records.js";
import { normalizePluginsConfig, resolveEffectiveEnableState } from "./config-state.js";
import { formatSourceBundledPluginNotice } from "./dev-source-root.js";
import {
  isUnavailablePluginSource,
  NpmChannelResolutionError,
  resolveNpmInstallSpecsForUpdateChannel,
} from "./install-channel-specs.js";
import { resolveDefaultPluginExtensionsDir } from "./install-paths.js";
import {
  copyPluginInstallTransactionRequest,
  retainPluginInstallTransaction,
  withPluginInstallTransactions,
} from "./install-transaction.js";
import {
  installPluginFromNpmSpec,
  PLUGIN_INSTALL_ERROR_CODE,
  resolvePluginInstallDir,
} from "./install.js";
import { buildNpmResolutionInstallFields, recordPluginInstall } from "./installs.js";
import { ManagedPluginLifecycleError } from "./management-lifecycle-error.js";
import type { PackageManifest } from "./manifest.js";
import {
  resolveTrustedSourceLinkedOfficialZavorthHubInstall as resolveOfficialZavorthHubInstall,
  resolveTrustedSourceLinkedOfficialNpmInstall as resolveOfficialNpmInstall,
} from "./official-external-install-records.js";
import { withPluginLifecycleLeaseAsync } from "./plugin-lifecycle-lease.js";
import {
  auditDeclaredZavorthHostDependency,
  repairInstalledZavorthHostLinks,
} from "./plugin-peer-link.js";
import {
  buildZavorthHubTrustSkippedOutcome,
  buildDryRunPluginUpdateOutcome,
  buildPluginUpdateVersionOutcome,
  formatZavorthHubInstallFailure,
  formatNpmInstallFailure,
  resolveZavorthHubTrustSkipCode,
  runPluginUpdateAttempt,
  type ZavorthHubPluginUpdateSuccess,
  type GitPluginUpdateSuccess,
  type MarketplacePluginUpdateSuccess,
  type NpmPluginUpdateSuccess,
} from "./update-attempt.js";
import { preparePluginUpdateCapabilityConsent } from "./update-capability-consent.js";
import {
  hasRunnableInstalledNpmPayload,
  migratePluginConfigId,
  resolveRecordedExtensionsDir,
} from "./update-config.js";
import {
  reconcileDuplicateNpmPluginAliases,
  stageDuplicateNpmPluginAlias,
} from "./update-duplicate-aliases.js";
import { prepareNpmPluginUpdateMetadata } from "./update-npm-metadata.js";
import {
  expectedIntegrityForNpmUpdate,
  isNpmMetadataCompatibleWithCurrentHost,
  isPluginInstallRecordUpdateSource,
  resolveZavorthHubNpmUpdateFallback,
  resolveZavorthHubUpdateSpecs,
  resolveNpmUpdateTarget,
  shouldSkipUnchangedNpmInstall,
  type PluginUpdateOutcome,
  type PluginUpdateSummary,
  type UpdateInstalledPluginsParams,
} from "./update-source.js";
import { finalizePluginUpdateSummary } from "./update-summary.js";
import {
  resolveRecordedZavorthHubPackage,
  runPluginUpdateWithZavorthHubLease,
} from "./update-template-lifecycle.js";
import { reconcileUnchangedUpdate } from "./update-unchanged.js";

export async function updateNpmInstalledPlugins(
  params: UpdateInstalledPluginsParams,
): Promise<PluginUpdateSummary> {
  if (params.dryRun) {
    return await runInstalledPluginUpdate(params);
  }
  return await withPluginLifecycleLeaseAsync({}, (lease) =>
    withPluginInstallTransactions(params, lease, runInstalledPluginUpdate),
  );
}

async function runInstalledPluginUpdate(
  params: UpdateInstalledPluginsParams,
  assertCurrent?: () => void,
): Promise<PluginUpdateSummary> {
  const logger = params.logger ?? {};
  const retainOnUnavailable = params.retainOnUnavailable === true;
  const consentCallbacks = capturePluginCapabilityConsentHandlerErrors(params.onCapabilityConsent);
  const installs = params.config.plugins?.installs ?? {};
  const targets = new Set(params.pluginIds?.length ? params.pluginIds : Object.keys(installs));
  const normalizedPluginConfig = params.skipDisabledPlugins
    ? normalizePluginsConfig(params.config.plugins)
    : undefined;
  const bundled = resolveBundledPluginSources({});
  const sourceBundledIds = resolveSourceCheckoutBundledPluginIds({
    config: params.config,
    installRecords: installs,
    bundledSources: bundled,
  });
  const outcomes: PluginUpdateOutcome[] = [];
  const installOwnerMigrations: Record<string, string> = {};
  let next = params.config;
  let changed = false;
  let ranNpmInstaller = false;
  const recordSkippedOutcome = (pluginId: string, message: string) => {
    outcomes.push({ pluginId, status: "skipped", message });
  };

  const recordFailure = (pluginId: string, message: string, code?: string) => {
    outcomes.push({
      pluginId,
      status: "error",
      code,
      message,
    });
  };

  const duplicateAliases = new Map<string, string>();
  const completedCanonicalUpdates = new Set<string>();

  for (const pluginId of targets) {
    if (params.skipIds?.has(pluginId)) {
      recordSkippedOutcome(pluginId, `Skipping "${pluginId}" (already updated).`);
      continue;
    }

    const record = Object.hasOwn(installs, pluginId) ? installs[pluginId] : undefined;
    if (!record) {
      recordSkippedOutcome(pluginId, `No install record for "${pluginId}".`);
      continue;
    }

    if (sourceBundledIds.has(pluginId)) {
      const message = formatSourceBundledPluginNotice(pluginId);
      outcomes.push({ pluginId, status: "unchanged", code: "source-bundled-plugin", message });
      logger.warn?.(message);
      continue;
    }

    const trustedOfficialNpmInstall = resolveOfficialNpmInstall({ pluginId, record });
    const replacementPluginId = trustedOfficialNpmInstall?.replacementPluginId;
    if (
      stageDuplicateNpmPluginAlias({
        pluginId,
        replacementPluginId,
        installs,
        aliases: duplicateAliases,
        targets,
        skipIds: params.skipIds,
        outcomes,
      })
    ) {
      continue;
    }
    const trustedOfficialNpmSpec = trustedOfficialNpmInstall?.npmSpec;
    const trustedOfficialZavorthHubInstall = resolveOfficialZavorthHubInstall({ pluginId, record });
    const recordZavorthHubPackage = resolveRecordedZavorthHubPackage(record);
    const officialNpmSpec = params.syncOfficialPluginInstalls ? trustedOfficialNpmSpec : undefined;
    const officialZavorthHubSpec = params.syncOfficialPluginInstalls
      ? trustedOfficialZavorthHubInstall?.zavorthhubSpec
      : undefined;
    // Catalog-verified targeted updates inherit the core channel; explicit and third-party selectors stay authoritative.
    const updateChannel =
      params.updateChannel ??
      (trustedOfficialNpmSpec || trustedOfficialZavorthHubInstall
        ? params.officialPluginUpdateChannel
        : undefined);
    const { specOverride: npmSpecOverride, target: npmTarget } = resolveNpmUpdateTarget({
      ...params,
      record,
      trustedOfficialInstall: trustedOfficialNpmInstall,
      specOverride: params.specOverrides?.[pluginId],
      installSpecOverride: params.npmInstallSpecOverrides?.[pluginId],
      updateChannel,
      versionBoundToCore: params.versionBoundPluginIds?.has(pluginId),
    });
    if (normalizedPluginConfig) {
      const enableState = resolveEffectiveEnableState({
        id: pluginId,
        origin: "global",
        config: normalizedPluginConfig,
        rootConfig: params.config,
      });
      if (!enableState.enabled && !officialNpmSpec && !officialZavorthHubSpec) {
        const reason = enableState.reason ?? "disabled by plugin config";
        recordSkippedOutcome(pluginId, `Skipping "${pluginId}" (${reason}).`);
        continue;
      }
    }

    if (!isPluginInstallRecordUpdateSource(record)) {
      recordSkippedOutcome(pluginId, `Skipping "${pluginId}" (source: ${record.source}).`);
      continue;
    }

    let npmSpecs: Awaited<ReturnType<typeof resolveNpmInstallSpecsForUpdateChannel>> | undefined;
    let npmResolutionError: NpmChannelResolutionError | undefined;
    try {
      npmSpecs =
        record.source === "npm" && npmTarget
          ? await resolveNpmInstallSpecsForUpdateChannel(npmTarget)
          : undefined;
    } catch (error) {
      if (!(error instanceof NpmChannelResolutionError)) {
        throw error;
      }
      if (!retainOnUnavailable) {
        outcomes.push({ pluginId, status: "error", code: error.code, message: error.message });
        continue;
      }
      npmResolutionError = error;
    }
    const zavorthhubSpecs =
      record.source === "zavorthhub"
        ? resolveZavorthHubUpdateSpecs({
            record,
            officialSpec: trustedOfficialZavorthHubInstall?.zavorthhubSpec,
            officialSpecOverride: officialZavorthHubSpec,
            updateChannel,
            officialPackageName: trustedOfficialZavorthHubInstall ? recordZavorthHubPackage : undefined,
            coreVersion: params.coreVersion,
            versionBoundToCore: params.versionBoundPluginIds?.has(pluginId),
          })
        : undefined;
    const effectiveSpec =
      record.source === "npm"
        ? (npmSpecs?.installSpec ?? npmTarget?.spec)
        : record.source === "zavorthhub"
          ? zavorthhubSpecs?.installSpec
          : record.spec;
    const officialNpmFallback = resolveZavorthHubNpmUpdateFallback(
      trustedOfficialZavorthHubInstall,
      zavorthhubSpecs,
    );
    let npmMetadata: Parameters<typeof installPluginFromNpmSpec>[0]["npmMetadata"] =
      npmSpecs?.npmResolution && effectiveSpec
        ? { spec: effectiveSpec, metadata: npmSpecs.npmResolution }
        : undefined;
    // Keep catalog integrity bound to its exact spec through probing, never to overrides or channels.
    const catalogExpectedIntegrity =
      trustedOfficialNpmInstall && effectiveSpec === trustedOfficialNpmInstall.npmSpec
        ? trustedOfficialNpmInstall.expectedIntegrity?.trim()
        : undefined;
    const recordSpec =
      record.source === "npm"
        ? npmSpecs?.recordSpec
        : record.source === "zavorthhub"
          ? zavorthhubSpecs?.recordSpec
          : record.spec;
    const trustedSourceLinkedOfficialInstall = Boolean(
      npmTarget?.officialPackageName &&
      parseRegistryNpmSpec(effectiveSpec ?? "")?.name === npmTarget.officialPackageName,
    );
    let expectedIntegrity =
      catalogExpectedIntegrity ??
      expectedIntegrityForNpmUpdate({
        effectiveSpec,
        record,
        trustedSourceLinkedOfficialInstall,
      });
    if ((record.source === "npm" || record.source === "git") && !effectiveSpec) {
      recordSkippedOutcome(pluginId, `Skipping "${pluginId}" (missing ${record.source} spec).`);
      continue;
    }

    if (record.source === "zavorthhub" && !recordZavorthHubPackage && !officialZavorthHubSpec) {
      recordSkippedOutcome(pluginId, `Skipping "${pluginId}" (missing ZavorthHub package metadata).`);
      continue;
    }

    if (record.source === "zavorthhub" || record.source === "marketplace") {
      const bundledSource = bundled.get(pluginId);
      if (
        bundledSource?.version &&
        record.version &&
        comparePackageUpdateVersions(bundledSource.version, record.version) > 0
      ) {
        logger.warn?.(
          `Skipping "${pluginId}" update: bundled version ${bundledSource.version} is newer than the installed ${record.source} version ${record.version}. ` +
            `Uninstall the ${record.source} plugin to use the bundled version, or pin a newer version explicitly.`,
        );
        recordSkippedOutcome(
          pluginId,
          `Skipping "${pluginId}": bundled version ${bundledSource.version} is newer than ${record.source} version ${record.version}.`,
        );
        continue;
      }
    }

    if (
      record.source === "marketplace" &&
      (!record.marketplaceSource || !record.marketplacePlugin)
    ) {
      recordSkippedOutcome(
        pluginId,
        `Skipping "${pluginId}" (missing marketplace source metadata).`,
      );
      continue;
    }

    let installPath: string;
    try {
      installPath = resolveUserPath(
        record.installPath?.trim() || resolvePluginInstallDir(pluginId),
      );
    } catch (err) {
      recordFailure(pluginId, `Invalid install path for "${pluginId}": ${String(err)}`);
      continue;
    }
    let currentVersion: string | undefined;
    let installedManifest: PackageManifest | undefined;
    try {
      installedManifest = readInstalledPackageManifest(installPath) as PackageManifest | undefined;
      currentVersion =
        typeof installedManifest?.version === "string" ? installedManifest.version : undefined;
    } catch (err) {
      recordFailure(
        pluginId,
        `Failed to inspect installed package for ${pluginId}: ${String(err)}`,
      );
      continue;
    }
    if (!params.dryRun && record.source === "npm" && currentVersion) {
      const repaired = await repairInstalledZavorthHostLinks({
        managedNpmRoots: [],
        installRecords: { [pluginId]: record },
        extensionsDir: resolveDefaultPluginExtensionsDir(),
        logger,
        beforePersistentApply: assertCurrent,
        beforePersistentEffect: params.beforePersistentEffect,
      });
      changed = repaired.registeredRepaired > 0 || changed;
    }
    const recordSourceFailure = async (
      message: string,
      code?: string,
      source: "npm" | "zavorthhub" = "npm",
    ): Promise<void> => {
      let installedPayloadRunnable = false;
      // Metadata failures precede target availability; core sync must retain a
      // runnable install during a registry outage when retention is requested.
      if (
        retainOnUnavailable &&
        (code === PLUGIN_INSTALL_ERROR_CODE.NPM_METADATA_FAILURE ||
          isUnavailablePluginSource(source, { ok: false, code })) &&
        !params.dryRun &&
        currentVersion
      ) {
        const compatible = isNpmMetadataCompatibleWithCurrentHost(
          { packageZavorth: installedManifest?.zavorth },
          { hostVersion: params.coreVersion, allowLegacyBareSemver: true },
        );
        try {
          installedPayloadRunnable =
            compatible &&
            (await hasRunnableInstalledNpmPayload({ installPath, manifest: installedManifest }));
        } catch {
          // Damaged or unreadable payloads do not qualify for retention.
        }
      }
      if (retainOnUnavailable && installedPayloadRunnable) {
        const retainedMessage =
          `Retained "${pluginId}" at ${currentVersion}: target ${effectiveSpec}` +
          `${params.coreVersion ? ` for Zavorth ${params.coreVersion}` : ""} is unavailable. ${message} ` +
          `Retry "${formatCliCommand(`zavorth plugins update ${pluginId}`)}" after the target is published or registry access recovers.`;
        logger.warn?.(retainedMessage);
        outcomes.push({
          pluginId,
          status: "unchanged",
          code: "plugin-target-unavailable",
          currentVersion,
          message: retainedMessage,
        });
        return;
      }
      recordFailure(pluginId, message, code);
    };
    if (npmResolutionError) {
      await recordSourceFailure(npmResolutionError.message, npmResolutionError.code);
      continue;
    }
    const extensionsDir = resolveRecordedExtensionsDir({
      pluginId,
      installPath,
    });

    if (
      !params.dryRun &&
      record.source === "npm" &&
      (currentVersion || (params.syncOfficialPluginInstalls && trustedSourceLinkedOfficialInstall))
    ) {
      const metadataResult = npmSpecs?.npmResolution
        ? { ok: true as const, metadata: npmSpecs.npmResolution }
        : await resolveNpmSpecMetadata({
            spec: effectiveSpec!,
            timeoutMs: params.timeoutMs,
          });
      if (metadataResult.ok) {
        const prepared = await prepareNpmPluginUpdateMetadata({
          spec: effectiveSpec!,
          metadata: metadataResult.metadata,
          record,
          trustedSourceLinkedOfficialInstall,
          catalogExpectedIntegrity,
          timeoutMs: params.timeoutMs,
        });
        npmMetadata = prepared.npmMetadata;
        expectedIntegrity = prepared.expectedIntegrity;
        if (
          currentVersion &&
          prepared.unchangedEligible &&
          !(await auditDeclaredZavorthHostDependency({
            packageDir: installPath,
            packageName: pluginId,
          })) &&
          shouldSkipUnchangedNpmInstall({
            currentVersion,
            record,
            metadata: metadataResult.metadata,
          })
        ) {
          const unchanged = await reconcileUnchangedUpdate({
            config: next,
            pluginId,
            record,
            currentVersion,
            recordSpec,
            resolution: metadataResult.metadata,
            updateChannel,
            timeoutMs: params.timeoutMs,
            hasSpecOverride: Boolean(npmSpecOverride),
            syncOfficialInstall: Boolean(
              params.syncOfficialPluginInstalls && trustedSourceLinkedOfficialInstall,
            ),
          });
          next = unchanged.config;
          changed ||= unchanged.changed;
          outcomes.push(unchanged.outcome);
          completedCanonicalUpdates.add(pluginId);
          continue;
        }
      } else {
        if (retainOnUnavailable || !parseRegistryNpmSpec(effectiveSpec!)) {
          const code =
            metadataResult.category === "metadata-env"
              ? PLUGIN_INSTALL_ERROR_CODE.NPM_METADATA_FAILURE
              : PLUGIN_INSTALL_ERROR_CODE.NPM_PACKAGE_NOT_FOUND;
          await recordSourceFailure(`Failed to check ${pluginId}: ${metadataResult.error}`, code);
          continue;
        }
        logger.info?.(
          `Could not check ${pluginId} before update; falling back to installer path: ${metadataResult.error}`,
        );
      }
    }

    const capabilityConsent = preparePluginUpdateCapabilityConsent({
      config: params.config,
      pluginId,
      record,
      installPath,
      packagePluginIds: params.packagePluginIds?.[pluginId],
      expectedIntegrity,
      onCapabilityConsent: consentCallbacks.onCapabilityConsent,
      beforePersistentEffect: params.beforePersistentEffect,
    });
    const runAttempt = () =>
      runPluginUpdateAttempt(
        copyPluginInstallTransactionRequest(params, {
          pluginId,
          record,
          config: params.config,
          dryRun: params.dryRun === true,
          effectiveSpec,
          npmMetadata,
          extensionsDir,
          timeoutMs: params.timeoutMs,
          workTimeoutMs: params.workTimeoutMs,
          onInstallPolicyWarning: params.onInstallPolicyWarning,
          onBeforePluginArtifactCommit: capabilityConsent.onBeforePluginArtifactCommit,
          expectedIntegrity,
          zavorthhubSpecs,
          officialNpmFallback,
          trustedSourceLinkedOfficialInstall,
          expectedReplacementPluginId: replacementPluginId,
          onNpmInstall: () => {
            ranNpmInstaller = true;
          },
          logger,
          onIntegrityDrift: params.onIntegrityDrift,
        }),
      );
    const attempt = await runPluginUpdateWithZavorthHubLease({
      pluginId,
      zavorthhubPackage: recordZavorthHubPackage,
      dryRun: params.dryRun === true,
      run: runAttempt,
      beforePersistentEffect: assertCurrent,
    });
    consentCallbacks.rethrowCallbackError();
    if (attempt.kind === "exception") {
      const error = attempt.error;
      if (error instanceof ManagedPluginLifecycleError && error.capabilityConsent) {
        // Staging was rolled back; pending consent must not disable the previous installation.
        outcomes.push({
          pluginId,
          status: "error",
          code: PLUGIN_CAPABILITY_CONSENT_REQUIRED,
          message: error.message,
        });
        continue;
      }
      if (error instanceof ManagedPluginLifecycleError && error.kind === "invalid-request") {
        throw error;
      }
      recordFailure(pluginId, attempt.message);
      continue;
    }

    const { result, activeZavorthHubInstallSpec, channelFallbackSuffix, npmFallbackSpec } = attempt;
    if (!result.ok) {
      const trustSkipCode =
        record.source === "zavorthhub" && resolveZavorthHubTrustSkipCode({ result, currentVersion });
      if (trustSkipCode) {
        outcomes.push(
          buildZavorthHubTrustSkippedOutcome({
            pluginId,
            phase: params.dryRun ? "check" : "update",
            error: result.error,
            code: trustSkipCode,
            ...("warning" in result && result.warning ? { warning: result.warning } : {}),
            ...(currentVersion ? { currentVersion } : {}),
          }),
        );
        continue;
      }
      const phase = params.dryRun ? "check" : "update";
      const code = "code" in result ? result.code : undefined;
      const message =
        record.source === "npm" || npmFallbackSpec
          ? formatNpmInstallFailure({
              pluginId,
              spec: officialNpmFallback?.installSpec ?? effectiveSpec!,
              phase,
              result,
            })
          : record.source === "zavorthhub"
            ? formatZavorthHubInstallFailure({
                pluginId,
                spec: activeZavorthHubInstallSpec ?? `zavorthhub:${record.zavorthhubPackage!}`,
                phase,
                error: result.error,
              })
            : record.source === "git"
              ? `Failed to ${phase} ${pluginId}: ${result.error} (git ${effectiveSpec}).`
              : `Failed to ${phase} ${pluginId}: ${result.error} (marketplace plugin ${record.marketplacePlugin} from ${record.marketplaceSource}).`;
      await recordSourceFailure(
        message + channelFallbackSuffix,
        code,
        record.source === "zavorthhub" && !npmFallbackSpec ? "zavorthhub" : "npm",
      );
      continue;
    }
    if (params.dryRun) {
      outcomes.push(
        await buildDryRunPluginUpdateOutcome({
          pluginId,
          record,
          result,
          currentVersion,
          effectiveSpec,
          hasSpecOverride: Boolean(npmSpecOverride),
          updateChannel,
          timeoutMs: params.timeoutMs,
          channelFallbackSuffix,
          checkNewerExactPinnedZavorthHubDefaultLine:
            Boolean(trustedOfficialZavorthHubInstall) && recordSpec === record.spec,
        }),
      );
      completedCanonicalUpdates.add(pluginId);
      continue;
    }

    const resolvedPluginId = result.pluginId;
    retainPluginInstallTransaction(params, result);
    if (resolvedPluginId !== pluginId) {
      installOwnerMigrations[pluginId] = resolvedPluginId;
      next = migratePluginConfigId(next, pluginId, resolvedPluginId);
    }

    const nextVersion = result.version ?? (await readInstalledPackageVersion(result.targetDir));
    let installRecord: PluginInstallRecord;
    if (record.source === "npm" || npmFallbackSpec) {
      const npmResult = result as NpmPluginUpdateSuccess;
      installRecord = {
        source: "npm",
        spec: npmFallbackSpec ?? recordSpec,
        ...buildNpmResolutionInstallFields(npmResult.npmResolution),
      };
    } else if (record.source === "zavorthhub") {
      const zavorthhubResult = result as ZavorthHubPluginUpdateSuccess;
      installRecord = {
        ...buildZavorthHubPluginInstallRecordFields(zavorthhubResult.zavorthhub),
        spec: recordSpec ?? record.spec ?? `zavorthhub:${record.zavorthhubPackage!}`,
      };
    } else if (record.source === "git") {
      const gitResult = result as GitPluginUpdateSuccess;
      installRecord = {
        source: "git",
        spec: effectiveSpec ?? record.spec,
        resolvedAt: gitResult.git.resolvedAt,
        gitUrl: gitResult.git.url,
        gitRef: gitResult.git.ref,
        gitCommit: gitResult.git.commit,
      };
    } else {
      const marketplaceResult = result as MarketplacePluginUpdateSuccess;
      installRecord = {
        source: "marketplace",
        marketplaceName: marketplaceResult.marketplaceName ?? record.marketplaceName,
        marketplaceSource: record.marketplaceSource,
        marketplacePlugin: record.marketplacePlugin,
      };
    }
    next = recordPluginInstall(
      next,
      capabilityConsent.acceptInstallRecord({
        pluginId: resolvedPluginId,
        ...installRecord,
        installPath: result.targetDir,
        version: nextVersion,
      }),
    );
    changed = true;
    completedCanonicalUpdates.add(pluginId);

    outcomes.push(
      await buildPluginUpdateVersionOutcome({
        pluginId,
        record,
        result,
        currentVersion,
        nextVersion,
        channelFallbackSuffix,
        checkNewerExactPinnedZavorthHubDefaultLine:
          Boolean(trustedOfficialZavorthHubInstall) && recordSpec === record.spec,
        updateChannel,
        timeoutMs: params.timeoutMs,
      }),
    );
  }

  const duplicateReconciliation = await reconcileDuplicateNpmPluginAliases({
    config: next,
    aliases: duplicateAliases,
    completedCanonicalUpdates,
    skipIds: params.skipIds,
    dryRun: params.dryRun,
    outcomes,
    installOwnerMigrations,
  });
  next = duplicateReconciliation.config;
  changed ||= duplicateReconciliation.changed;

  return await finalizePluginUpdateSummary({
    config: next,
    changed,
    outcomes,
    ranNpmInstaller,
    logger,
    installOwnerMigrations,
    beforePersistentApply: assertCurrent,
    beforePersistentEffect: params.beforePersistentEffect,
  });
}
