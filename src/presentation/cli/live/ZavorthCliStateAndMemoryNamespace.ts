import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ZavorthHomePathService } from '../../../application/services/ZavorthHomePathService.js';
import { ZavorthOperationalStateDbService } from '../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js';
import { ZavorthXaiRuntimeService } from '../../../domain/infrastructure/application/ZavorthXaiRuntimeService.js';
import { ZavorthActionGateway } from '../../../domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import {
  SessionContinuumService,
  resolveSessionContinuumStorePath,
} from '../../../domain/sessions/application/SessionContinuumService.js';
import { ProspectiveIntentionStore } from '../../../domain/memory/infrastructure/persistence/ProspectiveIntentionStore.js';
import {
  firstArg,
  readFlag,
  readNumberFlag,
  render,
} from '../ZavorthCliSharedHelpers.js';

type JsonObject = Record<string, unknown>;

export function stateDbForHome(home: ReturnType<ZavorthHomePathService['resolveSnapshot']>): ZavorthOperationalStateDbService {
  return new ZavorthOperationalStateDbService({ dbPath: home.resolvedPaths.dbPath });
}

export async function runState(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const home = new ZavorthHomePathService({
    projectRoot: root,
    explicitHome: readFlag(args, 'home') || null,
    env: process.env,
  }).resolveSnapshot();
  const stateDb = stateDbForHome(home);
  const snapshot = stateDb.snapshot();
  stateDb.close();
  return render(args, 'Zavorth Operational StateDB', [
    `db: ${snapshot.dbPath}`,
    `journal: ${snapshot.journalMode}`,
    `fts: ${snapshot.ftsAvailable ? 'enabled' : 'fallback'}`,
    `sessions: ${snapshot.counts.sessions}`,
    `messages: ${snapshot.counts.messages}`,
    `tasks: ${snapshot.counts.tasks}`,
    `goals: ${snapshot.counts.goals}`,
    `boards: ${snapshot.counts.boards}`,
    `events: ${snapshot.counts.events}`,
  ], snapshot as unknown as JsonObject);
}

export async function runXai(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'doctor');
  const service = new ZavorthXaiRuntimeService({ env: process.env });
  if (action === 'doctor' || action === 'status') {
    const snapshot = args.includes('--live') ? await service.liveDoctor() : service.doctor();
    return render(args, 'Zavorth xAI provider', [
      `configured: ${snapshot.configured ? 'yes' : 'no'}`,
      `model: ${snapshot.model}`,
      `auth: ${snapshot.authMode}`,
      `native search: ${snapshot.capabilities.nativeSearch ? 'yes' : 'no'}`,
      args.includes('--live') ? `live ready: ${snapshot.liveReady ? 'yes' : 'no'}` : 'live check: skipped',
      snapshot.error ? `error: ${snapshot.error}` : '',
    ].filter(Boolean), snapshot as unknown as JsonObject);
  }
  if (action === 'search') {
    const query = readFlag(args, 'query') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ');
    const snapshot = await service.search({ query, live: args.includes('--live') });
    return render(args, 'Zavorth xAI native search', snapshot.lines, snapshot as unknown as JsonObject);
  }
  return render(args, 'Zavorth xAI provider', [
    'Supported: doctor, search',
  ], { ok: true });
}

