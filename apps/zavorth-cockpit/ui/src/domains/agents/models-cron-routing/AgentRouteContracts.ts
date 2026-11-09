import type { RouteLocation } from "@zavorth/uirouter";
import type { ApplicationContext } from "../../../app/context.ts";

export interface AgentsRouteData {
  location: RouteLocation;
  requestedAgentId: string | null;
  panel: string;
  canonicalLocation?: RouteLocation;
  settingsAgentSelection: ApplicationContext["settingsAgentSelection"];
  selectionIntentRevision: number;
}

export type AgentsNavigationContext = Pick<ApplicationContext, "basePath" | "navigate" | "replace">;

export type AgentsCanonicalRouteData = Pick<AgentsRouteData, "location" | "canonicalLocation">;

export interface AgentSelectionPointer {
  selectedId: string | null;
  profileId: string | null;
}
