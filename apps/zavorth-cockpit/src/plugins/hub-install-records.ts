import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import type { PluginInstallRecord } from "../config/types.plugins.js";
import { normalizeZavorthHubSha256Hex } from "../infra/zavorthhub-integrity.js";
import type {
  ZavorthHubPackageArtifactSummary,
  ZavorthHubPackageChannel,
  ZavorthHubPackageZavorthPackSummary,
} from "../infra/zavorthhub-packages.js";

/** Install record fields captured for ZavorthHub plugin installs. */
export type ZavorthHubPluginInstallRecordFields = {
  source: "zavorthhub";
  zavorthhubUrl: string;
  zavorthhubPackage: string;
  zavorthhubFamily: "code-plugin" | "bundle-plugin";
  zavorthhubChannel?: ZavorthHubPackageChannel;
  zavorthhubTrustDisposition?: "clean" | "review-recommended" | "review-required" | "blocked";
  zavorthhubTrustScanStatus?: string;
  zavorthhubTrustModerationState?: string;
  zavorthhubTrustReasons?: string[];
  zavorthhubTrustPending?: boolean;
  zavorthhubTrustStale?: boolean;
  zavorthhubTrustCheckedAt?: string;
  zavorthhubTrustAcknowledgedAt?: string;
  version?: string;
  integrity?: string;
  resolvedAt?: string;
  installedAt?: string;
  artifactKind?: "legacy-zip" | "npm-pack";
  artifactFormat?: "zip" | "tgz";
  npmIntegrity?: string;
  npmShasum?: string;
  npmTarballName?: string;
  zavorthpackSha256?: string;
  zavorthpackSpecVersion?: number;
  zavorthpackManifestSha256?: string;
  zavorthpackSize?: number;
};

export function normalizeZavorthHubZavorthPackInstallFields(
  zavorthpack: ZavorthHubPackageArtifactSummary | ZavorthHubPackageZavorthPackSummary | null | undefined,
): Pick<
  ZavorthHubPluginInstallRecordFields,
  | "artifactKind"
  | "artifactFormat"
  | "npmIntegrity"
  | "npmShasum"
  | "npmTarballName"
  | "zavorthpackSha256"
  | "zavorthpackSpecVersion"
  | "zavorthpackManifestSha256"
  | "zavorthpackSize"
> {
  const isNpmPackArtifact =
    zavorthpack && "kind" in zavorthpack && normalizeOptionalString(zavorthpack.kind) === "npm-pack";
  const isLegacyZavorthPack = zavorthpack && "available" in zavorthpack && zavorthpack.available;
  if (!isNpmPackArtifact && !isLegacyZavorthPack) {
    return {};
  }

  const zavorthpackSha256 =
    typeof zavorthpack.sha256 === "string" ? normalizeZavorthHubSha256Hex(zavorthpack.sha256) : null;
  const zavorthpackManifestSha256 =
    "manifestSha256" in zavorthpack && typeof zavorthpack.manifestSha256 === "string"
      ? normalizeZavorthHubSha256Hex(zavorthpack.manifestSha256)
      : null;
  const zavorthpackSpecVersion =
    "specVersion" in zavorthpack &&
    typeof zavorthpack.specVersion === "number" &&
    Number.isSafeInteger(zavorthpack.specVersion) &&
    zavorthpack.specVersion >= 0
      ? zavorthpack.specVersion
      : undefined;
  const zavorthpackSize =
    typeof zavorthpack.size === "number" && Number.isSafeInteger(zavorthpack.size) && zavorthpack.size >= 0
      ? zavorthpack.size
      : undefined;
  const npmIntegrity = normalizeOptionalString(zavorthpack.npmIntegrity);
  const npmShasum = normalizeOptionalString(zavorthpack.npmShasum);
  const npmTarballName = normalizeOptionalString(zavorthpack.npmTarballName);
  return {
    artifactKind: "npm-pack",
    artifactFormat: "tgz",
    ...(npmIntegrity ? { npmIntegrity } : {}),
    ...(npmShasum ? { npmShasum } : {}),
    ...(npmTarballName ? { npmTarballName } : {}),
    ...(zavorthpackSha256 ? { zavorthpackSha256 } : {}),
    ...(zavorthpackSpecVersion !== undefined ? { zavorthpackSpecVersion } : {}),
    ...(zavorthpackManifestSha256 ? { zavorthpackManifestSha256 } : {}),
    ...(zavorthpackSize !== undefined ? { zavorthpackSize } : {}),
  };
}

