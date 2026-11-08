import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import type { Command } from "commander";
import { sanitizeForLog } from "../../packages/terminal-core/src/ansi.js";
import {
  ZAVORTHHUB_SKILLS_SH_REF_PREFIX,
  ZAVORTHHUB_SKILLS_SH_TRUST_LABEL,
  ZAVORTHHUB_SKILLS_SH_TRUST_STATE,
} from "../infra/zavorthhub-skills.js";
import { defaultRuntime } from "../runtime.js";
import { getAsyncWorkSignal } from "../shared/async-work-scope.js";
import { searchSkillsFromZavorthHub } from "../skills/lifecycle/zavorthhub.js";
import { runCommandWithRuntime } from "./cli-utils.js";
import { parseStrictPositiveIntOption } from "./program/helpers.js";
import { formatVersionLabel } from "./version-format.js";

function formatZavorthHubSearchText(value: string): string {
  return sanitizeForLog(value.replace(/\s+/gu, " ")).trim();
}

export function registerSkillsSearchCli(skills: Command): void {
  skills
    .command("search")
    .description("Search ZavorthHub skills")
    .argument("[query...]", "Optional search query")
    .option("--limit <n>", "Max results", (value) => parseStrictPositiveIntOption(value, "--limit"))
    .option("--json", "Output as JSON", false)
    .action(async (queryParts: string[], opts: { limit?: number; json?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        const signal = getAsyncWorkSignal();
        if (signal?.aborted) {
          return;
        }
        let results: Awaited<ReturnType<typeof searchSkillsFromZavorthHub>>;
        try {
          results = await searchSkillsFromZavorthHub({
            query: normalizeOptionalString(queryParts.join(" ")),
            limit: opts.limit,
            signal,
          });
        } catch (error) {
          if (signal?.aborted) {
            return;
          }
          throw error;
        }
        if (signal?.aborted) {
          return;
        }
        if (opts.json || skills.opts<{ json?: boolean }>().json) {
          defaultRuntime.writeJson({ results });
          return;
        }
        if (results.length === 0) {
          defaultRuntime.log("No ZavorthHub skills found.");
          return;
        }
        for (const entry of results) {
          const installRef = normalizeOptionalString(entry.installRef);
          const skillRef = formatZavorthHubSearchText(installRef ?? entry.slug);
          const isExternalSource =
            installRef?.startsWith(ZAVORTHHUB_SKILLS_SH_REF_PREFIX) === true &&
            entry.trustState === ZAVORTHHUB_SKILLS_SH_TRUST_STATE;
          const version = entry.version
            ? ` ${formatVersionLabel(formatZavorthHubSearchText(entry.version))}`
            : "";
          const summary = entry.summary ? `  ${formatZavorthHubSearchText(entry.summary)}` : "";
          const displayName = formatZavorthHubSearchText(entry.displayName);
          const trust = isExternalSource ? `  ${ZAVORTHHUB_SKILLS_SH_TRUST_LABEL}` : "";
          defaultRuntime.log(`${skillRef}${version}  ${displayName}${summary}${trust}`);
        }
      });
    });
}
