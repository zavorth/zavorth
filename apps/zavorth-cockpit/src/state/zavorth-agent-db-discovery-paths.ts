import path from "node:path";
import {
  resolveIncognitoZavorthAgentSqlitePath,
  resolveZavorthAgentSqlitePath,
} from "./zavorth-agent-db.paths.js";

/** Recovery also inventories disk collisions at the reserved incognito filename. */
export function resolveZavorthAgentDatabaseDiscoveryPaths(params: {
  agentDir: string;
  agentId: string;
  env: NodeJS.ProcessEnv;
}): string[] {
  return [
    resolveZavorthAgentSqlitePath(params),
    resolveIncognitoZavorthAgentSqlitePath(params),
  ].map((pathname) => path.join(params.agentDir, path.basename(pathname)));
}
