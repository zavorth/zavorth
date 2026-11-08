import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import {
  createZavorthHubError,
  readZavorthHubBytes,
  withZavorthHubResponse,
  resolveZavorthHubBaseUrl,
  type ZavorthHubFetchOptions,
  type ZavorthHubRequestParams,
} from "./zavorthhub-client.js";
import { normalizeZavorthHubSha256Hex } from "./zavorthhub-integrity.js";
import { sha256Hex } from "./crypto-digest.js";
import { createTempDownloadTarget } from "./temp-download.js";

const DEFAULT_GITHUB_CODELOAD_URL = "https://codeload.github.com";

export type ZavorthHubDownloadResult = {
  archivePath: string;
  integrity: string;
  sha256Hex: string;
  artifact: "archive" | "zavorthpack";
  zavorthpackHeaderSha256?: string;
  npmIntegrity?: string;
  npmShasum?: string;
  npmTarballName?: string;
  cleanup: () => Promise<void>;
};

async function stageZavorthHubArchive(params: {
  prefix: string;
  fileName: string;
  bytes: Uint8Array;
  sha256Hex?: string;
  result?: Omit<ZavorthHubDownloadResult, "archivePath" | "integrity" | "sha256Hex" | "cleanup">;
}): Promise<ZavorthHubDownloadResult> {
  const sha256Digest = params.sha256Hex ?? sha256Hex(params.bytes);
  const target = await createTempDownloadTarget(params);
  try {
    await fs.writeFile(target.path, params.bytes);
    return {
      archivePath: target.path,
      integrity: `sha256-${Buffer.from(sha256Digest, "hex").toString("base64")}`,
      sha256Hex: sha256Digest,
      artifact: "archive",
      ...params.result,
      cleanup: target.cleanup,
    };
  } catch (error) {
    await target.cleanup().catch(() => undefined);
    throw error;
  }
}

async function fetchZavorthHubArchive(params: ZavorthHubRequestParams, resourceLabel: string) {
  return await withZavorthHubResponse(params, async ({ response, url, hasToken, releaseDeadline }) => {
    if (!response.ok) {
      throw await createZavorthHubError(response, url, hasToken, params.timeoutMs);
    }
    releaseDeadline();
    const bytes = await readZavorthHubBytes({
      response,
      timeoutMs: params.timeoutMs,
      resourceLabel,
    });
    return { bytes, headers: response.headers };
  });
}

export async function downloadZavorthHubPackageArchive(
  params: ZavorthHubFetchOptions & {
    name: string;
    version?: string;
    tag?: string;
    artifact?: "archive" | "zavorthpack";
  },
): Promise<ZavorthHubDownloadResult> {
  if (params.artifact === "zavorthpack") {
    if (!params.version) {
      throw new Error("ZavorthPack package downloads require an explicit version.");
    }
    const { bytes, headers } = await fetchZavorthHubArchive(
      {
        ...params,
        path: `/api/v1/packages/${encodeURIComponent(params.name)}/versions/${encodeURIComponent(
          params.version,
        )}/artifact/download`,
      },
      `ZavorthPack download for ${params.name}@${params.version}`,
    );
    const sha256Digest = sha256Hex(bytes);
    const npmIntegrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
    const npmShasum = createHash("sha1").update(bytes).digest("hex");
    const headerSha256 = normalizeZavorthHubSha256Hex(
      headers.get("X-ZavorthHub-Artifact-Sha256") ?? headers.get("X-ZavorthHub-ZavorthPack-Sha256") ?? "",
    );
    if (!headerSha256) {
      throw new Error(
        `ZavorthHub ZavorthPack download for "${params.name}@${params.version}" is missing X-ZavorthHub-Artifact-Sha256.`,
      );
    }
    if (headerSha256 !== sha256Digest) {
      throw new Error(
        `ZavorthHub ZavorthPack download for "${params.name}@${params.version}" declared sha256 ${headerSha256}, got ${sha256Digest}.`,
      );
    }
    const headerNpmIntegrity = normalizeOptionalString(headers.get("X-ZavorthHub-Npm-Integrity"));
    if (headerNpmIntegrity && headerNpmIntegrity !== npmIntegrity) {
      throw new Error(
        `ZavorthHub ZavorthPack download for "${params.name}@${params.version}" declared npm integrity ${headerNpmIntegrity}, got ${npmIntegrity}.`,
      );
    }
    const headerNpmShasum = normalizeOptionalString(headers.get("X-ZavorthHub-Npm-Shasum"));
    if (headerNpmShasum && headerNpmShasum !== npmShasum) {
      throw new Error(
        `ZavorthHub ZavorthPack download for "${params.name}@${params.version}" declared npm shasum ${headerNpmShasum}, got ${npmShasum}.`,
      );
    }
    const npmTarballName =
      normalizeOptionalString(headers.get("X-ZavorthHub-Npm-Tarball-Name")) ??
      `${
        params.name
          .replace(/^@/, "")
          .replace(/[\\/]+/g, "-")
          .replace(/[^A-Za-z0-9._-]/g, "-") || "package"
      }-${params.version}.tgz`;
    return stageZavorthHubArchive({
      prefix: "zavorth-zavorthhub-zavorthpack",
      fileName: npmTarballName,
      bytes,
      sha256Hex: sha256Digest,
      result: {
        artifact: "zavorthpack",
        zavorthpackHeaderSha256: headerSha256,
        npmIntegrity,
        npmShasum,
        npmTarballName,
      },
    });
  }
  const search = params.version
    ? { version: params.version }
    : params.tag
      ? { tag: params.tag }
      : undefined;
  const { bytes } = await fetchZavorthHubArchive(
    {
      ...params,
      path: `/api/v1/packages/${encodeURIComponent(params.name)}/download`,
      search,
    },
    `package archive download for ${params.name}`,
  );
  return stageZavorthHubArchive({
    prefix: "zavorth-zavorthhub-package",
    fileName: `${params.name}.zip`,
    bytes,
  });
}

