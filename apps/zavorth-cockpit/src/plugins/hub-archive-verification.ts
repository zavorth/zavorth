import {
  ARCHIVE_LIMIT_ERROR_CODE,
  ArchiveLimitError,
  ArchiveSecurityError,
  DEFAULT_MAX_ENTRY_BYTES,
  type ArchiveEntryKind,
} from "../infra/archive.js";
import { sha256File } from "../infra/directory-durability.js";
import { formatErrorMessage } from "../infra/errors.js";
import { root } from "../infra/fs-safe.js";
import {
  buildZavorthHubInstallFailure,
  ZAVORTHHUB_INSTALL_ERROR_CODE,
  type ZavorthHubInstallFailure,
} from "./zavorthhub-error-codes.js";

export type ZavorthHubFileVerificationEntry = {
  path: string;
  sha256: string;
};

export const ZAVORTHHUB_GENERATED_ARCHIVE_METADATA_FILE = "_meta.json";

function validateZavorthHubArchiveMetaJson(params: {
  packageName: string;
  version: string;
  bytes: Buffer;
}): ZavorthHubInstallFailure | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(params.bytes.toString("utf8"));
  } catch {
    return buildZavorthHubInstallFailure(
      `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json is not valid JSON.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    return buildZavorthHubInstallFailure(
      `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json is not a JSON object.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  const record = parsed as { slug?: unknown; version?: unknown }; // SAFETY: The object guard above establishes a record; fields remain unknown and are compared directly.
  if (record.slug !== params.packageName) {
    return buildZavorthHubInstallFailure(
      `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json slug does not match the package name.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  if (record.version !== params.version) {
    return buildZavorthHubInstallFailure(
      `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.version}": _meta.json version does not match the package version.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
    );
  }
  return null;
}

export function mapZavorthHubArchiveReadFailure(error: unknown): ZavorthHubInstallFailure {
  let message =
    "ZavorthHub archive fallback verification failed while reading the downloaded archive.";
  if (error instanceof ArchiveLimitError) {
    const messages: Partial<Record<ArchiveLimitError["code"], string>> = {
      [ARCHIVE_LIMIT_ERROR_CODE.ENTRY_COUNT_EXCEEDS_LIMIT]:
        "ZavorthHub archive fallback verification exceeded the archive entry limit.",
      [ARCHIVE_LIMIT_ERROR_CODE.ARCHIVE_SIZE_EXCEEDS_LIMIT]:
        "ZavorthHub archive fallback verification rejected the downloaded archive because it exceeds the ZIP archive size limit.",
      [ARCHIVE_LIMIT_ERROR_CODE.EXTRACTED_SIZE_EXCEEDS_LIMIT]:
        "ZavorthHub archive fallback verification exceeded the total extracted-size limit.",
      [ARCHIVE_LIMIT_ERROR_CODE.ENTRY_EXTRACTED_SIZE_EXCEEDS_LIMIT]:
        "ZavorthHub archive fallback verification exceeded the per-file size limit.",
    };
    message = messages[error.code] ?? message;
  } else if (error instanceof ArchiveSecurityError) {
    message = `ZavorthHub archive fallback verification rejected the downloaded archive: ${formatErrorMessage(error)}`;
  }
  return buildZavorthHubInstallFailure(message, ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH);
}

export async function verifyZavorthHubExtractedFiles(params: {
  extractDir: string;
  archiveEntries: ReadonlyMap<string, ArchiveEntryKind>;
  packageName: string;
  packageVersion: string;
  files: ZavorthHubFileVerificationEntry[];
}): Promise<{ ok: true; validatedGeneratedPaths: string[] } | ZavorthHubInstallFailure> {
  try {
    const extracted = await root(params.extractDir);
    const actualFiles = new Map<string, string | undefined>();
    const validatedGeneratedPaths: string[] = [];
    // Successful extraction into the fresh workspace publishes only observed files.
    for (const [relativePath, kind] of params.archiveEntries) {
      // Unsupported named records remain digest-less even when extraction omits them.
      actualFiles.set(relativePath, undefined);
      if (kind !== "file") {
        continue;
      }
      if (relativePath === ZAVORTHHUB_GENERATED_ARCHIVE_METADATA_FILE) {
        const metaFailure = validateZavorthHubArchiveMetaJson({
          packageName: params.packageName,
          version: params.packageVersion,
          bytes: await extracted.readBytes(relativePath, { maxBytes: DEFAULT_MAX_ENTRY_BYTES }),
        });
        if (metaFailure) {
          return metaFailure;
        }
        validatedGeneratedPaths.push(relativePath);
        actualFiles.delete(relativePath);
        continue;
      }
      // Archive names are literal; Root expands unprefixed ~/ inputs.
      await using opened = await extracted.open(`./${relativePath}`);
      const { digest } = await sha256File(opened.handle, { maxBytes: DEFAULT_MAX_ENTRY_BYTES });
      actualFiles.set(relativePath, digest);
    }
    for (const file of params.files) {
      const actualSha256 = actualFiles.get(file.path);
      if (!actualSha256) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": missing "${file.path}".`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (actualSha256 !== file.sha256) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": expected ${file.path} to hash to ${file.sha256}, got ${actualSha256}.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      actualFiles.delete(file.path);
    }
    let unexpectedFile: string | undefined;
    for (const file of actualFiles.keys()) {
      if (unexpectedFile === undefined || file < unexpectedFile) {
        unexpectedFile = file;
      }
    }
    if (unexpectedFile) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub archive contents do not match files[] metadata for "${params.packageName}@${params.packageVersion}": unexpected file "${unexpectedFile}".`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
    return {
      ok: true,
      validatedGeneratedPaths,
    };
  } catch (error) {
    return mapZavorthHubArchiveReadFailure(error);
  }
}
