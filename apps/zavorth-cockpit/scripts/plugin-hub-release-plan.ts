#!/usr/bin/env -S node --import tsx

import { pathToFileURL } from "node:url";
import {
  collectPluginZavorthHubReleasePlan,
  parsePluginReleaseArgs,
} from "./lib/plugin-zavorthhub-release.ts";

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { selection, selectionMode, baseRef, headRef } = parsePluginReleaseArgs(
    process.argv.slice(2),
  );
  const plan = await collectPluginZavorthHubReleasePlan({
    selection,
    selectionMode,
    gitRange: baseRef && headRef ? { baseRef, headRef } : undefined,
  });
  console.log(JSON.stringify(plan, null, 2));
}
