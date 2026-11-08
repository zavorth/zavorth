#!/usr/bin/env -S node --import tsx
import { pathToFileURL } from "node:url";
import {
  buildZavorthReleaseZavorthHubPlan,
  parseZavorthReleaseZavorthHubPlanArgs,
} from "./lib/zavorth-release-zavorthhub-plan.ts";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = parseZavorthReleaseZavorthHubPlanArgs(process.argv.slice(2));
  const plan = await buildZavorthReleaseZavorthHubPlan(args);
  console.log(JSON.stringify(plan, null, 2));
}
