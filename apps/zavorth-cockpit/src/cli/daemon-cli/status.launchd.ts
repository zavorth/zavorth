/** Live launchd job diagnostics shared by shallow and deep Gateway status. */
import {
  findForeignLaunchdJobs,
  type ForeignLaunchdJob,
} from "../../daemon/launchd-foreign-jobs.js";
import type { StaleZavorthUpdateLaunchdJob } from "../../daemon/launchd.js";
import {
  readGatewayForcedRestartSummary,
  type GatewayForcedRestartSummary,
} from "../../daemon/restart-storm.js";
import { formatErrorMessage } from "../../infra/errors.js";

type LaunchdJobDiagnostics = {
  staleUpdateLaunchdJobs?: StaleZavorthUpdateLaunchdJob[];
  foreignLaunchdJobs?: ForeignLaunchdJob[];
  foreignLaunchdInspectionError?: string;
  forcedRestartSummary?: GatewayForcedRestartSummary;
};

export async function gatherLaunchdJobDiagnostics(
  env: NodeJS.ProcessEnv,
  deep: boolean,
): Promise<LaunchdJobDiagnostics> {
  const diagnostics: LaunchdJobDiagnostics = {};
  const stale = deep
    ? await import("../../daemon/launchd.js")
        .then(({ findStaleZavorthUpdateLaunchdJobs }) => findStaleZavorthUpdateLaunchdJobs(env))
        .catch(() => [])
    : [];
  if (stale.length) {
    diagnostics.staleUpdateLaunchdJobs = stale;
  }
  try {
    const jobs = await findForeignLaunchdJobs(env);
    if (jobs.length) {
      diagnostics.foreignLaunchdJobs = jobs;
      diagnostics.forcedRestartSummary = readGatewayForcedRestartSummary(env);
    }
  } catch (error: unknown) {
    diagnostics.foreignLaunchdInspectionError = formatErrorMessage(error);
  }
  return diagnostics;
}
