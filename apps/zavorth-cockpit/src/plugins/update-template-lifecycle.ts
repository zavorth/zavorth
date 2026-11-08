import { parseZavorthHubPluginSpec } from "../infra/zavorthhub-spec.js";
import { formatErrorMessage } from "../infra/errors.js";
import { withZavorthPackageLifecycleLease } from "../state/zavorth-package-lifecycle-lease.js";

type ZavorthHubInstallRecord = {
  source?: string;
  zavorthhubPackage?: string;
  spec?: string;
  resolvedSpec?: string;
};

export function resolveRecordedZavorthHubPackage(record: ZavorthHubInstallRecord): string | undefined {
  if (record.source !== "zavorthhub") {
    return undefined;
  }
  return (
    record.zavorthhubPackage ??
    parseZavorthHubPluginSpec(record.spec ?? "")?.name ??
    parseZavorthHubPluginSpec(record.resolvedSpec ?? "")?.name
  );
}

export async function runPluginUpdateWithZavorthHubLease<T>(params: {
  pluginId: string;
  zavorthhubPackage?: string;
  dryRun: boolean;
  beforePersistentEffect?: () => void;
  run: () => Promise<T>;
}): Promise<T | { kind: "exception"; message: string; error: unknown }> {
  try {
    if (!params.zavorthhubPackage || params.dryRun) {
      return await params.run();
    }
    return await withZavorthPackageLifecycleLease(
      { kind: "plugin", source: "zavorthhub", ref: params.zavorthhubPackage },
      async () => {
        params.beforePersistentEffect?.();
        return await params.run();
      },
    );
  } catch (error) {
    // Normalize only after the lease settles, so cleanup retains the initiating failure.
    return {
      kind: "exception",
      message: `Failed to ${params.dryRun ? "check" : "update"} ${params.pluginId}: ${formatErrorMessage(error)}`,
      error,
    };
  }
}
