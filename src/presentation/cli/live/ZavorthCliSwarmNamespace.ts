import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ZavorthBackgroundTaskService } from '../../../services/ZavorthBackgroundTaskService.js';
import {
  type AutonomySchedulePlane,
  bindAutonomySchedulePlane,
} from '../../../services/AutonomySchedulePlane.js';
import { ZavorthHomePathService } from '../../../services/ZavorthHomePathService.js';
import { taskPlaneServiceForCli } from './ZavorthCliGoalsNamespace.js';
import type {
  SwarmScaleExecutionMode,
  SwarmScaleExecutionBackendId,
} from '../../../domain/execution/infrastructure/SwarmScalePlaneService.js';
import type { ZavorthTerminalBackendId } from '../../../contracts/runtime/ZavorthTerminalBackendsContract.js';
import { runRunnableCollection } from '../ZavorthCliLiveNamespaceRoutes.js';
import {
  firstArg,
  readFlag,
  readNumberFlag,
  stateDir,
  render,
  splitList,
} from '../ZavorthCliSharedHelpers.js';
import { logger } from '../../../logger.js';

type JsonObject = Record<string, unknown>;

export function autonomySchedulePlaneForCli(root: string, args: string[]): AutonomySchedulePlane {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  return bindAutonomySchedulePlane({
    runtimeDir: home.resolvedPaths.runtimeDir,
    taskPlane: taskPlaneServiceForCli(root, args),
  });
}

export async function runBackground(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'status');
  const service = new ZavorthBackgroundTaskService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  });
  if (['status', 'list', 'ls'].includes(action)) {
    const snapshot = service.snapshot();
    return render(args, 'Zavorth background tasks', [
      `total: ${snapshot.summary.total}`,
      `queued: ${snapshot.summary.queued}`,
      `running: ${snapshot.summary.running}`,
      `waiting approval: ${snapshot.summary.waitingApproval}`,
      ...snapshot.items.slice(-12).map((item) => `- ${item.id} | ${item.status} | ${item.title}`),
    ], snapshot as unknown as JsonObject);
  }
  const prompt = readFlag(args, 'prompt')
    || readFlag(args, 'objective')
    || (['create', 'run', 'start', 'add'].includes(action)
      ? args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')
      : args.filter((arg) => !arg.startsWith('--')).join(' '));
  if (!prompt) {
    return render(args, 'Zavorth background tasks', [
      'Use: zavorth background "<objective>"',
      'Status: zavorth background status',
    ], { ok: false });
  }
  const task = service.createBackgroundTask({
    prompt,
    title: readFlag(args, 'title') || null,
    sessionId: readFlag(args, 'session-id') || null,
    profileId: readFlag(args, 'profile') || readFlag(args, 'profile-id') || null,
    sourceSurface: 'cli:background',
  });
  return render(args, 'Zavorth background tasks', [
    `created: ${task.id}`,
    `status: ${task.status}`,
    `title: ${task.title}`,
    'worker: separated task-plane item; no command was executed immediately',
  ], { task });
}

