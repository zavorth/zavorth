import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { isDeepStrictEqual } from 'util';
import type { Database as SQLiteDatabase } from 'better-sqlite3';
import type { UniversalAgentRun, UniversalAgentWorkflowJob } from './UniversalAgentRuntimeTypes.js';
import {
  getAgentRunCursor,
  getAgentRunVersion,
  JsonAgentRunStore,
  type AgentRunStore,
} from './flows/AgentRunStore.js';
import {
  getAgentWorkflowJobCursor,
  getAgentWorkflowJobFencingToken,
  getAgentWorkflowJobVersion,
  JsonAgentWorkflowQueueStore,
  type AgentWorkflowQueueStore,
} from './AgentWorkflowQueueStore.js';
import { openAgentRuntimeSqliteDatabase } from './AgentRuntimeSqliteDatabase.js';
import { SqliteAgentRunStore } from './flows/SqliteAgentRunStore.js';
import { SqliteAgentWorkflowQueueStore } from './SqliteAgentWorkflowQueueStore.js';

export type AgentRuntimeJsonMigrationOptions = {
  db?: SQLiteDatabase;
  dbPath: string;
  runsJsonPath: string;
  jobsJsonPath: string;
  snapshotDir: string;
};

export type AgentRuntimeJsonMigrationReport = {
  snapshotDir: string | null;
  runs: { source: number; target: number };
  jobs: { source: number; target: number };
  readBack: true;
  readBackConnection: 'reopened' | 'injected';
};

type SourceSnapshot = {
  sourcePath: string;
  snapshotPath: string | null;
  sha256: string | null;
};

type SourceReceipt = SourceSnapshot & {
  count: number;
  ids: string[];
};

type CutoverReceipt = {
  schemaVersion: 1;
  readBackVerified: boolean;
  snapshotDir: string | null;
  runs: SourceReceipt;
  jobs: SourceReceipt;
  target: { runs: number; jobs: number };
};

const PAGE_SIZE = 500;
const JSON_CUTOVER_MIGRATION_VERSION = 'agent-runtime-json/cutover/001';

function readAllRuns(store: AgentRunStore): UniversalAgentRun[] {
  const runs: UniversalAgentRun[] = [];
  let cursor: ReturnType<typeof getAgentRunCursor> | undefined;
  while (true) {
    const page = store.listRuns({ limit: PAGE_SIZE, cursor });
    runs.push(...page);
    if (page.length < PAGE_SIZE) {
      return runs;
    }
    cursor = getAgentRunCursor(page[page.length - 1]);
  }
}

function readAllJobs(store: AgentWorkflowQueueStore): UniversalAgentWorkflowJob[] {
  const jobs: UniversalAgentWorkflowJob[] = [];
  let cursor: ReturnType<typeof getAgentWorkflowJobCursor> | undefined;
  while (true) {
    const page = store.listJobs({ limit: PAGE_SIZE, cursor });
    jobs.push(...page);
    if (page.length < PAGE_SIZE) {
      return jobs;
    }
    cursor = getAgentWorkflowJobCursor(page[page.length - 1]);
  }
}

function hashFile(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function snapshotSource(
  sourcePath: string,
  snapshotDir: string | null,
): SourceSnapshot {
  if (!fs.existsSync(sourcePath)) {
    return { sourcePath, snapshotPath: null, sha256: null };
  }
  if (!snapshotDir) {
    throw new Error(`A snapshot directory is required for JSON migration source ${sourcePath}.`);
  }
  const snapshotPath = path.join(snapshotDir, path.basename(sourcePath));
  fs.copyFileSync(sourcePath, snapshotPath, fs.constants.COPYFILE_EXCL);
  return {
    sourcePath,
    snapshotPath,
    sha256: hashFile(snapshotPath),
  };
}

function assertSourcesUnchanged(snapshots: SourceSnapshot[]): void {
  for (const snapshot of snapshots) {
    if (!snapshot.snapshotPath) {
      if (fs.existsSync(snapshot.sourcePath)) {
        throw new Error(`JSON migration source appeared during cutover: ${snapshot.sourcePath}.`);
      }
      continue;
    }
    if (!fs.existsSync(snapshot.sourcePath) || hashFile(snapshot.sourcePath) !== snapshot.sha256) {
      throw new Error(`JSON migration source changed during cutover: ${snapshot.sourcePath}.`);
    }
  }
}

function readSnapshotRuns(snapshot: SourceSnapshot): UniversalAgentRun[] {
  if (!snapshot.snapshotPath) {
    return [];
  }
  return readAllRuns(new JsonAgentRunStore({
    filePath: snapshot.snapshotPath,
    maxRuns: PAGE_SIZE,
  }));
}

function readSnapshotJobs(snapshot: SourceSnapshot): UniversalAgentWorkflowJob[] {
  if (!snapshot.snapshotPath) {
    return [];
  }
  return readAllJobs(new JsonAgentWorkflowQueueStore({
    filePath: snapshot.snapshotPath,
    maxJobs: PAGE_SIZE,
  }));
}

function assertUniqueIds(records: Array<{ id: string }>, kind: string): void {
  const ids = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) {
      throw new Error(`Duplicate ${kind} identity in JSON migration source: ${record.id}.`);
    }
    ids.add(record.id);
  }
}

