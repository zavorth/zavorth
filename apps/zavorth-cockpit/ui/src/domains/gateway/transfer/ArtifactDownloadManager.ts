import { ARTIFACT_DOWNLOAD_PATH } from "../../../../../packages/gateway-protocol/src/artifact-download.ts";
import type { ChatImageRenditionWidth } from "../../../../../src/shared/chat-image-renditions.js";
import { normalizeBasePath } from "../../../app-route-paths.ts";
import { fetchControlUiResource } from "../../../app/browser-http.ts";
import { isSameOriginGateway } from "../../../app/gateway-control-ui-reload.ts";
import { isHttpArtifactDownloadUrl } from "./ArtifactUrlBuilder.ts";
import type { ZavorthGatewayClient } from "../client/ZavorthGatewayClient.ts";
import type { ArtifactDownloadResult } from "../contracts/GatewayProtocolContract.ts";

export type ArtifactDownloadHost = {
  connected: boolean;
  client?: ZavorthGatewayClient | null;
  connectionEpoch?: number;
  resourceBasePath?: string;
};

export type ArtifactDownloadParams = {
  sessionKey: string;
  agentId?: string;
  artifactId: string;
  variant?: "full" | "thumbnail";
  previewWidth?: ChatImageRenditionWidth;
};

const ARTIFACT_IMAGE_MIME = /^image\/(?:png|jpeg|gif|webp|avif)$/u;

export async function downloadArtifact(
  hostState: ArtifactDownloadHost,
  { variant, previewWidth, ...resourceParams }: ArtifactDownloadParams,
  cancellationSignal?: AbortSignal,
  readOptions?: { readBinary?: boolean },
): Promise<(ArtifactDownloadResult & { blob?: Blob }) | null> {
  const { client, connectionEpoch, resourceBasePath } = hostState;
  if (!hostState.connected || !client) {
    return null;
  }

  const isManagedArtifact = /^artifact_managed_(?:image|media)_/u.test(resourceParams.artifactId);
  const shouldAttemptHttpTransport =
    !isManagedArtifact &&
    (globalThis.location?.protocol === "https:" || variant === "thumbnail") &&
    isSameOriginGateway(client.gatewayUrl);

  const verifyHostStateIsActive = () =>
    !cancellationSignal?.aborted &&
    hostState.connected &&
    hostState.client === client &&
    hostState.connectionEpoch === connectionEpoch;

  const dispatchDownloadRequest = async (useHttpTransport: boolean) => {
    if (!verifyHostStateIsActive()) {
      return null;
    }
    const responseResult = await client.request<ArtifactDownloadResult | null>(
      "artifacts.download",
      {
        ...resourceParams,
        ...(variant === "thumbnail" && !isManagedArtifact
          ? { previewWidth: previewWidth ?? 960 }
          : {}),
        ...(useHttpTransport ? { transport: "http" } : {}),
      },
      { timeoutMs: 30_000 },
    );
    return verifyHostStateIsActive() ? responseResult : null;
  };

  const initialDownloadOutcome = await dispatchDownloadRequest(shouldAttemptHttpTransport);
  if (!initialDownloadOutcome) {
    return null;
  }

  const resolvedUrl = initialDownloadOutcome.url?.trim();
  if (!shouldAttemptHttpTransport || !resolvedUrl?.startsWith(ARTIFACT_DOWNLOAD_PATH)) {
    return initialDownloadOutcome;
  }

  const hydratedDownloadPayload = {
    ...initialDownloadOutcome,
    url: `${normalizeBasePath(resourceBasePath ?? "")}${resolvedUrl}${
      variant === "thumbnail" ? "?variant=thumbnail&width=" + (previewWidth ?? 960) : ""
    }`,
  };

  const parsedMimeType =
    initialDownloadOutcome.artifact.mimeType?.split(";", 1)[0]?.trim().toLowerCase() ?? "";

  if (!readOptions?.readBinary && !/^(?:image\/|text\/|application\/json$)/u.test(parsedMimeType)) {
    return hydratedDownloadPayload;
  }

  try {
    if (!isHttpArtifactDownloadUrl(hydratedDownloadPayload.url, resourceBasePath)) {
      throw new Error("Invalid artifact download URL");
    }

    const timeoutDeadlineSignal = AbortSignal.timeout(30_000);
    const fetchResponse = await fetchControlUiResource(hydratedDownloadPayload.url, {
      credentials: "same-origin",
      redirect: "error",
      signal: cancellationSignal
        ? AbortSignal.any([cancellationSignal, timeoutDeadlineSignal])
        : timeoutDeadlineSignal,
    });

    if (!fetchResponse.ok) {
      throw new Error(`Artifact download failed (${fetchResponse.status})`);
    }

    const dispositionHeader = fetchResponse.headers
      .get("content-disposition")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase();

    if (dispositionHeader !== "attachment") {
      throw new Error("Artifact download returned an unexpected content disposition");
    }

    const receivedBlob = await fetchResponse.blob();
    const resolvedBlobType = receivedBlob.type.split(";", 1)[0]?.trim().toLowerCase();

    const matchesExpectedType =
      resolvedBlobType === (parsedMimeType || "application/octet-stream") ||
      (variant === "thumbnail" &&
        initialDownloadOutcome.artifact.type === "image" &&
        resolvedBlobType === "image/webp");

    if (!matchesExpectedType) {
      throw new Error("Artifact download returned an unexpected content type");
    }

    return verifyHostStateIsActive() ? { ...hydratedDownloadPayload, blob: receivedBlob } : null;
  } catch {
    return await dispatchDownloadRequest(false);
  }
}

export async function resolveArtifactDownloadSource(
  hostState: ArtifactDownloadHost,
  resourceParams: ArtifactDownloadParams,
  cancellationSignal?: AbortSignal,
): Promise<{ url: string; expiresAt?: string; blob?: Blob } | null> {
  const downloadOutcome = await downloadArtifact(hostState, resourceParams, cancellationSignal);

  if (
    downloadOutcome?.blob &&
    (downloadOutcome.artifact.type !== "image" ||
      !ARTIFACT_IMAGE_MIME.test(
        downloadOutcome.blob.type.split(";", 1)[0]?.trim().toLowerCase() ?? "",
      ))
  ) {
    return null;
  }

  if (
    downloadOutcome?.encoding === "base64" &&
    downloadOutcome.artifact.type === "image" &&
    ARTIFACT_IMAGE_MIME.test(downloadOutcome.artifact.mimeType ?? "") &&
    downloadOutcome.data
  ) {
    return { url: `data:${downloadOutcome.artifact.mimeType};base64,${downloadOutcome.data}` };
  }

  const finalUrl = downloadOutcome?.url?.trim();
  if (!finalUrl) {
    return null;
  }

  const expirationTimestamp = downloadOutcome?.expiresAt?.trim();
  return {
    url: finalUrl,
    ...(expirationTimestamp ? { expiresAt: expirationTimestamp } : {}),
    ...(downloadOutcome?.blob ? { blob: downloadOutcome.blob } : {}),
  };
}
