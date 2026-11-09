import * as SovereignArtifactUrlBuilder from "../domains/gateway/transfer/ArtifactUrlBuilder.ts";

export const isHttpArtifactDownloadUrl = (
  targetResourceUrl: string,
  baseResourceLocation = "",
): boolean => SovereignArtifactUrlBuilder.isHttpArtifactDownloadUrl(targetResourceUrl, baseResourceLocation);
