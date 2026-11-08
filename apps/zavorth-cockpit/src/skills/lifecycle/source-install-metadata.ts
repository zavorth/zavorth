import fs from "node:fs/promises";
import path from "node:path";
import { writeJson } from "../../infra/json-files.js";
import { untrackZavorthHubSkill } from "./zavorthhub-store.js";
import type { WorkspaceSkillLifecycle } from "./workspace-types.js";

export type { SkillSourceOrigin } from "./workspace-types.js";

/** Source tracking lives beside the installed skill, including ZavorthHub replacement cleanup. */
export async function recordSkillSourceInstall(
  params: Parameters<WorkspaceSkillLifecycle["recordSkillSourceInstall"]>[0],
): Promise<void> {
  await Promise.all([
    fs.rm(path.join(params.targetDir, ".zavorthhub"), { recursive: true, force: true }),
    fs.rm(path.join(params.targetDir, ".zavorthdhub"), { recursive: true, force: true }),
  ]);
  await writeJson(path.join(params.targetDir, ".zavorth", "source-origin.json"), params.origin, {
    trailingNewline: true,
  });
  await untrackZavorthHubSkill(params.workspaceDir, params.origin.slug);
}
