import { executeExistingZavorthStateRead } from "../state/zavorth-state-db-readonly.js";
import type { ZavorthStateDatabaseOptions } from "../state/zavorth-state-db.js";
import type { ZavorthStateReadOptions } from "../state/zavorth-state-read.types.js";
import type { TemplateInventory } from "./inventory-read.kernel.js";

export async function readTemplateInventory(
  options: ZavorthStateDatabaseOptions = {},
  readOptions?: ZavorthStateReadOptions,
): Promise<TemplateInventory> {
  const reply = await executeExistingZavorthStateRead(
    options,
    { type: "templates.inventory" },
    readOptions,
  );
  if (!reply) {
    return { installs: [], packages: [], workspaceFiles: [], mcpServers: [], cronJobs: [] };
  }
  return reply.inventory;
}
