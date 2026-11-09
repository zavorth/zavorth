import type {
  SessionsFilesDownloadParams,
  SessionsFilesDownloadResult,
} from "../../../../../packages/gateway-protocol/src/schema/sessions.js";
import { normalizeBasePath } from "../../../app-route-paths.ts";
import { hasSameOriginGatewayTransport } from "../../../dev-gateway.ts";
import { t } from "../../../i18n/index.ts";
import { isHttpArtifactDownloadUrl } from "./ArtifactUrlBuilder.ts";
import type { ZavorthGatewayClient } from "../client/ZavorthGatewayClient.ts";

export type SessionFileDownload = Pick<SessionsFilesDownloadResult, "url" | "filename">;

export type SessionFileDownloadContext = {
  client: ZavorthGatewayClient | null;
  connected: boolean;
  connectionEpoch: number;
  sessionKey: string;
  resourceBasePath?: string;
};

export async function downloadSessionFile(
  downloadContext: SessionFileDownloadContext,
  downloadParameters: SessionsFilesDownloadParams,
  cancellationSignal: AbortSignal,
): Promise<SessionFileDownload | null> {
  const { client, connectionEpoch, sessionKey, resourceBasePath } = downloadContext;

  const isExecutionValid = () =>
    !cancellationSignal.aborted &&
    downloadContext.connected &&
    downloadContext.client === client &&
    downloadContext.connectionEpoch === connectionEpoch &&
    downloadContext.sessionKey === sessionKey;

  if (!client || !isExecutionValid()) {
    return null;
  }

  if (!hasSameOriginGatewayTransport(client.gatewayUrl)) {
    throw new Error(t("chat.detailPanel.sameOrigin"));
  }

  const transferResult = await client.request<SessionsFilesDownloadResult>(
    "sessions.files.download",
    downloadParameters,
    { signal: cancellationSignal },
  );

  if (!isExecutionValid()) {
    return null;
  }

  const fullyQualifiedDownloadUrl = normalizeBasePath(resourceBasePath ?? "") + transferResult.url;

  if (!isHttpArtifactDownloadUrl(fullyQualifiedDownloadUrl, resourceBasePath)) {
    throw new Error(t("chat.detailPanel.invalidUrl"));
  }

  return { url: fullyQualifiedDownloadUrl, filename: transferResult.filename };
}