export async function runCronNamespace(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'list');
  const planeActions = new Set([
    'create-routine',
    'routines',
    'enable-routine',
    'disable-routine',
    'run-now',
    'process-due',
    'kill-switch',
    'clear-kill-switch',
    'freeze-scope',
    'unfreeze-scope',
    'plane',
    'schedule-plane',
  ]);
  const bridgeActions = new Set(['list', 'status', 'add', 'create', 'schedule', 'create-routine']);
  const forceLegacy = args.includes('--legacy-cron') || args.includes('--legacy');
  const forcePlane = args.includes('--schedule-plane') || planeActions.has(action);
  const plane = autonomySchedulePlaneForCli(root, args);
  const legacyFile = path.join(stateDir(root), 'cron-jobs.json');
  const planePresent = existsSync(plane.getStorageDir());
  const legacyPresent = existsSync(legacyFile);
  const preferPlane = !forceLegacy && (
    forcePlane
    || (planePresent && legacyPresent)
    || (planePresent && !legacyPresent)
  );

  if (!preferPlane && !forcePlane) {
    return runRunnableCollection(root, 'cron-jobs', args, 'job');
  }

  if (preferPlane && bridgeActions.has(action) && !planeActions.has(action)) {
    if (action === 'list' || action === 'status') {
      const snapshot = plane.snapshot();
      return render(args, 'Zavorth Autonomy Schedule Plane', [
        `source: autonomy-schedule-plane (preferred over legacy .zavorth/cron-jobs.json)`,
        `routines: ${snapshot.summary.total}`,
        `enabled: ${snapshot.summary.enabled}`,
        `due: ${snapshot.summary.due}`,
        `kill-switch: ${snapshot.killSwitchActive ? 'ACTIVE' : 'off'}`,
        `task-plane-backed: ${snapshot.safety.taskPlaneBacked}`,
        `legacy-cron-jobs-present: ${legacyPresent}`,
        ...snapshot.routines.slice(0, 20).map((routine) => (
          `- ${routine.id} | ${routine.enabled ? 'enabled' : 'disabled'} | next ${routine.nextRunAt || 'none'} | ${routine.taskDescription.slice(0, 80)}`
        )),
      ], {
        ...(snapshot as unknown as JsonObject),
        preferredSource: 'autonomy-schedule-plane',
        legacyPresent,
      });
    }
    if (action === 'add' || action === 'create' || action === 'schedule') {
      const result = plane.createRoutine({
        name: readFlag(args, 'name') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') || undefined,
        schedule: readFlag(args, 'schedule') || readFlag(args, 'cron') || readFlag(args, 'every-ms') || '60000',
        scheduleType: readFlag(args, 'schedule-type') as 'cron' | 'interval' | 'once' | 'natural_language' | undefined,
        intervalMs: readNumberFlag(args, 'every-ms') || readNumberFlag(args, 'interval-ms') || undefined,
        taskDescription: readFlag(args, 'task') || readFlag(args, 'command') || readFlag(args, 'cmd') || readFlag(args, 'description') || 'Scheduled autonomy routine',
        channel: readFlag(args, 'channel') || undefined,
        riskLevel: readFlag(args, 'risk') as 'low' | 'medium' | 'high' | 'critical' | undefined,
        scopeTags: splitList(readFlag(args, 'scope') || ''),
        actor: 'cli:cron',
        enabled: !args.includes('--disabled'),
      });
      return render(args, 'Zavorth Autonomy Schedule Plane', [
        'source: autonomy-schedule-plane (list/create bridged from default cron path)',
        result.summary,
        result.routine ? `id: ${result.routine.id}` : 'id: none',
        result.routine ? `next: ${result.routine.nextRunAt || 'none'}` : 'next: none',
        result.receipt ? `receipt: ${result.receipt.receiptId}` : 'receipt: none',
      ], result as unknown as JsonObject);
    }
  }

  if (action === 'plane' || action === 'schedule-plane' || action === 'routines') {
    const snapshot = plane.snapshot();
    return render(args, 'Zavorth Autonomy Schedule Plane', [
      `routines: ${snapshot.summary.total}`,
      `enabled: ${snapshot.summary.enabled}`,
      `due: ${snapshot.summary.due}`,
      `kill-switch: ${snapshot.killSwitchActive ? 'ACTIVE' : 'off'}`,
      `task-plane-backed: ${snapshot.safety.taskPlaneBacked}`,
      ...snapshot.routines.slice(0, 20).map((routine) => (
        `- ${routine.id} | ${routine.enabled ? 'enabled' : 'disabled'} | next ${routine.nextRunAt || 'none'} | ${routine.taskDescription.slice(0, 80)}`
      )),
    ], snapshot as unknown as JsonObject);
  }
  if (action === 'create-routine') {
    const result = plane.createRoutine({
      name: readFlag(args, 'name') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') || undefined,
      schedule: readFlag(args, 'schedule') || readFlag(args, 'cron') || readFlag(args, 'every-ms') || '60000',
      scheduleType: readFlag(args, 'schedule-type') as 'cron' | 'interval' | 'once' | 'natural_language' | undefined,
      intervalMs: readNumberFlag(args, 'every-ms') || readNumberFlag(args, 'interval-ms') || undefined,
      taskDescription: readFlag(args, 'task') || readFlag(args, 'command') || readFlag(args, 'cmd') || readFlag(args, 'description') || 'Scheduled autonomy routine',
      channel: readFlag(args, 'channel') || undefined,
      riskLevel: readFlag(args, 'risk') as 'low' | 'medium' | 'high' | 'critical' | undefined,
      scopeTags: splitList(readFlag(args, 'scope') || ''),
      actor: 'cli:cron',
      enabled: !args.includes('--disabled'),
    });
    return render(args, 'Zavorth Autonomy Schedule Plane', [
      result.summary,
      result.routine ? `id: ${result.routine.id}` : 'id: none',
      result.routine ? `next: ${result.routine.nextRunAt || 'none'}` : 'next: none',
      result.receipt ? `receipt: ${result.receipt.receiptId}` : 'receipt: none',
    ], result as unknown as JsonObject);
  }
  if (action === 'enable-routine' || action === 'disable-routine') {
    const id = args[1] || readFlag(args, 'id') || '';
    const result = action === 'enable-routine'
      ? plane.enableRoutine({ routineId: id, actor: 'cli:cron' })
      : plane.disableRoutine({ routineId: id, actor: 'cli:cron' });
    return render(args, 'Zavorth Autonomy Schedule Plane', [
      result.summary,
      result.receipt ? `receipt: ${result.receipt.receiptId}` : 'receipt: none',
    ], result as unknown as JsonObject);
  }
  if (action === 'run-now') {
    const id = args[1] || readFlag(args, 'id') || '';
    const result = plane.runNow({ routineId: id, actor: 'cli:cron' });
    return render(args, 'Zavorth Autonomy Schedule Plane', [
      result.summary,
      result.task ? `task-plane: ${result.task.id}` : 'task-plane: none',
      result.routine ? `next: ${result.routine.nextRunAt || 'none'}` : 'next: none',
      result.receipt ? `receipt: ${result.receipt.receiptId}` : 'receipt: none',
    ], result as unknown as JsonObject);
  }
  if (action === 'process-due') {
    const result = plane.processDue({
      actor: 'cli:cron',
      maxItems: readNumberFlag(args, 'limit') || 25,
      dryRun: args.includes('--dry-run') || args.includes('--preview'),
    });
    return render(args, 'Zavorth Autonomy Schedule Plane', [
      result.summary,
      `processed: ${result.processed}`,
      ...result.materialized.slice(0, 20).map((entry) => `- ${entry.routineId} -> ${entry.taskId || 'preview'}`),
      result.receipt ? `receipt: ${result.receipt.receiptId}` : 'receipt: none',
    ], result as unknown as JsonObject);
  }
  if (action === 'kill-switch') {
    const result = plane.activateKillSwitch('cli:cron');
    return render(args, 'Zavorth Autonomy Schedule Plane', [result.summary], result as unknown as JsonObject);
  }
  if (action === 'clear-kill-switch') {
    const result = plane.clearKillSwitch('cli:cron');
    return render(args, 'Zavorth Autonomy Schedule Plane', [result.summary], result as unknown as JsonObject);
  }
  if (action === 'freeze-scope') {
    const result = plane.freezeScope(args[1] || readFlag(args, 'scope') || '', 'cli:cron');
    return render(args, 'Zavorth Autonomy Schedule Plane', [result.summary], result as unknown as JsonObject);
  }
  if (action === 'unfreeze-scope') {
    const result = plane.unfreezeScope(args[1] || readFlag(args, 'scope') || '', 'cli:cron');
    return render(args, 'Zavorth Autonomy Schedule Plane', [result.summary], result as unknown as JsonObject);
  }
  return runRunnableCollection(root, 'cron-jobs', args, 'job');
}

