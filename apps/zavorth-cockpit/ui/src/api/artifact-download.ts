import * as SovereignArtifactDownloadModule from "../domains/gateway/transfer/ArtifactDownloadManager.ts";

export const downloadArtifact = (
  transferHostState: SovereignArtifactDownloadModule.ArtifactDownloadHost,
  downloadParameters: SovereignArtifactDownloadModule.ArtifactDownloadParams,
  abortSignalRef?: AbortSignal,
  binaryReadOptions?: { readBinary?: boolean },
) => SovereignArtifactDownloadModule.downloadArtifact(transferHostState, downloadParameters, abortSignalRef, binaryReadOptions);

export const resolveArtifactDownloadSource = (
  transferHostState: SovereignArtifactDownloadModule.ArtifactDownloadHost,
  downloadParameters: SovereignArtifactDownloadModule.ArtifactDownloadParams,
  abortSignalRef?: AbortSignal,
) => SovereignArtifactDownloadModule.resolveArtifactDownloadSource(transferHostState, downloadParameters, abortSignalRef);