export async function runMnemos(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'recall');
  const gateway = new ZavorthActionGateway({ root });
  if (action === 'unify' || action === 'unified' || action === 'index-all') {
    const { ZavorthMnemosUnifiedMemoryService } = await import('../../../domain/memory/application/ZavorthMnemosUnifiedMemoryService.js');
    const service = new ZavorthMnemosUnifiedMemoryService({ projectRoot: root });
    const snapshot = service.buildSnapshot({ apply: args.includes('--apply') || args.includes('--yes') });
    return render(args, 'Zavorth Mnemos unified memory', [
      `Status: ${snapshot.status}`,
      `Documents: ${snapshot.documentsIndexed}`,
      `Apply: ${snapshot.applyPerformed ? 'yes' : 'no'}`,
      `Output: ${snapshot.outputPath}`,
      ...snapshot.sources.map((source) => `${source.id}: ${source.documents} (${source.status})`),
    ], snapshot as unknown as JsonObject);
  }
  if (['recall', 'search', 'query'].includes(action)) {
    const query = readFlag(args, 'query') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') || 'recent workflow';
    const result = await gateway.run({
      operation: 'action.preview',
      actionId: 'memory.search',
      args: {
        query,
        limit: readNumberFlag(args, 'limit') || 8,
      },
      sourceSurface: 'cli:mnemos',
      actorId: 'operator',
    });
    return render(args, 'Zavorth Mnemos recall', result.lines, result);
  }
  if (['session-recall', 'session_recall', 'sessions', 'session-search'].includes(action)) {
    const query = readFlag(args, 'query')
      || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ');
    const result = await gateway.run({
      operation: 'action.preview',
      actionId: 'mnemos.session_recall',
      args: {
        query,
        sessionId: readFlag(args, 'session-id') || null,
        currentSessionId: readFlag(args, 'current-session-id') || null,
        aroundMessageId: readFlag(args, 'around-message-id') || null,
        limit: readNumberFlag(args, 'limit') || 8,
      },
      sourceSurface: 'cli:mnemos',
      actorId: 'operator',
    });
    return render(args, 'Zavorth Mnemos session recall', result.lines, result);
  }
  if (action === 'session-append') {
    const home = new ZavorthHomePathService({
      projectRoot: root,
      explicitHome: readFlag(args, 'home') || null,
      env: process.env,
    }).resolveSnapshot();
    const continuum = new SessionContinuumService({
      storePath: resolveSessionContinuumStorePath(home.resolvedPaths.runtimeDir),
      stateDbPath: home.resolvedPaths.dbPath,
    });
    const content = readFlag(args, 'text') || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ');
    if (!content) return render(args, 'Zavorth Mnemos session recall', ['Missing --text for session-append.'], { ok: false });
    const session = continuum.appendMessage({
      sessionId: readFlag(args, 'session-id') || null,
      title: readFlag(args, 'title') || null,
      role: readFlag(args, 'role') || 'user',
      content,
    });
    return render(args, 'Zavorth Mnemos session recall', [
      `session: ${session.id}`,
      `messages: ${session.messages.length}`,
      `store: ${continuum.getStorePath()}`,
    ], { session, storePath: continuum.getStorePath() });
  }
  if (action === 'forget') {
    const memoryId = readFlag(args, 'id') || args[1] || '';
    const result = await gateway.run({
      operation: args.includes('--apply') || args.includes('--yes') ? 'action.apply' : 'action.preview',
      actionId: 'memory.forget',
      args: { memoryId, id: memoryId },
      trustedOperatorConfirmation: args.includes('--apply') || args.includes('--yes'),
      approvalId: readFlag(args, 'approval-id') || null,
      sourceSurface: 'cli:mnemos',
      actorId: 'operator',
    });
    return render(args, 'Zavorth Mnemos forget', result.lines, result);
  }
  if (action === 'correct' || action === 'promote') {
    const { ZavorthNativeLearningLoopService } = await import('../../../domain/execution/application/ZavorthNativeLearningLoopService.js');
    const observation = readFlag(args, 'observation')
      || readFlag(args, 'text')
      || args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')
      || `${action} memory proposal`;
    const snapshot = await new ZavorthNativeLearningLoopService().buildSnapshot({
      observation,
      query: observation,
      workspace: root,
      sourceSurface: `cli:mnemos:${action}`,
      limit: readNumberFlag(args, 'limit') || 5,
    });
    const lines = [
      `proposal mode: ${action}`,
      `candidates: ${snapshot.summary.candidates}`,
      `approval required: ${snapshot.summary.requiresApproval}`,
      ...snapshot.candidates.slice(0, 5).map((candidate) => `- ${candidate.kind}: ${candidate.title} | ${candidate.state}`),
    ];
    return render(args, `Zavorth Mnemos ${action}`, lines, snapshot);
  }
  if (action === 'intention' || action === 'intentions') {
    const subcommand = args[1] || 'list';
    const store = new ProspectiveIntentionStore(readFlag(args, 'db') || undefined);
    try {
      if (subcommand === 'add') {
        const description = readFlag(args, 'text')
          || readFlag(args, 'description')
          || args.slice(2).filter((arg) => !arg.startsWith('--')).join(' ');
        if (!description.trim()) {
          return render(args, 'Zavorth Mnemos intention', ['Missing intention text. Usage: mnemos intention add "text" --at <ISO8601>|--event <name>|--context kw1,kw2'], { ok: false });
        }
        const at = readFlag(args, 'at');
        const eventName = readFlag(args, 'event');
        const contextKws = readFlag(args, 'context');
        const trigger = at
          ? { type: 'time' as const, timeThreshold: at }
          : eventName
            ? { type: 'event' as const, eventName }
            : { type: 'context' as const, contextKeywords: (contextKws || '').split(',').map((kw) => kw.trim()).filter(Boolean) };
        const intention = await store.createIntention({
          description,
          trigger,
          isIncognito: args.includes('--incognito'),
        });
        return render(args, 'Zavorth Mnemos intention', [
          `created: ${intention.id}`,
          `trigger: ${intention.trigger.type}`,
          `status: ${intention.status}`,
        ], intention);
      }
      if (subcommand === 'trigger') {
        const contextText = readFlag(args, 'context') || args.slice(2).filter((arg) => !arg.startsWith('--')).join(' ');
        const due = await store.getPendingTriggeredIntentions({
          currentTime: new Date(),
          events: [],
          contextText,
        });
        return render(args, 'Zavorth Mnemos intention trigger', [
          `due: ${due.length}`,
          ...due.map((intention) => `- ${intention.id}: ${intention.description}`),
        ], { due });
      }
      if (subcommand === 'complete' || subcommand === 'cancel') {
        const id = readFlag(args, 'id') || args[2] || '';
        if (!id) {
          return render(args, 'Zavorth Mnemos intention', [`Missing intention id for ${subcommand}.`], { ok: false });
        }
        const changed = subcommand === 'complete'
          ? await store.markCompleted(id)
          : await store.cancelIntention(id);
        return render(args, `Zavorth Mnemos intention ${subcommand}`, [
          changed ? `${subcommand}: applied (${id})` : `${subcommand}: intention not found or not pending (${id})`,
        ], { ok: changed, id });
      }
      if (subcommand === 'list') {
        const status = args.includes('--completed')
          ? 'completed' as const
          : args.includes('--cancelled')
            ? 'cancelled' as const
            : args.includes('--all')
              ? undefined
              : 'pending' as const;
        const intentions = await store.listIntentions({ status });
        return render(args, 'Zavorth Mnemos intentions', [
          `count: ${intentions.length}`,
          ...intentions.map((intention) => `- [${intention.status}] ${intention.id}: ${intention.description} (${intention.trigger.type})`),
        ], { intentions });
      }
      return render(args, 'Zavorth Mnemos intention', [
        'Subcommands: add, list, trigger, complete, cancel',
      ], { ok: true });
    } finally {
      store.close();
    }
  }
  return render(args, 'Zavorth Mnemos', [
    'Supported: recall, unify, forget, correct, promote, intention',
  ], { ok: true });
}

export async function runSecrets(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const envFiles = ['.env', '.env.local', path.join('.zavorth', 'secrets.env')].map((file) => path.join(root, file));
  const found: string[] = [];
  for (const file of envFiles) {
    if (!existsSync(file)) continue;
    const raw = await fs.readFile(file, 'utf8');
    for (const line of raw.split(/\r?\n/u)) {
      const match = line.match(/^([A-Z0-9_]+)\s*=/u);
      if (match) found.push(`${path.relative(root, file)}:${match[1]}=***`);
    }
  }
  return render(args, 'Zavorth secrets', found.length ? found : ['No local secret references found. Values are never printed.'], { secretRefs: found });
}
