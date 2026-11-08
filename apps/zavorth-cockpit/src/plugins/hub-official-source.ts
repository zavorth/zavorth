import { isDefaultZavorthHubBaseUrl } from "../infra/zavorthhub-client.js";
import type { ZavorthHubPackageDetail } from "../infra/zavorthhub-packages.js";

type ZavorthHubPackage = NonNullable<ZavorthHubPackageDetail["package"]>;

export function isDefaultOfficialZavorthHubPackage(params: {
  baseUrl?: string;
  pkg: ZavorthHubPackage;
}): boolean {
  return (
    isDefaultZavorthHubBaseUrl(params.baseUrl) &&
    (params.pkg.channel === "official" || params.pkg.isOfficial)
  );
}