function normalizeRun(run: UniversalAgentRun): UniversalAgentRun {
  return { ...run, version: getAgentRunVersion(run) };
}

function normalizeJob(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob {
  return {
    ...job,
    version: getAgentWorkflowJobVersion(job),
    fencingToken: getAgentWorkflowJobFencingToken(job),
  };
}

function assertFullReadBack(
  sourceRuns: UniversalAgentRun[],
  sourceJobs: UniversalAgentWorkflowJob[],
  targetRuns: UniversalAgentRun[],
  targetJobs: UniversalAgentWorkflowJob[],
): void {
  const targetRunsById = new Map(targetRuns.map((run) => [run.id, normalizeRun(run)]));
  const targetJobsById = new Map(targetJobs.map((job) => [job.id, normalizeJob(job)]));
  for (const run of sourceRuns) {
    if (!isDeepStrictEqual(targetRunsById.get(run.id), normalizeRun(run))) {
      throw new Error(`SQLite read-back did not preserve agent run ${run.id}.`);
    }
  }
  for (const job of sourceJobs) {
    if (!isDeepStrictEqual(targetJobsById.get(job.id), normalizeJob(job))) {
      throw new Error(`SQLite read-back did not preserve workflow job ${job.id}.`);
    }
  }
}

function isSourceReceipt(value: unknown): value is SourceReceipt {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<SourceReceipt>;
  return typeof candidate.sourcePath === 'string'
    && (typeof candidate.snapshotPath === 'string' || candidate.snapshotPath === null)
    && (typeof candidate.sha256 === 'string' || candidate.sha256 === null)
    && typeof candidate.count === 'number'
    && Number.isInteger(candidate.count)
    && candidate.count >= 0
    && Array.isArray(candidate.ids)
    && candidate.ids.every((id) => typeof id === 'string');
}

function readCutoverReceipt(db: SQLiteDatabase): CutoverReceipt | null {
  const row = db.prepare(
    'SELECT receipt_json FROM _zavorth_migrations WHERE version = ?',
  ).get(JSON_CUTOVER_MIGRATION_VERSION) as { receipt_json: string | null } | undefined;
  if (!row) {
    return null;
  }
  if (!row.receipt_json) {
    throw new Error('The JSON cutover migration receipt is missing its metadata.');
  }
  const parsed = JSON.parse(row.receipt_json) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('The JSON cutover migration receipt is invalid.');
  }
  const candidate = parsed as Partial<CutoverReceipt>;
  if (
    candidate.schemaVersion !== 1
    || typeof candidate.readBackVerified !== 'boolean'
    || !(typeof candidate.snapshotDir === 'string' || candidate.snapshotDir === null)
    || !isSourceReceipt(candidate.runs)
    || !isSourceReceipt(candidate.jobs)
    || !candidate.target
    || !Number.isInteger(candidate.target.runs)
    || !Number.isInteger(candidate.target.jobs)
    || candidate.target.runs < 0
    || candidate.target.jobs < 0
  ) {
    throw new Error('The JSON cutover migration receipt has an invalid shape.');
  }
  return candidate as CutoverReceipt;
}

function sourceReceipt(
  snapshot: SourceSnapshot,
  records: Array<{ id: string }>,
): SourceReceipt {
  return {
    ...snapshot,
    count: records.length,
    ids: records.map((record) => record.id),
  };
}

function targetCounts(db: SQLiteDatabase): { runs: number; jobs: number } {
  const runs = db.prepare('SELECT COUNT(*) AS count FROM agent_runs').get() as { count: number };
  const jobs = db.prepare('SELECT COUNT(*) AS count FROM agent_workflow_jobs').get() as { count: number };
  return { runs: runs.count, jobs: jobs.count };
}

function openMigrationDatabase(options: AgentRuntimeJsonMigrationOptions): SQLiteDatabase {
  return options.db || openAgentRuntimeSqliteDatabase(options.dbPath);
}

function closeMigrationDatabase(options: AgentRuntimeJsonMigrationOptions, db: SQLiteDatabase): void {
  if (!options.db) {
    db.close();
  }
}