export async function downloadZavorthHubSkillArchive(
  params: ZavorthHubFetchOptions & {
    slug: string;
    ownerHandle?: string;
    version?: string;
    tag?: string;
  },
): Promise<ZavorthHubDownloadResult> {
  const { bytes } = await fetchZavorthHubArchive(
    {
      ...params,
      path: "/api/v1/download",
      search: {
        slug: params.slug,
        ownerHandle: params.ownerHandle,
        version: params.version,
        tag: params.version ? undefined : params.tag,
      },
    },
    `skill archive download for ${params.slug}`,
  );
  return stageZavorthHubArchive({
    prefix: "zavorth-zavorthhub-skill",
    fileName: `${params.slug}.zip`,
    bytes,
  });
}

export async function downloadZavorthHubSkillArchiveUrl(
  params: ZavorthHubFetchOptions & {
    url: string;
  },
): Promise<ZavorthHubDownloadResult> {
  const providedToken = normalizeOptionalString(params.token);
  const requestUrl = new URL(params.url, `${resolveZavorthHubBaseUrl(params.baseUrl)}/`);
  const registryOrigin = new URL(`${resolveZavorthHubBaseUrl(params.baseUrl)}/`).origin;
  const skipAuth = providedToken == null && requestUrl.origin !== registryOrigin;
  const { bytes } = await fetchZavorthHubArchive(
    {
      ...params,
      token: providedToken,
      skipAuth,
    },
    `skill archive download at ${requestUrl.pathname}`,
  );
  return stageZavorthHubArchive({
    prefix: "zavorth-zavorthhub-skill",
    fileName: "skill.zip",
    bytes,
  });
}

export async function downloadZavorthHubGitHubSkillArchive(params: {
  repo: string;
  commit: string;
}): Promise<ZavorthHubDownloadResult> {
  const configuredBaseUrl =
    normalizeOptionalString(process.env.ZAVORTHHUB_GITHUB_CODELOAD_BASE_URL) ||
    DEFAULT_GITHUB_CODELOAD_URL;
  const baseUrl = configuredBaseUrl.replace(/\/+$/, "") || DEFAULT_GITHUB_CODELOAD_URL;
  const downloadUrl = new URL(`${baseUrl}/`);
  const basePath = downloadUrl.pathname.replace(/\/+$/, "");
  const repoPath = params.repo
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  downloadUrl.pathname = `${basePath}/${repoPath}/zip/${encodeURIComponent(params.commit)}`;
  const { bytes } = await fetchZavorthHubArchive(
    {
      url: downloadUrl.toString(),
      // The operator-configured codeload origin is trusted like a registry base.
      baseUrl,
      skipAuth: true,
    },
    `GitHub source archive for ${params.repo}@${params.commit}`,
  );
  return stageZavorthHubArchive({
    prefix: "zavorth-zavorthhub-github-skill",
    fileName: `${params.commit}.zip`,
    bytes,
  });
}
