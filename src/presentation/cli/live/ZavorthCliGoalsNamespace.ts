import * as path from 'path';
import { GoalLoopService } from '../../../../src/domain/execution/application/services/GoalLoopService.js';
import { GoalLoopDaemonService } from '../../../../src/domain/execution/infrastructure/goal-loop/GoalLoopDaemonService.js';
import { GoalLoopWorkerService } from '../../../../src/domain/execution/application/services/GoalLoopWorkerService.js';
import { GoalPlaneService } from '../../../../src/domain/execution/application/services/GoalPlaneService.js';
import { TaskBoardPlaneService } from '../../../domain/execution/application/TaskBoardPlaneService.js';
import { TaskPlaneService } from '../../../../src/domain/execution/application/services/TaskPlaneService.js';
import { ZavorthHomePathService } from '../../../application/services/ZavorthHomePathService.js';
import { AgentRunService } from '../../../domain/execution/infrastructure/agent/AgentRunService.js';
import { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import {
  firstArg,
  readFlag,
  readNumberFlag,
  render,
  splitList,
} from '../ZavorthCliSharedHelpers.js';

type JsonObject = Record<string, unknown>;

export function taskPlaneServiceForCli(root: string, args: string[]): TaskPlaneService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  return new TaskPlaneService({
    storePath: path.join(home.resolvedPaths.runtimeDir, 'task-plane.json'),
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export function taskBoardServiceForCli(root: string, args: string[]): TaskBoardPlaneService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  return new TaskBoardPlaneService({
    storePath: path.join(home.resolvedPaths.runtimeDir, 'task-board.json'),
    taskPlane: taskPlaneServiceForCli(root, args),
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export function goalPlaneServiceForCli(root: string, args: string[]): GoalPlaneService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  return new GoalPlaneService({
    storePath: path.join(home.resolvedPaths.runtimeDir, 'goal-plane.json'),
    taskPlane: taskPlaneServiceForCli(root, args),
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export function goalLoopServiceForCli(root: string, args: string[]): GoalLoopService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  const taskPlane = taskPlaneServiceForCli(root, args);
  const goalPlane = new GoalPlaneService({
    storePath: path.join(home.resolvedPaths.runtimeDir, 'goal-plane.json'),
    taskPlane,
    stateDbPath: home.resolvedPaths.dbPath,
  });
  return new GoalLoopService({
    goalPlane,
    taskPlane,
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export function goalLoopWorkerServiceForCli(root: string, args: string[]): GoalLoopWorkerService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  const taskPlane = taskPlaneServiceForCli(root, args);
  const goalPlane = new GoalPlaneService({
    storePath: path.join(home.resolvedPaths.runtimeDir, 'goal-plane.json'),
    taskPlane,
    stateDbPath: home.resolvedPaths.dbPath,
  });
  const loop = new GoalLoopService({
    goalPlane,
    taskPlane,
    stateDbPath: home.resolvedPaths.dbPath,
  });
  const agentRunner = new AgentRunService({
    llmRuntime: args.includes('--live-llm')
      ? new LlmRuntimeService(readFlag(args, 'provider') || undefined)
      : null,
    defaultProviderLabel: args.includes('--live-llm') ? 'Zavorth configured LLM' : 'Zavorth Goal Loop Worker',
    defaultModelLabel: args.includes('--live-llm') ? 'configured-runtime' : 'policy-fallback',
  });
  return new GoalLoopWorkerService({
    goalPlane,
    taskPlane,
    loop,
    agentRunner,
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export function goalLoopDaemonServiceForCli(root: string, args: string[]): GoalLoopDaemonService {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  const taskPlane = taskPlaneServiceForCli(root, args);
  const worker = goalLoopWorkerServiceForCli(root, args);
  return new GoalLoopDaemonService({
    worker,
    taskPlane,
    stateDbPath: home.resolvedPaths.dbPath,
  });
}

export async function runGoals(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'status');
  const service = goalPlaneServiceForCli(root, args);
  if (['status', 'list', 'ls'].includes(action)) {
    const snapshot = service.snapshot();
    return render(args, 'Zavorth Goal Plane', [
      `active: ${snapshot.summary.active}`,
      `paused: ${snapshot.summary.paused}`,
      `done: ${snapshot.summary.done}`,
      ...snapshot.goals.slice(-12).map((goal) => `- ${goal.id} | ${goal.status} | ${goal.objective}`),
    ], snapshot as unknown as JsonObject);
  }
  if (['pause', 'resume', 'done', 'cancel', 'cancelled'].includes(action)) {
    const id = args[1] || readFlag(args, 'id') || '';
    const next = action === 'resume' ? 'active' : action === 'done' ? 'done' : action === 'pause' ? 'paused' : 'cancelled';
    const goal = service.transition(id, next, 'operator', readFlag(args, 'reason') || undefined);
    return render(args, 'Zavorth Goal Plane', goal
      ? [`${goal.id}: ${goal.status}`]
      : [`No goal found for id: ${id || '<missing>'}`], { goal });
  }
  if (action === 'tick' || action === 'turn') {
    const id = args[1] || readFlag(args, 'id') || '';
    const goal = service.recordTurn(id, 'operator', readFlag(args, 'detail') || undefined);
    return render(args, 'Zavorth Goal Plane', goal
      ? [`${goal.id}: turn ${goal.turnsUsed}/${goal.maxTurns}`, `status: ${goal.status}`]
      : [`No active goal found for id: ${id || '<missing>'}`], { goal });
  }
  if (['loop', 'judge', 'step', 'continue'].includes(action)) {
    const id = args[1] || readFlag(args, 'id') || readFlag(args, 'goal-id') || '';
    const loop = goalLoopServiceForCli(root, args);
    const snapshot = await loop.evaluate({
      goalId: id,
      turnSummary: readFlag(args, 'summary') || readFlag(args, 'detail') || readFlag(args, 'result') || null,
      lastAssistantText: readFlag(args, 'last') || readFlag(args, 'last-assistant') || null,
      userIntervened: args.includes('--user-intervened'),
      force: args.includes('--force'),
      actor: 'operator',
      sourceSurface: 'cli:goals',
    });
    return render(args, 'Zavorth Goal Loop', [
      `goal: ${snapshot.goal?.id || id || '<missing>'}`,
      `verdict: ${snapshot.verdict.status}`,
      `judge: ${snapshot.verdict.judge}`,
      `reason: ${snapshot.verdict.reason}`,
      snapshot.continuationTask ? `queued: ${snapshot.continuationTask.id}` : 'queued: none',
      snapshot.receipt ? `receipt: ${snapshot.receipt.id}` : 'receipt: none',
      'execution: not started automatically',
    ], snapshot as unknown as JsonObject);
  }
  if (['worker', 'work', 'run-worker', 'drain'].includes(action)) {
    const worker = goalLoopWorkerServiceForCli(root, args);
    const taskArg = args[1] && !args[1].startsWith('--') ? args[1] : null;
    const snapshot = await worker.drain({
      taskId: readFlag(args, 'task-id') || readFlag(args, 'id') || taskArg,
      workerId: readFlag(args, 'worker-id') || 'cli-goal-loop-worker',
      leaseMs: readNumberFlag(args, 'lease-ms') || null,
      maxItems: readNumberFlag(args, 'max-items') || (action === 'drain' ? 5 : 1),
      dryRun: args.includes('--dry-run') || args.includes('--preview'),
    });
    return render(args, 'Zavorth Goal Loop Worker', [
      `worker: ${snapshot.workerId}`,
      `processed: ${snapshot.processed}/${snapshot.maxItems}`,
      ...snapshot.runs.slice(0, 8).map((run) => [
        `- task: ${run.task?.id || 'none'}`,
        `status: ${run.task?.status || 'idle'}`,
        `agent: ${run.agentRun?.status || 'not-run'}`,
        `verdict: ${run.loop?.verdict.status || 'not-judged'}`,
        run.loop?.continuationTask ? `next: ${run.loop.continuationTask.id}` : 'next: none',
      ].join(' | ')),
    ], snapshot as unknown as JsonObject);
  }
  if (['daemon', 'scheduler', 'background-loop'].includes(action)) {
    const daemon = goalLoopDaemonServiceForCli(root, args);
    const subcommand = args[1] && !args[1].startsWith('--') ? args[1] : 'status';
    const input = {
      daemonId: readFlag(args, 'daemon-id') || 'cli-goal-loop-daemon',
      intervalMs: readNumberFlag(args, 'interval-ms') || null,
      leaseMs: readNumberFlag(args, 'lease-ms') || null,
      staleAfterMs: readNumberFlag(args, 'stale-after-ms') || null,
      maxItems: readNumberFlag(args, 'max-items') || null,
      maxTicks: readNumberFlag(args, 'max-ticks') || null,
      stopWhenIdle: args.includes('--stop-when-idle'),
      dryRun: args.includes('--dry-run') || args.includes('--preview'),
    };
    const snapshot = subcommand === 'tick'
      ? await daemon.tick(input)
      : subcommand === 'run'
        ? await daemon.run({ ...input, maxTicks: input.maxTicks || 3 })
        : subcommand === 'start'
          ? daemon.start(input)
          : subcommand === 'stop'
            ? daemon.stop(input)
            : daemon.snapshot(input);
    return render(args, 'Zavorth Goal Loop Daemon', [
      `daemon: ${snapshot.daemonId}`,
      `status: ${snapshot.status}`,
      `pending: ${snapshot.pendingContinuations}`,
      `running: ${snapshot.runningContinuations}`,
      `heartbeat: ${snapshot.lastHeartbeatAt || 'none'}`,
      `last run: ${snapshot.lastRunAt || 'none'}`,
      `backoff: ${snapshot.backoffMs}ms`,
      `stale recovered: ${snapshot.staleRecovered}`,
      snapshot.receipt ? `receipt: ${snapshot.receipt.id}` : 'receipt: none',
    ], snapshot as unknown as JsonObject);
  }
  const objective = readFlag(args, 'objective')
    || (action === 'create' || action === 'start'
      ? args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')
      : args.filter((arg) => !arg.startsWith('--')).join(' '));
  if (!objective) {
    return render(args, 'Zavorth Goal Plane', [
      'Use: zavorth go "<objective>"',
      'Status: zavorth goals status',
    ], { ok: false });
  }
  const goal = service.createGoal({
    objective,
    sessionId: readFlag(args, 'session-id') || null,
    profileId: readFlag(args, 'profile') || readFlag(args, 'profile-id') || null,
    maxTurns: readNumberFlag(args, 'max-turns') || 12,
    actor: 'operator',
  });
  return render(args, 'Zavorth Goal Plane', [
    `created: ${goal.id}`,
    `status: ${goal.status}`,
    `task-plane: ${goal.taskPlaneItemId || 'not linked'}`,
    `turns: ${goal.turnsUsed}/${goal.maxTurns}`,
  ], { goal });
}

export async function runTaskBoard(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'status');
  const service = taskBoardServiceForCli(root, args);
  if (['status', 'list', 'ls'].includes(action)) {
    const snapshot = service.snapshot();
    return render(args, 'Zavorth TaskBoard', [
      `boards: ${snapshot.summary.boards}`,
      `tasks: ${snapshot.summary.tasks}`,
      `ready: ${snapshot.summary.ready}`,
      `running: ${snapshot.summary.running}`,
      `review: ${snapshot.summary.review}`,
      `blocked: ${snapshot.summary.blocked}`,
    ], snapshot as unknown as JsonObject);
  }
  if (action === 'create-board' || action === 'new') {
    const board = service.createBoard(readFlag(args, 'title') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') || 'Daily work');
    return render(args, 'Zavorth TaskBoard', [`created board: ${board.id}`, `title: ${board.title}`], { board });
  }
  if (action === 'note') {
    const note = readFlag(args, 'text') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ');
    const board = service.addBlackboardNote({
      boardId: readFlag(args, 'board-id') || null,
      text: note,
      actor: 'operator',
    });
    return render(args, 'Zavorth TaskBoard', [`blackboard updated: ${board.id}`, `notes: ${board.blackboard.length}`], { board });
  }
  if (action === 'decompose' || action === 'split') {
    const objective = readFlag(args, 'objective') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ');
    if (!objective) return render(args, 'Zavorth TaskBoard', ['Missing objective for decompose.'], { ok: false });
    const parts = splitList(readFlag(args, 'parts') || '').filter(Boolean);
    const tasks = service.decompose({
      boardId: readFlag(args, 'board-id') || null,
      objective,
      parts: parts.length ? parts : null,
      includeReview: !args.includes('--no-review'),
      actor: 'operator',
    });
    return render(args, 'Zavorth TaskBoard', [
      `created tasks: ${tasks.length}`,
      ...tasks.map((task) => `- ${task.id} | ${String(task.payload.role || 'worker')} | ${task.title}`),
    ], { tasks });
  }
  const title = readFlag(args, 'title')
    || (['triage', 'add', 'card'].includes(action)
      ? args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')
      : args.filter((arg) => !arg.startsWith('--')).join(' '));
  if (!title) {
    return render(args, 'Zavorth TaskBoard', [
      'Use: zavorth taskboard triage "<task>"',
      'Or: zavorth taskboard decompose "<objective>"',
    ], { ok: false });
  }
  const task = service.triage({
    boardId: readFlag(args, 'board-id') || null,
    title,
    body: readFlag(args, 'body') || null,
    actor: 'operator',
  });
  return render(args, 'Zavorth TaskBoard', [
    `created card: ${task.id}`,
    `lane: ${String(task.payload.lane || 'backlog')}`,
    `status: ${task.status}`,
  ], { task });
}