function verifyMigration(
  options: AgentRuntimeJsonMigrationOptions,
  receipt: CutoverReceipt,
): AgentRuntimeJsonMigrationReport {
  const readBackDb = openMigrationDatabase(options);
  try {
    new SqliteAgentRunStore({ db: readBackDb });
    new SqliteAgentWorkflowQueueStore({ db: readBackDb });
    if (!receipt.readBackVerified) {
      const targetRuns = readAllRuns(new SqliteAgentRunStore({ db: readBackDb }));
      const targetJobs = readAllJobs(new SqliteAgentWorkflowQueueStore({ db: readBackDb }));
      if (targetRuns.length < receipt.target.runs || targetJobs.length < receipt.target.jobs) {
        throw new Error('SQLite read-back counts are lower than the receipted migration counts.');
      }
      if (
        (receipt.runs.snapshotPath && hashFile(receipt.runs.snapshotPath) !== receipt.runs.sha256)
        || (receipt.jobs.snapshotPath && hashFile(receipt.jobs.snapshotPath) !== receipt.jobs.sha256)
      ) {
        throw new Error('A JSON migration snapshot changed before read-back verification.');
      }
      assertFullReadBack(
        readSnapshotRuns(receipt.runs),
        readSnapshotJobs(receipt.jobs),
        targetRuns,
        targetJobs,
      );
      const verifiedReceipt: CutoverReceipt = { ...receipt, readBackVerified: true };
      readBackDb.prepare(
        'UPDATE _zavorth_migrations SET receipt_json = ? WHERE version = ?',
      ).run(JSON.stringify(verifiedReceipt), JSON_CUTOVER_MIGRATION_VERSION);
    }

    const runIds = new Set(
      (readBackDb.prepare('SELECT id FROM agent_runs').all() as Array<{ id: unknown }>)
        .map((row) => String(row.id)),
    );
    const jobIds = new Set(
      (readBackDb.prepare('SELECT id FROM agent_workflow_jobs').all() as Array<{ id: unknown }>)
        .map((row) => String(row.id)),
    );
    if (runIds.size < receipt.target.runs || jobIds.size < receipt.target.jobs) {
      throw new Error('SQLite read-back counts are lower than the receipted migration counts.');
    }
    if (receipt.runs.ids.some((id) => !runIds.has(id)) || receipt.jobs.ids.some((id) => !jobIds.has(id))) {
      throw new Error('SQLite read-back is missing a receipted migration identity.');
    }

    return {
      snapshotDir: receipt.snapshotDir,
      runs: { source: receipt.runs.count, target: runIds.size },
      jobs: { source: receipt.jobs.count, target: jobIds.size },
      readBack: true,
      readBackConnection: options.db ? 'injected' : 'reopened',
    };
  } finally {
    closeMigrationDatabase(options, readBackDb);
  }
}

export function migrateAgentRuntimeJsonToSqlite(
  options: AgentRuntimeJsonMigrationOptions,
): AgentRuntimeJsonMigrationReport {
  const receiptDb = openMigrationDatabase(options);
  let existingReceipt: CutoverReceipt | null;
  try {
    new SqliteAgentRunStore({ db: receiptDb });
    new SqliteAgentWorkflowQueueStore({ db: receiptDb });
    existingReceipt = readCutoverReceipt(receiptDb);
  } finally {
    closeMigrationDatabase(options, receiptDb);
  }
  if (existingReceipt) {
    return verifyMigration(options, existingReceipt);
  }

  const hasSources = fs.existsSync(options.runsJsonPath) || fs.existsSync(options.jobsJsonPath);
  if (hasSources) {
    fs.mkdirSync(options.snapshotDir, { recursive: true });
  }
  const operationSnapshotDir = hasSources
    ? fs.mkdtempSync(path.join(options.snapshotDir, 'agent-runtime-cutover-'))
    : null;
  const snapshots = [
    snapshotSource(options.runsJsonPath, operationSnapshotDir),
    snapshotSource(options.jobsJsonPath, operationSnapshotDir),
  ];
  const [runSnapshot, jobSnapshot] = snapshots;
  assertSourcesUnchanged(snapshots);
  const sourceRuns = readSnapshotRuns(runSnapshot);
  const sourceJobs = readSnapshotJobs(jobSnapshot);
  assertUniqueIds(sourceRuns, 'agent run');
  assertUniqueIds(sourceJobs, 'workflow job');
  assertSourcesUnchanged(snapshots);

  const importDb = openMigrationDatabase(options);
  let receipt: CutoverReceipt;
  try {
    const runStore = new SqliteAgentRunStore({ db: importDb });
    const queueStore = new SqliteAgentWorkflowQueueStore({ db: importDb });
    const cutover = importDb.transaction(() => {
      const racedReceipt = readCutoverReceipt(importDb);
      if (racedReceipt) {
        return racedReceipt;
      }
      assertSourcesUnchanged(snapshots);
      runStore.importLegacyRuns(sourceRuns);
      queueStore.importLegacyJobs(sourceJobs);
      assertSourcesUnchanged(snapshots);
      const nextReceipt: CutoverReceipt = {
        schemaVersion: 1,
        readBackVerified: false,
        snapshotDir: operationSnapshotDir,
        runs: sourceReceipt(runSnapshot, sourceRuns),
        jobs: sourceReceipt(jobSnapshot, sourceJobs),
        target: targetCounts(importDb),
      };
      importDb.prepare(
        'INSERT INTO _zavorth_migrations (version, name, receipt_json) VALUES (?, ?, ?)',
      ).run(
        JSON_CUTOVER_MIGRATION_VERSION,
        'agent_runtime_json_cutover',
        JSON.stringify(nextReceipt),
      );
      return nextReceipt;
    });
    receipt = cutover.immediate();
  } finally {
    closeMigrationDatabase(options, importDb);
  }

  return verifyMigration(options, receipt);
}
