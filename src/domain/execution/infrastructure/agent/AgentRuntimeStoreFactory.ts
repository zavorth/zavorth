import * as path from 'path';
import { config } from '../../../../shared/config/index.js';
import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { migrateAgentRuntimeJsonToSqlite } from './AgentRuntimeJsonMigration.js';
import { SqliteAgentRunStore } from './flows/SqliteAgentRunStore.js';
import { SqliteAgentWorkflowQueueStore } from './SqliteAgentWorkflowQueueStore.js';

export type DefaultAgentRuntimeStores = {
  runStore: SqliteAgentRunStore;
  workflowQueueStore: SqliteAgentWorkflowQueueStore;
};

let completedMigrationKey: string | null = null;

function resolveDefaultMigrationKey(): string {
  return [config.dbPath, config.runtimeDir, process.cwd()].join('|');
}

export function createDefaultAgentRuntimeStores(): DefaultAgentRuntimeStores {
  const db = Database.getInstanceSync().getRawDb();
  const legacyRuntimeDir = path.resolve(process.cwd(), 'data', 'runtime');
  const migrationKey = resolveDefaultMigrationKey();
  if (completedMigrationKey !== migrationKey) {
    migrateAgentRuntimeJsonToSqlite({
      db,
      dbPath: config.dbPath,
      runsJsonPath: path.join(legacyRuntimeDir, 'universal-agent-runs.json'),
      jobsJsonPath: path.join(legacyRuntimeDir, 'universal-agent-workflow-jobs.json'),
      snapshotDir: path.join(config.runtimeDir, 'migration-backups'),
    });
    completedMigrationKey = migrationKey;
  }

  return {
    runStore: new SqliteAgentRunStore({ db }),
    workflowQueueStore: new SqliteAgentWorkflowQueueStore({ db }),
  };
}

export function createDefaultAgentRunStore(): SqliteAgentRunStore {
  return createDefaultAgentRuntimeStores().runStore;
}

export function createDefaultAgentWorkflowQueueStore(): SqliteAgentWorkflowQueueStore {
  return createDefaultAgentRuntimeStores().workflowQueueStore;
}