export async function runSwarm(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'plan');
  const { SwarmScalePlaneService } = await import('../../../domain/execution/infrastructure/SwarmScalePlaneService.js');
  const stateFilePath = path.join(stateDir(root), 'swarm-scale-plane.json');
  const service = new SwarmScalePlaneService({ stateFilePath });
  if (action === 'cloud-pool' || action === 'cloud' || action === 'backends') {
    const { ZavorthCloudSandboxPoolService } = await import('../../../services/ZavorthCloudSandboxPoolService.js');
    const snapshot = new ZavorthCloudSandboxPoolService().buildSnapshot({
      preferredBackend: (readFlag(args, 'backend') || readFlag(args, 'execution-backend') || null) as ZavorthTerminalBackendId | null,
    });
    return render(args, 'Zavorth Swarm cloud pool', [
      `status: ${snapshot.status}`,
      `ready cloud backends: ${snapshot.summary.readyCloudBackends}/${snapshot.summary.totalPoolBackends}`,
      `preferred backend: ${snapshot.preferredBackend?.id || 'none'}`,
      `configure: ${snapshot.swarmIntegration.configureCommand}`,
      ...snapshot.backends.map((backend) =>
        `- ${backend.id}: ${backend.status} ${backend.liveReady ? 'ready' : 'not-ready'} ${backend.remoteTier}`),
    ], snapshot as unknown as JsonObject);
  }
  if (action === 'configure' || action === 'config' || action === 'reconfigure') {
    const runId = readFlag(args, 'run-id') || args[1] || '';
    if (!runId) return render(args, 'Zavorth Swarm configure', ['Missing --run-id for configure.'], { ok: false });
    const snapshot = service.configureRun({
      runId,
      sourceSurface: 'cli',
      actorId: readFlag(args, 'actor') || 'operator',
      reason: readFlag(args, 'reason') || null,
      persistState: !args.includes('--no-persist'),
      patch: {
        maxConcurrency: readNumberFlag(args, 'concurrency') || readNumberFlag(args, 'max-concurrency') || undefined,
        maxSteps: readNumberFlag(args, 'max-steps') || readNumberFlag(args, 'steps') || undefined,
        executionMode: (readFlag(args, 'execution-mode') || readFlag(args, 'mode') || undefined) as SwarmScaleExecutionMode,
        executionBackend: (readFlag(args, 'execution-backend') || readFlag(args, 'backend') || undefined) as SwarmScaleExecutionBackendId,
        cloudSandboxEnabled: readSwarmToggleFlag(args, 'cloud-sandbox') ?? readSwarmToggleFlag(args, 'cloud'),
        deviceNodeRouting: readSwarmToggleFlag(args, 'device-routing')
          ?? readSwarmToggleFlag(args, 'device-node-routing')
          ?? readSwarmToggleFlag(args, 'devices'),
        pauseReason: readFlag(args, 'pause-reason') || undefined,
      },
    });
    return render(args, 'Zavorth Swarm configure', renderSwarmLines(snapshot), snapshot);
  }
  if (action === 'resume') {
    const runId = readFlag(args, 'run-id') || args[1] || '';
    if (!runId) return render(args, 'Zavorth Swarm', ['Missing --run-id for resume.'], { ok: false });
    const snapshot = await service.resume({
      runId,
      stopAfterSteps: readNumberFlag(args, 'stop-after-steps') || undefined,
      persistState: !args.includes('--no-persist'),
    });
    return render(args, 'Zavorth Swarm resume', renderSwarmLines(snapshot), snapshot);
  }
  if (action === 'cancel') {
    const runId = readFlag(args, 'run-id') || args[1] || '';
    const cancelled = await cancelSwarmRun(stateFilePath, runId);
    return render(args, 'Zavorth Swarm cancel', [
      cancelled ? `Cancelled run: ${runId}` : `Run not found: ${runId || '<missing>'}`,
    ], { ok: cancelled, runId });
  }
  const objective = readFlag(args, 'objective')
    || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')
    || 'Plan a governed large task.';
  const snapshot = await service.launch({
    objective,
    desiredAgents: readNumberFlag(args, 'agents') || readNumberFlag(args, 'desired-agents') || (action === 'plan' ? 5 : 12),
    maxAgents: readNumberFlag(args, 'max-agents') || 4000,
    maxSteps: readNumberFlag(args, 'max-steps') || 4000,
    maxConcurrency: readNumberFlag(args, 'concurrency') || 30,
    stopAfterSteps: action === 'plan' ? 1 : readNumberFlag(args, 'stop-after-steps') || undefined,
    persistState: action !== 'plan' && !args.includes('--no-persist'),
    approvalId: readFlag(args, 'approval-id') || null,
    allowMutatingTools: args.includes('--allow-mutating-tools'),
    executionBackend: (readFlag(args, 'execution-backend') || readFlag(args, 'backend') || undefined) as SwarmScaleExecutionBackendId,
    cloudSandboxEnabled: readSwarmToggleFlag(args, 'cloud-sandbox') ?? readSwarmToggleFlag(args, 'cloud'),
    deviceNodeRouting: readSwarmToggleFlag(args, 'device-routing')
      ?? readSwarmToggleFlag(args, 'device-node-routing')
      ?? readSwarmToggleFlag(args, 'devices'),
  });
  return render(args, `Zavorth Swarm ${action === 'run' ? 'run' : 'plan'}`, renderSwarmLines(snapshot), snapshot);
}

