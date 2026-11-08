import type { RouteLocation as NavigationLocation } from "@zavorth/uirouter";
import * as RoutingDomain from "../../domains/workboard/routing/WorkboardRoutingCoordinator.ts";

export type WorkboardRouteData = RoutingDomain.SovereignWorkboardRouteDescriptor;

export const workboardRouteLocation = (loc: NavigationLocation): NavigationLocation =>
  RoutingDomain.WorkboardRoutingCoordinator.unwrapBridgedLocation(loc);

export const resolveWorkboardRouteLocation = (sourceLoc: NavigationLocation, base = ""): RoutingDomain.SovereignWorkboardRouteDescriptor =>
  RoutingDomain.WorkboardRoutingCoordinator.evaluateRouteLocation(sourceLoc, base);
