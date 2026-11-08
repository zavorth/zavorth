import { backupGitCreateCommand } from "../commands/backup-git.js";
import { defaultRuntime } from "../runtime.js";
import { closeZavorthAgentDatabasesAsync } from "../state/zavorth-agent-db.js";
import { closeZavorthStateDatabaseAsync } from "../state/zavorth-state-db.js";

try {
  const agentId = process.argv[3];
  await backupGitCreateCommand(defaultRuntime, {
    repository: process.argv[2],
    ...(agentId ? { agents: [agentId] } : { all: true }),
    json: true,
  });
} finally {
  await closeZavorthAgentDatabasesAsync();
  await closeZavorthStateDatabaseAsync();
}