function renderSwarmLines(snapshot: {
  runId: string;
  status: string;
  planner: { plannedAgents: number; requestedAgents: number; mode: string };
  workerPool: { maxConcurrency: number; actualMaxConcurrency: number; mode: string };
  ledger: { usedSteps: number; maxSteps: number };
  reducer: { conflictCount: number; confidence: number; synthesis: string };
  dynamicConfig?: {
    revision: number;
    sourceSurface: string;
    executionBackend: string;
    cloudSandboxEnabled: boolean;
    deviceNodeRouting: boolean;
    maxConcurrency: number;
    maxSteps: number;
  };
}): string[] {
  return [
    `run: ${snapshot.runId}`,
    `status: ${snapshot.status}`,
    `agents: ${snapshot.planner.plannedAgents}/${snapshot.planner.requestedAgents} (${snapshot.planner.mode})`,
    `workers: ${snapshot.workerPool.mode} concurrency=${snapshot.workerPool.actualMaxConcurrency || snapshot.workerPool.maxConcurrency}`,
    `ledger: ${snapshot.ledger.usedSteps}/${snapshot.ledger.maxSteps}`,
    snapshot.dynamicConfig
      ? `config: rev=${snapshot.dynamicConfig.revision} source=${snapshot.dynamicConfig.sourceSurface} backend=${snapshot.dynamicConfig.executionBackend} cloud=${snapshot.dynamicConfig.cloudSandboxEnabled ? 'on' : 'off'} devices=${snapshot.dynamicConfig.deviceNodeRouting ? 'on' : 'off'}`
      : 'config: legacy',
    `conflicts: ${snapshot.reducer.conflictCount}`,
    `confidence: ${snapshot.reducer.confidence}`,
    snapshot.reducer.synthesis ? `synthesis: ${snapshot.reducer.synthesis.slice(0, 240)}` : 'synthesis: pending',
  ];
}

