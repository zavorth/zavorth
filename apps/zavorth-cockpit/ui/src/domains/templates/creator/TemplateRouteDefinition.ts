import { notFound, type RouteLocation } from "@zavorth/uirouter";
import {
  INTERNAL_TEMPLATES_PATH_PARAM,
  restoreBridgedRouteLocation,
} from "../../../app-route-paths.ts";
import { defineSolidPage } from "../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../app/context.ts";
import { isTemplatesAvailable } from "./TemplateAvailabilityService.ts";

export interface TemplatesRouteData {
  location: RouteLocation;
  basePath: string;
}

/**
 * Sovereign factory delivering dynamic autonomous prompt and macro templates route definition.
 */
export class SovereignTemplatesRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage<"templates", ApplicationContext, TemplatesRouteData>(
      "templates",
      () => import("./TemplateCreatorPageComponent.tsx").then(({ TemplatesPage }) => TemplatesPage),
      {
        loaderDeps: (context, targetLoc) => {
          const restoredTarget = restoreBridgedRouteLocation(targetLoc, INTERNAL_TEMPLATES_PATH_PARAM);
          const availabilityFlag = isTemplatesAvailable(context.runtimeConfig.state);
          return `${restoredTarget.pathname}${restoredTarget.search}:${availabilityFlag}`;
        },
        loader: async (context, { location: activeLoc }) => {
          await context.runtimeConfig.ensureLoaded();
          if (isTemplatesAvailable(context.runtimeConfig.state) === false) {
            return notFound();
          }
          return {
            location: restoreBridgedRouteLocation(activeLoc, INTERNAL_TEMPLATES_PATH_PARAM),
            basePath: context.basePath,
          };
        },
      },
    );
  }
}

export const page = SovereignTemplatesRouteEngine.buildPageDefinition();
