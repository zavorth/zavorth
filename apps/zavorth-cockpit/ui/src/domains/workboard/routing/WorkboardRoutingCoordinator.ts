import type { RouteLocation } from "@zavorth/uirouter";
import { isValidWorkboardBoardId } from "@zavorth/workboard-contract";
import {
  INTERNAL_WORKBOARD_PATH_PARAM,
  pathForRoute,
  pathForWorkboardBoard,
  restoreBridgedRouteLocation,
  workboardBoardIdFromPath,
} from "../../../app-route-paths.ts";

export const SOVEREIGN_ALL_BOARDS_TOKEN = "__all__";

export interface SovereignWorkboardRouteDescriptor {
  readonly boardFilter: string;
  readonly search: string;
  readonly canonicalLocation?: RouteLocation;
}

export class WorkboardRoutingCoordinator {
  public static unwrapBridgedLocation(rawLocation: RouteLocation): RouteLocation {
    return restoreBridgedRouteLocation(rawLocation, INTERNAL_WORKBOARD_PATH_PARAM);
  }

  public static evaluateRouteLocation(
    originLocation: RouteLocation,
    baseNavigationPath = "",
  ): SovereignWorkboardRouteDescriptor {
    const sanitizedLocation = this.unwrapBridgedLocation(originLocation);
    const extractedPathBoardId = workboardBoardIdFromPath(sanitizedLocation.pathname, baseNavigationPath);
    const searchParams = new URLSearchParams(sanitizedLocation.search);
    const legacyBoardQueryPresent = searchParams.has("board");

    if (!extractedPathBoardId && !legacyBoardQueryPresent) {
      return {
        boardFilter: SOVEREIGN_ALL_BOARDS_TOKEN,
        search: sanitizedLocation.search,
      };
    }

    const legacyBoardQueryValue = searchParams.get("board")?.trim() ?? "";
    searchParams.delete("board");
    const sanitizedSearchQuery = searchParams.toString();
    const resolvedBoardIdentifier =
      extractedPathBoardId ??
      (isValidWorkboardBoardId(legacyBoardQueryValue) ? legacyBoardQueryValue : SOVEREIGN_ALL_BOARDS_TOKEN);

    const descriptor: SovereignWorkboardRouteDescriptor = {
      boardFilter: resolvedBoardIdentifier,
      search: sanitizedSearchQuery ? `?${sanitizedSearchQuery}` : "",
      ...(legacyBoardQueryPresent
        ? {
            canonicalLocation: {
              pathname:
                resolvedBoardIdentifier === SOVEREIGN_ALL_BOARDS_TOKEN
                  ? pathForRoute("workboard", baseNavigationPath)
                  : pathForWorkboardBoard(resolvedBoardIdentifier, baseNavigationPath),
              search: sanitizedSearchQuery ? `?${sanitizedSearchQuery}` : "",
              hash: sanitizedLocation.hash,
            },
          }
        : {}),
    };

    return descriptor;
  }
}