function readSwarmToggleFlag(args: string[], name: string): boolean | undefined {
  const exact = `--${name}`;
  const prefix = `${exact}=`;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === exact) {
      const next = args[index + 1];
      if (!next || next.startsWith('--')) return true;
      return parseSwarmToggle(next);
    }
    if (arg.startsWith(prefix)) {
      return parseSwarmToggle(arg.slice(prefix.length));
    }
  }
  return undefined;
}

function parseSwarmToggle(value: string): boolean | undefined {
  const normalized = String(value || '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return undefined;
}

async function cancelSwarmRun(stateFilePath: string, runId: string): Promise<boolean> {
  const normalized = String(runId || '').trim();
  if (!normalized) return false;
  try {
    const parsed = JSON.parse(await fs.readFile(stateFilePath, 'utf8')) as { runs?: Array<Record<string, unknown>> };
    const runs = Array.isArray(parsed.runs) ? parsed.runs : [];
    const index = runs.findIndex((run) => String(run.runId || '') === normalized);
    if (index < 0) return false;
    const current = runs[index];
    runs[index] = {
      ...current,
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(stateFilePath), { recursive: true });
    await fs.writeFile(stateFilePath, `${JSON.stringify({ runs }, null, 2)}\n`, 'utf8');
    return true;
  } catch (error: unknown) {
    logger.warn('[Zavorth Cli Live Namespaces] filesystem operation failed', error);
    return false;
  }
}