/** Builds plugin install record fields from resolved ZavorthHub package metadata. */
export function buildZavorthHubPluginInstallRecordFields(
  fields: ZavorthHubPluginInstallRecordFields,
): Pick<PluginInstallRecord, keyof ZavorthHubPluginInstallRecordFields> {
  return {
    source: "zavorthhub",
    zavorthhubUrl: fields.zavorthhubUrl,
    zavorthhubPackage: fields.zavorthhubPackage,
    zavorthhubFamily: fields.zavorthhubFamily,
    ...(fields.zavorthhubChannel ? { zavorthhubChannel: fields.zavorthhubChannel } : {}),
    ...(fields.zavorthhubTrustDisposition
      ? { zavorthhubTrustDisposition: fields.zavorthhubTrustDisposition }
      : {}),
    ...(fields.zavorthhubTrustScanStatus
      ? { zavorthhubTrustScanStatus: fields.zavorthhubTrustScanStatus }
      : {}),
    ...(fields.zavorthhubTrustModerationState
      ? { zavorthhubTrustModerationState: fields.zavorthhubTrustModerationState }
      : {}),
    ...(fields.zavorthhubTrustReasons ? { zavorthhubTrustReasons: fields.zavorthhubTrustReasons } : {}),
    ...(fields.zavorthhubTrustPending !== undefined
      ? { zavorthhubTrustPending: fields.zavorthhubTrustPending }
      : {}),
    ...(fields.zavorthhubTrustStale !== undefined
      ? { zavorthhubTrustStale: fields.zavorthhubTrustStale }
      : {}),
    ...(fields.zavorthhubTrustCheckedAt
      ? { zavorthhubTrustCheckedAt: fields.zavorthhubTrustCheckedAt }
      : {}),
    ...(fields.zavorthhubTrustAcknowledgedAt
      ? { zavorthhubTrustAcknowledgedAt: fields.zavorthhubTrustAcknowledgedAt }
      : {}),
    ...(fields.version ? { version: fields.version } : {}),
    ...(fields.integrity ? { integrity: fields.integrity } : {}),
    ...(fields.resolvedAt ? { resolvedAt: fields.resolvedAt } : {}),
    ...(fields.installedAt ? { installedAt: fields.installedAt } : {}),
    ...(fields.artifactKind ? { artifactKind: fields.artifactKind } : {}),
    ...(fields.artifactFormat ? { artifactFormat: fields.artifactFormat } : {}),
    ...(fields.npmIntegrity ? { npmIntegrity: fields.npmIntegrity } : {}),
    ...(fields.npmShasum ? { npmShasum: fields.npmShasum } : {}),
    ...(fields.npmTarballName ? { npmTarballName: fields.npmTarballName } : {}),
    ...(fields.zavorthpackSha256 ? { zavorthpackSha256: fields.zavorthpackSha256 } : {}),
    ...(fields.zavorthpackSpecVersion !== undefined
      ? { zavorthpackSpecVersion: fields.zavorthpackSpecVersion }
      : {}),
    ...(fields.zavorthpackManifestSha256
      ? { zavorthpackManifestSha256: fields.zavorthpackManifestSha256 }
      : {}),
    ...(fields.zavorthpackSize !== undefined ? { zavorthpackSize: fields.zavorthpackSize } : {}),
  };
}
