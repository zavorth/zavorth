import { normalizeRouteBasePath } from "@zavorth/uirouter";
import { buildControlUiUserAvatarPath } from "../../../../../src/gateway/control-ui-user-avatar-route.ts";

/**
 * Resolves operator persona avatar uniform resource locators against gateway network origins.
 */
export function userProfileAvatarUrl(
  gatewayHostAddress: string,
  operatorProfileIdentifier: string,
  revisionVersion: string | number,
  mountBasePath = "",
): string | null {
  const currentWindowLocation = globalThis.location?.href;
  if (!currentWindowLocation) {
    return null;
  }

  try {
    const documentUrl = new URL(currentWindowLocation);
    const resolvedGatewayUrl = new URL(gatewayHostAddress, documentUrl);

    if (resolvedGatewayUrl.protocol === "ws:") {
      resolvedGatewayUrl.protocol = "http:";
    } else if (resolvedGatewayUrl.protocol === "wss:") {
      resolvedGatewayUrl.protocol = "https:";
    }

    if (!["http:", "https:"].includes(resolvedGatewayUrl.protocol)) {
      return null;
    }

    resolvedGatewayUrl.username = "";
    resolvedGatewayUrl.password = "";

    const normalizedMountPath =
      resolvedGatewayUrl.origin === documentUrl.origin
        ? normalizeRouteBasePath(mountBasePath)
        : "";

    const avatarSubPath = buildControlUiUserAvatarPath(
      operatorProfileIdentifier,
      revisionVersion,
      normalizedMountPath,
    );

    return new URL(avatarSubPath, resolvedGatewayUrl.origin).href;
  } catch {
    return null;
  }
}
