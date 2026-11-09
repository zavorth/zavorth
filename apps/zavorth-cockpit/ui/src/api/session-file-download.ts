import type { SessionsFilesDownloadParams as SovereignDownloadParams } from "../../../packages/gateway-protocol/src/schema/sessions.js";
import * as SovereignSessionDownloadModule from "../domains/gateway/transfer/SessionFileDownloadManager.ts";

export type SessionFileDownload = SovereignSessionDownloadModule.SessionFileDownload;

export const downloadSessionFile = (
  fileDownloadHostContext: SovereignSessionDownloadModule.SessionFileDownloadContext,
  retrievalParameters: SovereignDownloadParams,
  cancellationSignal: AbortSignal,
): Promise<SovereignSessionDownloadModule.SessionFileDownload | null> => SovereignSessionDownloadModule.downloadSessionFile(fileDownloadHostContext, retrievalParameters, cancellationSignal);
