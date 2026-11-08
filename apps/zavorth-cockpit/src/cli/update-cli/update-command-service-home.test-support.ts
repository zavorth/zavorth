import fs from "node:fs/promises";
import path from "node:path";
import { expect, vi } from "vitest";
import * as openClawTmp from "../../infra/tmp-zavorth-dir.js";
import { resolveManagedUpdateLeaseDatabasePath } from "../../infra/update-managed-service-handoff-lease.js";
import { withTestDir } from "../../test-helpers/temp-dir.js";
import { withEnvAsync } from "../../test-utils/env.js";

export async function withServiceHome(run: (home: string) => Promise<void>): Promise<void> {
  await withTestDir({ prefix: "zavorth-update-service-" }, async (home) => {
    const temporary = vi.spyOn(openClawTmp, "resolvePreferredZavorthTmpDir").mockReturnValue(home);
    try {
      const databasePath = resolveManagedUpdateLeaseDatabasePath();
      expect(databasePath).toBe(path.join(home, "managed-update-handoffs.sqlite"));
      expect(await fs.realpath(path.dirname(databasePath))).toBe(home);
      await withEnvAsync(
        {
          HOME: home,
          USERPROFILE: home,
          APPDATA: path.join(home, "AppData"),
          ZAVORTH_GATEWAY_PORT: undefined,
          ZAVORTH_HOME: undefined,
          ZAVORTH_STATE_DIR: undefined,
          ZAVORTH_CONFIG_PATH: undefined,
          ZAVORTH_PROFILE: undefined,
          ZAVORTH_SUPERVISOR_MODE: undefined,
          ZAVORTH_SERVICE_MARKER: undefined,
          ZAVORTH_SERVICE_KIND: undefined,
        },
        () => run(home),
      );
    } finally {
      temporary.mockRestore();
    }
  });
}
