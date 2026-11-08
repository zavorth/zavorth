#!/usr/bin/env -S node --import tsx
import { pathToFileURL } from "node:url";
import {
  buildZavorthReleaseClawHubPlan,
  parseZavorthReleaseClawHubPlanArgs,
} from "./lib/zavorth-release-clawhub-plan.ts";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = parseZavorthReleaseClawHubPlanArgs(process.argv.slice(2));
  const plan = await buildZavorthReleaseClawHubPlan(args);
  console.log(JSON.stringify(plan, null, 2));
}
