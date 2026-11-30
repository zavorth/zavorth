// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import {
  contextWindowStore,
  findSession,
  lastTurnPromptTokens,
  loadContextWindow,
  resetContextWindow,
} from '../src/core/context/ContextWindowStore';
import { $providers } from '../src/core/providers/ProvidersBus';
import type { ProviderRecord } from '../src/core/providers/ProviderContracts';
import {
  activeSessionIdStore,
  botSessionsStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import type { WorkspaceMessage, WorkspaceSession } from '../src/core/session/types';

const SESSION_ID = 'session-1';

type UsageRequest = Record<string, unknown>;

function message(promptTokens: number | undefined): WorkspaceMessage {
  return {
    id: `message-${String(promptTokens)}`,
    role: 'assistant',
    content: 'ok',
    timestamp: 1,
    ...(promptTokens === undefined
      ? {}
      : {
          tokenomics: {
            promptTokens,
            reasoningTokens: 0,
            completionTokens: 0,
            costCents: 0,
            modelName: 'model-1',
          },
        }),
  };
}

function session(id: string, messages: readonly WorkspaceMessage[] = []): WorkspaceSession {
  return {
    id,
    title: id,
    isPinned: false,
    createdAt: 1,
    updatedAt: 1,
    messages,
    subagents: [],
    activeTasks: [],
  };
}

function report(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    generatedAt: 1_700_000_000_000,
    model: 'model-1',
    provider: 'provider-1',
    systemPrompt: { chars: 12_000, projectContextChars: 4_000, nonProjectContextChars: 8_000 },
    currentTurn: { kind: 'user_request', promptChars: 900, runtimeContextChars: 120 },
    injectedWorkspaceFiles: [],
    skills: { promptChars: 0, entries: [] },
    tools: { listChars: 0, schemaChars: 0, entries: [] },
    ...overrides,
  };
}

function connectedClient(
  respond: (params: UsageRequest) => Promise<unknown>,
  calls: UsageRequest[] = [],
): GatewayClient {
  return {
    state: 'connected',
    getSessionsUsage: async (params: UsageRequest) => {
      calls.push(params);
      return respond(params);
    },
  } as unknown as GatewayClient;
}

beforeEach(() => {
  resetContextWindow();
  setRendererGatewayClient(null);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  activeSessionIdStore.set(SESSION_ID);
  $providers.set({});
});

afterEach(() => {
  resetContextWindow();
  setRendererGatewayClient(null);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  activeSessionIdStore.set(null);
  $providers.set({});
});

describe('lastTurnPromptTokens', () => {
  it('reads the newest completed turn and ignores turns that reported nothing', () => {
    const turns = [message(1_000), message(undefined), message(4_200), message(0)];

    expect(lastTurnPromptTokens(session(SESSION_ID, turns))).toBe(4_200);
    expect(lastTurnPromptTokens(session(SESSION_ID, [message(undefined)]))).toBeNull();
    expect(lastTurnPromptTokens(undefined)).toBeNull();
  });
});

describe('findSession', () => {
  it('prefers the workspace list and falls back to an agent session', () => {
    const workspace = session('shared');
    const bot = session('bot');

    expect(findSession([workspace], [bot], 'shared')).toBe(workspace);
    expect(findSession([workspace], [bot], 'bot')).toBe(bot);
    expect(findSession([workspace], [bot], 'missing')).toBeUndefined();
    expect(findSession([workspace], [bot], null)).toBeUndefined();
  });
});

