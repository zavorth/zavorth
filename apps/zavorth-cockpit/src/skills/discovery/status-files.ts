import path from "node:path";
import {
  readLocalSkillCardContentSync,
  readLocalSkillCardSync,
  resolveZavorthHubSkillStatusLinkSync,
} from "../lifecycle/zavorthhub-status.js";
import { readZavorthHubSkillsLockfileStatusSync } from "../lifecycle/zavorthhub-store.js";
import { resolveSkillKey } from "../loading/frontmatter.js";
import { resolveSkillSource } from "../loading/source.js";
import type { SkillEntry } from "../types.js";
import type { WorkspaceSkillStatusFacts } from "./status.types.js";

/** Read beside the skill files; Gateway configuration still determines eligibility. */
export function readWorkspaceSkillStatusFacts(params: {
  entries: readonly SkillEntry[];
  workspaceDir: string;
  managedSkillsDir: string;
  skillCardKey?: string;
}): WorkspaceSkillStatusFacts {
  const workspaceLock = readZavorthHubSkillsLockfileStatusSync(params.workspaceDir);
  const managedParent = path.dirname(path.resolve(params.managedSkillsDir));
  const managedLock =
    managedParent === path.resolve(params.workspaceDir)
      ? workspaceLock
      : readZavorthHubSkillsLockfileStatusSync(managedParent);
  return {
    workspaceDir: params.workspaceDir,
    managedSkillsDir: params.managedSkillsDir,
    files: params.entries.map((entry) => {
      const source = resolveSkillSource(entry.skill);
      const bundled = source === "zavorth-bundled" || source === "zavorth-custodian";
      const managed = source === "zavorth-managed";
      const skillKey = resolveSkillKey(entry);
      const zavorthhub =
        params.workspaceDir && !bundled
          ? resolveZavorthHubSkillStatusLinkSync({
              workspaceDir: managed ? managedParent : params.workspaceDir,
              skillDir: entry.skill.baseDir,
              skillKey,
              lockRead: managed ? managedLock : workspaceLock,
              lockfileScope: managed ? "managed" : "workspace",
            })
          : undefined;
      const card = readLocalSkillCardSync(entry.skill.baseDir);
      const content =
        card && params.skillCardKey === skillKey
          ? readLocalSkillCardContentSync(entry.skill.baseDir)
          : undefined;
      return {
        name: entry.skill.name,
        filePath: entry.skill.filePath,
        ...(zavorthhub ? { zavorthhub } : {}),
        ...(card ? { skillCard: { ...card, ...(content !== undefined ? { content } : {}) } } : {}),
      };
    }),
  };
}
