/** Describes package-authored plugin install source metadata and pinning warnings. */
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import { normalizeZavorthHubSha256Integrity } from "../infra/zavorthhub-integrity.js";
import { parseZavorthHubPluginSpec } from "../infra/zavorthhub-spec.js";
import { isExactSemverVersion, parseRegistryNpmSpec } from "../infra/npm-registry-spec.js";
import type {
  PluginInstallSourceInfo,
  PluginInstallSourceWarning,
  PluginInstallNpmSourceInfo,
  PluginInstallZavorthHubSourceInfo,
} from "./install-source-info.types.js";
import type { PluginPackageInstall } from "./package-manifest.types.js";
import { normalizePluginInstallDefaultChoice } from "./plugin-install-default-choice.js";

export type { PluginInstallSourceInfo } from "./install-source-info.types.js";

function normalizeExpectedPackageName(value: string | null | undefined): string | undefined {
  const expected = normalizeOptionalString(value);
  if (!expected) {
    return undefined;
  }
  return parseRegistryNpmSpec(expected)?.name ?? expected;
}

/** Describes plugin install source metadata and warnings without mutating manifests. */
export function describePluginInstallSource(
  install: PluginPackageInstall,
  options?: { expectedPackageName?: string | null },
): PluginInstallSourceInfo {
  const zavorthhubSpec = normalizeOptionalString(install.zavorthhubSpec);
  const npmSpec = normalizeOptionalString(install.npmSpec);
  const localPath = normalizeOptionalString(install.localPath);
  const defaultChoice = normalizePluginInstallDefaultChoice(install.defaultChoice);
  const expectedIntegrity = normalizeOptionalString(install.expectedIntegrity);
  const expectedPackageName = normalizeExpectedPackageName(options?.expectedPackageName);
  const warnings: PluginInstallSourceWarning[] = [];
  let zavorthhub: PluginInstallZavorthHubSourceInfo | undefined;
  let npm: PluginInstallNpmSourceInfo | undefined;

  if (install.defaultChoice !== undefined && !defaultChoice) {
    warnings.push("invalid-default-choice");
  }

  if (zavorthhubSpec) {
    const parsed = parseZavorthHubPluginSpec(zavorthhubSpec);
    if (parsed) {
      const exactVersion = parsed.version ? isExactSemverVersion(parsed.version) : false;
      if (!exactVersion) {
        warnings.push("zavorthhub-spec-floating");
      }
      zavorthhub = {
        spec: zavorthhubSpec,
        packageName: parsed.name,
        ...(parsed.version ? { version: parsed.version } : {}),
        exactVersion,
      };
    } else {
      warnings.push("invalid-zavorthhub-spec");
    }
  }

  if (npmSpec) {
    const parsed = parseRegistryNpmSpec(npmSpec);
    if (parsed) {
      const exactVersion = parsed.selectorKind === "exact-version";
      const hasIntegrity = Boolean(expectedIntegrity);
      if (!exactVersion) {
        warnings.push("npm-spec-floating");
      }
      if (!hasIntegrity) {
        warnings.push("npm-spec-missing-integrity");
      }
      if (expectedPackageName && parsed.name !== expectedPackageName) {
        warnings.push("npm-spec-package-name-mismatch");
      }
      npm = {
        spec: parsed.raw,
        packageName: parsed.name,
        ...(expectedPackageName && parsed.name !== expectedPackageName
          ? { expectedPackageName }
          : {}),
        selectorKind: parsed.selectorKind,
        exactVersion,
        pinState: `${exactVersion ? "exact" : "floating"}-${hasIntegrity ? "with" : "without"}-integrity`,
        ...(parsed.selector ? { selector: parsed.selector } : {}),
        ...(expectedIntegrity ? { expectedIntegrity } : {}),
      };
    } else {
      warnings.push("invalid-npm-spec");
    }
  }
  if (
    (defaultChoice === "zavorthhub" && !zavorthhub) ||
    (defaultChoice === "npm" && !npm) ||
    (defaultChoice === "local" && !localPath)
  ) {
    warnings.push("default-choice-missing-source");
  }
  // Integrity belongs to npm when declared, otherwise to a ZavorthHub-only source.
  const hasZavorthHubIntegrity =
    !npmSpec && zavorthhub && expectedIntegrity && normalizeZavorthHubSha256Integrity(expectedIntegrity);
  if (expectedIntegrity && !npm && !hasZavorthHubIntegrity) {
    warnings.push("npm-integrity-without-source");
  }

  return {
    ...(defaultChoice ? { defaultChoice } : {}),
    ...(zavorthhub ? { zavorthhub } : {}),
    ...(npm ? { npm } : {}),
    ...(localPath ? { local: { path: localPath } } : {}),
    warnings,
  };
}