describe('loadContextWindow', () => {
  it('stays unavailable without a connected Gateway', async () => {
    await loadContextWindow(SESSION_ID);

    expect(contextWindowStore.get()).toEqual({
      status: 'unavailable',
      breakdown: null,
      weight: null,
      error: null,
    });
  });

  it('asks the Gateway for the recorded report of one session', async () => {
    const calls: UsageRequest[] = [];
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: SESSION_ID, contextWeight: report() }] }), calls),
    );

    await loadContextWindow(SESSION_ID);

    expect(calls).toEqual([
      {
        key: SESSION_ID,
        range: 'all',
        groupBy: 'instance',
        limit: 1,
        includeContextWeight: true,
      },
    ]);
    expect(contextWindowStore.get().status).toBe('ready');
    expect(contextWindowStore.get().weight?.systemPromptChars).toBe(12_000);
  });

  it('matches a row that only carries the concrete session id', async () => {
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: 'family-key', sessionId: SESSION_ID, contextWeight: report() }] })),
    );

    await loadContextWindow(SESSION_ID);

    expect(contextWindowStore.get().status).toBe('ready');
  });

  it('reports unavailable when the row carries no readable report', async () => {
    setRendererGatewayClient(connectedClient(async () => ({ sessions: [{ key: SESSION_ID }] })));

    await loadContextWindow(SESSION_ID);

    expect(contextWindowStore.get()).toEqual({
      status: 'unavailable',
      breakdown: null,
      weight: null,
      error: null,
    });
  });

  it('reports failure with the Gateway message', async () => {
    setRendererGatewayClient(
      connectedClient(async () => {
        throw new Error('gateway refused');
      }),
    );

    await loadContextWindow(SESSION_ID);

    expect(contextWindowStore.get()).toEqual({
      status: 'failed',
      breakdown: null,
      weight: null,
      error: 'gateway refused',
    });
  });

  it('reuses a settled read until a reload is requested', async () => {
    const calls: UsageRequest[] = [];
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: SESSION_ID, contextWeight: report() }] }), calls),
    );

    await loadContextWindow(SESSION_ID);
    await loadContextWindow(SESSION_ID);
    expect(calls).toHaveLength(1);

    await loadContextWindow(SESSION_ID, { reload: true });
    expect(calls).toHaveLength(2);
  });

  it('discards a response that a newer read superseded', async () => {
    activeSessionIdStore.set('session-new');
    const resolvers: Array<(value: unknown) => void> = [];
    setRendererGatewayClient(
      connectedClient(
        (params) =>
          new Promise((resolve) => {
            void params;
            resolvers.push(resolve);
          }),
      ),
    );

    const first = loadContextWindow('session-old');
    const second = loadContextWindow('session-new');
    resolvers[1]({ sessions: [{ key: 'session-new', contextWeight: report() }] });
    await second;
    resolvers[0]({ sessions: [{ key: 'session-old', contextWeight: report({ model: 'stale-model' }) }] });
    await first;

    const snapshot = contextWindowStore.get();
    expect(snapshot.status).toBe('ready');
    expect(snapshot.weight?.model).toBe('model-1');
  });
});

describe('contextWindowStore', () => {
  it('joins the recorded report with the last turn and the model window', async () => {
    sessionsStore.set([session(SESSION_ID, [message(2_000), message(24_400)])]);
    activeSessionIdStore.set(SESSION_ID);
    $providers.set({
      'provider-1': {
        id: 'provider-1',
        name: 'Provider One',
        models: [{ id: 'model-1', name: 'Model One', contextLength: 200_000 }],
      },
    } as unknown as Record<string, ProviderRecord>);
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: SESSION_ID, contextWeight: report() }] })),
    );

    await loadContextWindow(SESSION_ID);
    const snapshot = contextWindowStore.get();

    expect(snapshot.breakdown?.usedTokens).toBe(24_400);
    expect(snapshot.breakdown?.contextLimitTokens).toBe(200_000);
    expect(snapshot.breakdown?.percentUsed).toBe(12);
  });

  it('never invents a window for a model the catalog does not know', async () => {
    sessionsStore.set([session(SESSION_ID, [message(24_400)])]);
    activeSessionIdStore.set(SESSION_ID);
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: SESSION_ID, contextWeight: report() }] })),
    );

    await loadContextWindow(SESSION_ID);
    const snapshot = contextWindowStore.get();

    expect(snapshot.breakdown?.contextLimitTokens).toBeNull();
    expect(snapshot.breakdown?.percentUsed).toBeNull();
    expect(snapshot.breakdown?.usedTokens).toBe(24_400);
  });

  it('keeps the report hidden while another session is foregrounded', async () => {
    setRendererGatewayClient(
      connectedClient(async () => ({ sessions: [{ key: SESSION_ID, contextWeight: report() }] })),
    );

    await loadContextWindow(SESSION_ID);
    sessionsStore.set([session('other-session')]);
    activeSessionIdStore.set('other-session');

    expect(contextWindowStore.get()).toEqual({
      status: 'idle',
      breakdown: null,
      weight: null,
      error: null,
    });
  });
});
