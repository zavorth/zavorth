import * as fs from 'fs/promises';
import * as path from 'path';
import { ZavorthBackgroundTaskService } from '../../../domain/execution/application/ZavorthBackgroundTaskService.js';
import { ZavorthSchedulerTool } from '../../../domain/ecosystem/tools/ZavorthSchedulerTool.js';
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

/** One-line summary of a scheduler tool result, for CLI rendering. */
async function runSchedulerTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const raw = await ZavorthSchedulerTool.execute(args as never);
  return JSON.parse(raw) as Record<string, unknown>;
}

function renderToolResult(args: string[], title: string, parsed: Record<string, unknown>): { exitCode: number; output: string } {
  const lines: string[] = [];
  if (parsed.message && typeof parsed.message === 'string') {
    lines.push(parsed.message);
  }
  if (Array.isArray(parsed.jobs)) {
    lines.push(`total: ${parsed.jobs.length}`);
    for (const job of parsed.jobs.slice(0, 20) as Array<Record<string, unknown>>) {
      lines.push(`- ${String(job.id)} | ${String(job.intent_text || job.command || '')} | ${String(job.status)}`);
    }
  }
  if (Array.isArray(parsed.runs)) {
    lines.push(`runs: ${parsed.runs.length}`);
  }
  if (parsed.metrics && typeof parsed.metrics === 'object') {
    lines.push(`metrics: ${JSON.stringify(parsed.metrics)}`);
  }
  if (parsed.frozenScopes && Array.isArray(parsed.frozenScopes)) {
    lines.push(`frozen scopes: ${parsed.frozenScopes.join(', ') || 'none'}`);
  }
  return render(args, title, lines.length > 0 ? lines : [JSON.stringify(parsed)], parsed);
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
  // --legacy-cron keeps the JSON-collection escape hatch for operators; every
  // other path rides the unified engine through the same tool agents use.
  if (args.includes('--legacy-cron') || args.includes('--legacy')) {
    return runRunnableCollection(root, 'cron-jobs', args, 'job');
  }

  if (['list', 'status', 'routines', 'plane', 'schedule-plane'].includes(action)) {
    const parsed = await runSchedulerTool({ action: 'list' });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (['add', 'create', 'schedule', 'create-routine'].includes(action)) {
    const prompt = readFlag(args, 'task') || readFlag(args, 'command') || readFlag(args, 'cmd') || readFlag(args, 'description') || '';
    const schedule = readFlag(args, 'schedule') || readFlag(args, 'cron') || readFlag(args, 'every-ms') || '';
    if (!prompt || !schedule) {
      return render(args, 'Zavorth Scheduled Tasks (engine)', [
        'Use: zavorth cron add --task "<objective>" --schedule "<cron|interval|canonical>"',
        'Optional: --name, --risk (low|medium|high|critical), --scope tags, --channel delivery, --disabled',
      ], { ok: false });
    }
    const parsed = await runSchedulerTool({
      action: 'create',
      name: readFlag(args, 'name') || undefined,
      prompt,
      schedule,
      riskLevel: (readFlag(args, 'risk') || undefined) as 'low' | 'medium' | 'high' | 'critical' | undefined,
      scopeTags: splitList(readFlag(args, 'scope') || ''),
      deliver: readFlag(args, 'channel') || undefined,
      enabled: !args.includes('--disabled'),
    });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (action === 'enable-routine' || action === 'disable-routine') {
    const jobId = args[1] || readFlag(args, 'id') || '';
    if (!jobId) {
      return render(args, 'Zavorth Scheduled Tasks (engine)', ['Missing routine id.'], { ok: false });
    }
    const parsed = await runSchedulerTool({
      action: action === 'enable-routine' ? 'resume' : 'pause',
      jobId,
    });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (action === 'run-now') {
    const jobId = args[1] || readFlag(args, 'id') || '';
    if (!jobId) {
      return render(args, 'Zavorth Scheduled Tasks (engine)', ['Missing task id.'], { ok: false });
    }
    const parsed = await runSchedulerTool({ action: 'run_now', jobId, dryRun: args.includes('--dry-run') || args.includes('--preview') });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (action === 'process-due') {
    return render(args, 'Zavorth Scheduled Tasks (engine)', [
      'The unified engine dispatches due work on its own tick — there is no separate materialization step to run.',
      'Use: zavorth cron list   (see what is due)',
      'Use: zavorth cron run-now <id>   (dispatch one now)',
    ], { ok: true });
  }

  if (action === 'kill-switch' || action === 'clear-kill-switch') {
    const parsed = await runSchedulerTool({
      action: 'kill_switch',
      killSwitchValue: action === 'clear-kill-switch' ? 'clear' : undefined,
      reason: readFlag(args, 'reason') || undefined,
    });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (action === 'freeze-scope' || action === 'unfreeze-scope') {
    const scope = args[1] || readFlag(args, 'scope') || '';
    if (!scope) {
      return render(args, 'Zavorth Scheduled Tasks (engine)', ['Missing scope tag.'], { ok: false });
    }
    const parsed = await runSchedulerTool({
      action: action === 'freeze-scope' ? 'freeze_scope' : 'unfreeze_scope',
      scopeTag: scope,
    });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  if (action === 'import' || action === 'import-plane') {
    const sourcePath = readFlag(args, 'path') || readFlag(args, 'source') || '';
    if (!sourcePath) {
      return render(args, 'Zavorth Scheduled Tasks (engine)', [
        'Use: zavorth cron import --path <legacy-jobs.json | scheduler-store-dir | plane-dir>',
        'Legacy files are preserved on disk; the engine becomes the single motor.',
      ], { ok: false });
    }
    const parsed = await runSchedulerTool({ action: 'import', sourcePath });
    return renderToolResult(args, 'Zavorth Scheduled Tasks (engine)', parsed);
  }

  return runRunnableCollection(root, 'cron-jobs', args, 'job');
}
export async function runSwarm(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'plan');
  const { SwarmScalePlaneService } = await import('../../../domain/execution/infrastructure/SwarmScalePlaneService.js');
  const stateFilePath = path.join(stateDir(root), 'swarm-scale-plane.json');
  const service = new SwarmScalePlaneService({ stateFilePath });
  if (action === 'cloud-pool' || action === 'cloud' || action === 'backends') {
    const { ZavorthCloudSandboxPoolService } = await import('../../../domain/security/application/ZavorthCloudSandboxPoolService.js');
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
