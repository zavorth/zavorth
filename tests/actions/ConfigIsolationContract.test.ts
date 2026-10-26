import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthActionGateway } from '../../src/domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import {
  configIsolationSetHandler,
  configIsolationStatusHandler,
  isolationSetArgsSchema,
} from '../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersConfigIsolation.js';
import { resolveUserExecutionSandboxPreference, resolveUserIsolationPreference } from '../../src/domain/workspace/isolation/userIsolationPreference.ts.js';
import { resolveSpeculativeSandboxIsolation } from '../../src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopHelpers.js';
import type { UniversalAgentRun } from '../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeRun(metadata: Record<string, unknown> = {}): UniversalAgentRun {
  return {
    id: 'run-x',
    status: 'running',
    input: 'x',
    channel: 'cli',
    userId: 'u',
    traceId: 't',
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    metadata,
  } as unknown as UniversalAgentRun;
}

function makeInput(root: string, operation: 'action.preview' | 'action.apply' | 'action.status', args: Record<string, unknown>): Parameters<typeof configIsolationSetHandler>[0] {
  return {
    actionId: 'config.isolation.set',
    operation,
    args,
    root,
    actorId: 'test-operator',
    sourceSurface: 'conversation-test',
  } as never;
}

describe('isolationSetArgsSchema (canonical contract)', () => {
  it('accepts valid canonical pairs', () => {
    expect(isolationSetArgsSchema.safeParse({ scope: 'workspace', mode: 'worktree' }).success).toBe(true);
    expect(isolationSetArgsSchema.safeParse({ scope: 'execution', mode: 'container' }).success).toBe(true);
    expect(isolationSetArgsSchema.safeParse({ scope: 'execution', mode: 'microvm' }).success).toBe(true);
  });

  it('rejects free-form values — the LLM must translate, not the handler', () => {
    expect(isolationSetArgsSchema.safeParse({ scope: 'workspace', mode: 'usar o worktree' }).success).toBe(false);
    expect(isolationSetArgsSchema.safeParse({ scope: 'execution', mode: 'contenedor' }).success).toBe(false);
    expect(isolationSetArgsSchema.safeParse({ mode: 'worktree' }).success).toBe(false);
    expect(isolationSetArgsSchema.safeParse({ scope: 'unknown-scope', mode: 'worktree' }).success).toBe(false);
  });

  it('rejects cross-scope combinations', () => {
    expect(isolationSetArgsSchema.safeParse({ scope: 'workspace', mode: 'container' }).success).toBe(false);
    expect(isolationSetArgsSchema.safeParse({ scope: 'execution', mode: 'worktree' }).success).toBe(false);
  });
});

describe('configIsolationSetHandler (canonical args only)', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-iso-canonical-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('previews without writing anything', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.preview', { scope: 'workspace', mode: 'worktree' }));
    expect(outcome.status).toBe('preview');
    expect(resolveUserIsolationPreference(root).mode).toBeNull();
  });

  it('applies workspace worktree and persists for the runtime', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'workspace', mode: 'worktree' }));
    expect(outcome.status).toBe('applied');
    expect(outcome.receipt?.status).toBe('applied');
    expect(resolveUserIsolationPreference(root).mode).toBe('worktree');
  });

  it('applies execution container and the speculative resolver respects it', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'execution', mode: 'container' }));
    expect(outcome.status).toBe('applied');
    expect(resolveUserExecutionSandboxPreference(root).mode).toBe('container');
    expect(resolveSpeculativeSandboxIsolation(makeRun(), root)).toBe('container');
  });

  it('blocks free-form modes with actionable guidance instead of guessing', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'workspace', mode: 'usar el worktree por favor' }));
    expect(outcome.status).toBe('blocked');
    expect(outcome.lines.join(' ')).toContain('canonical');
    expect(resolveUserIsolationPreference(root).mode).toBeNull();
  });

  it('blocks cross-scope combinations with the correct hint', async () => {
    const outcome = await configIsolationSetHandler(makeInput(root, 'action.apply', { scope: 'workspace', mode: 'container' }));
    expect(outcome.status).toBe('blocked');
    expect(outcome.lines.join(' ')).toContain('scope "execution"');
  });
});

describe('configIsolationStatusHandler', () => {
  it('reports factory defaults when nothing was configured', async () => {
    const root = makeTempRoot('zavorth-iso-status-');
    try {
      const outcome = await configIsolationStatusHandler(makeInput(root, 'action.status', {}));
      expect(outcome.status).toBe('ok');
      expect(outcome.summary).toContain('factory defaults');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Action Gateway path (preview -> approval -> apply)', () => {
  let root: string;

  beforeEach(() => {
    root = makeTempRoot('zavorth-iso-gateway-');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('preview never writes; apply without operator confirmation never writes', async () => {
    const gateway = new ZavorthActionGateway({ root });
    const preview = await gateway.run({
      operation: 'action.preview',
      actionId: 'config.isolation.set',
      args: { scope: 'workspace', mode: 'worktree' },
      sourceSurface: 'conversation',
    });
    expect(preview.status).toBe('preview');
    expect(resolveUserIsolationPreference(root).mode).toBeNull();

    const withoutConfirmation = await gateway.run({
      operation: 'action.apply',
      actionId: 'config.isolation.set',
      args: { scope: 'workspace', mode: 'worktree' },
      sourceSurface: 'conversation',
    });
    expect(['approval_required', 'blocked', 'preview']).toContain(withoutConfirmation.status);
    expect(resolveUserIsolationPreference(root).mode).toBeNull();
  });

  it('apply with trusted operator confirmation persists the preference', async () => {
    const gateway = new ZavorthActionGateway({ root });
    const applied = await gateway.run({
      operation: 'action.apply',
      actionId: 'config.isolation.set',
      args: { scope: 'workspace', mode: 'worktree' },
      sourceSurface: 'conversation',
      actorId: 'operator',
      trustedOperatorConfirmation: true,
    });
    expect(applied.status).toBe('applied');
    expect(resolveUserIsolationPreference(root).mode).toBe('worktree');
  });

  it('exposes the canonical contract the LLM translates with: schema + semantic description', () => {
    const gateway = new ZavorthActionGateway({ root });
    const candidates = gateway.lookup({ query: 'config.isolation.set' });
    expect(candidates[0]?.actionId).toBe('config.isolation.set');

    const definition = gateway.listActions().find((action) => action.id === 'config.isolation.set');
    expect(definition).toBeDefined();
    const schemaScope = definition?.inputSchema.properties.scope as { enum?: string[] } | undefined;
    const schemaMode = definition?.inputSchema.properties.mode as { enum?: string[] } | undefined;
    expect(schemaScope?.enum).toEqual(['workspace', 'execution']);
    expect(schemaMode?.enum).toEqual(['copy', 'worktree', 'auto', 'local-copy', 'container', 'microvm']);
    const description = definition?.description ?? '';
    expect(description).toContain('Translate');
    expect(description).toContain('canonical enum');
    expect(description).toContain('Ask instead of guessing');
  });
});
