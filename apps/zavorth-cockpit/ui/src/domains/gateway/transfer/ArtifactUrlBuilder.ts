import { ARTIFACT_DOWNLOAD_PATH } from "../../../../../packages/gateway-protocol/src/artifact-download.ts";
import { normalizeBasePath } from "../../../app-route-paths.ts";

export class ArtifactUrlValidator {
  public static isValidHttpArtifactDownloadUrl(urlCandidate: string, baseResourcePath = ""): boolean {
    try {
      const parsedDestination = new URL(urlCandidate, globalThis.location.origin);
      const expectedPrefix = `${normalizeBasePath(baseResourcePath)}${ARTIFACT_DOWNLOAD_PATH}`;

      const matchesOrigin = parsedDestination.origin === globalThis.location.origin;
      const startsWithDownloadPrefix = parsedDestination.pathname.startsWith(expectedPrefix);
      const remainingPath = parsedDestination.pathname.slice(expectedPrefix.length);
      const conformsToResourceStructure = /^[^/]+\/[^/]+$/u.test(remainingPath);

      return matchesOrigin && startsWithDownloadPrefix && conformsToResourceStructure;
    } catch {
      return false;
    }
  }
}

export function isHttpArtifactDownloadUrl(url: string, resourceBasePath = ""): boolean {
  return ArtifactUrlValidator.isValidHttpArtifactDownloadUrl(url, resourceBasePath);
}
