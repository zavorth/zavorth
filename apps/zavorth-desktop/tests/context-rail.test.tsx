// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { ContextRail } from '../src/presentation/zones/rail/ContextRail';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { resetContextWindow } from '../src/core/context/ContextWindowStore';
import { ContextWindowSync } from '../src/core/context/ContextWindowSync';
import { connectorsStore } from '../src/core/context/ConnectorsStore';
import { $providers } from '../src/core/providers/ProvidersBus';
import type { ProviderRecord } from '../src/core/providers/ProviderContracts';
import {
  activeSessionIdStore,
  botSessionsStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import type { WorkspaceSession } from '../src/core/session/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION_ID = 'session-1';

type FakeClient = GatewayClient & {
  readonly usageCalls: Array<Record<string, unknown>>;
};

function report(): Record<string, unknown> {
  return {
    generatedAt: 1_700_000_000_000,
    model: 'model-1',
    provider: 'provider-1',
    systemPrompt: { chars: 12_000, projectContextChars: 4_000, nonProjectContextChars: 8_000 },
    currentTurn: { kind: 'user_request', promptChars: 900, runtimeContextChars: 120 },
    injectedWorkspaceFiles: [
      {
        name: 'AGENTS.md',
        path: 'C:/work/AGENTS.md',
        origin: { kind: 'agent-workspace' },
        missing: false,
        rawChars: 2_000,
        injectionStatus: 'verified',
        injectedChars: 1_900,
        truncated: false,
      },
    ],
    skills: { promptChars: 1_600, entries: [{ name: 'arquiteto', blockChars: 1_600 }] },
    tools: {
      listChars: 700,
      schemaChars: 5_400,
      entries: [{ name: 'read', source: 'zavorth', summaryChars: 100, schemaChars: 500 }],
    },
  };
}

function session(): WorkspaceSession {
  return {
    id: SESSION_ID,
    title: 'Session',
    isPinned: false,
    createdAt: 1,
    updatedAt: 1,
    messages: [
      {
        id: 'turn-1',
        role: 'assistant',
        content: 'done',
        timestamp: 1,
        tokenomics: {
          promptTokens: 24_400,
          reasoningTokens: 0,
          completionTokens: 0,
          costCents: 0,
          modelName: 'model-1',
        },
      },
    ],
    subagents: [],
    activeTasks: [],
  };
}

function client(contextWeight?: unknown): FakeClient {
  const usageCalls: Array<Record<string, unknown>> = [];
  const fake = {
    state: 'connected',
    usageCalls,
    getSessionsUsage: async (params: Record<string, unknown>) => {
      usageCalls.push(params);
      return {
        sessions: [
          {
            key: SESSION_ID,
            ...(contextWeight === undefined ? {} : { contextWeight }),
          },
        ],
      };
    },
    getMcpCatalog: async () => ({
      servers: [
        {
          id: 'browser',
          name: 'Browser',
          status: 'connected',
          transport: 'stdio',
          tools: [{ name: 'preview', description: 'Preview a file', inputSchema: {} }],
        },
      ],
    }),
  };
  return fake as unknown as FakeClient;
}

function renderRail(): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <ContextWindowSync />
        <ContextRail />
      </I18nProvider>,
    );
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }
  });
}

beforeEach(() => {
  resetContextWindow();
  setRendererGatewayClient(null);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  activeSessionIdStore.set(null);
  $providers.set({});
  connectorsStore.set({ status: 'idle', connectors: [], error: null });
});

afterEach(() => {
  resetContextWindow();
  setRendererGatewayClient(null);
  sessionsStore.set([]);
  botSessionsStore.set([]);
  activeSessionIdStore.set(null);
  $providers.set({});
  connectorsStore.set({ status: 'idle', connectors: [], error: null });
});

describe('ContextRail', () => {
  it('renders the measured breakdown instead of a placeholder', async () => {
    sessionsStore.set([session()]);
    activeSessionIdStore.set(SESSION_ID);
    $providers.set({
      'provider-1': {
        id: 'provider-1',
        name: 'Provider One',
        models: [{ id: 'model-1', name: 'Model One', contextLength: 200_000 }],
      },
    } as unknown as Record<string, ProviderRecord>);
    const fake = client(report());
    setRendererGatewayClient(fake);

    const view = renderRail();
    await settle();

    const text = view.container.textContent ?? '';
    expect(fake.usageCalls[0]).toMatchObject({
      key: SESSION_ID,
      includeContextWeight: true,
    });
    expect(text).toContain('Messages');
    expect(text).toContain('Project Files');
    expect(text).toContain('Skills');
    expect(text).toContain('12%');
    expect(text).toContain('20.1K');
    expect(text).toContain('475');
    expect(text).toContain('Browser');
    expect(text).toContain('1 tools');
    view.unmount();
  });

  it('expands a category to the entries behind it', async () => {
    sessionsStore.set([session()]);
    activeSessionIdStore.set(SESSION_ID);
    $providers.set({
      'provider-1': {
        id: 'provider-1',
        name: 'Provider One',
        models: [{ id: 'model-1', name: 'Model One', contextLength: 200_000 }],
      },
    } as unknown as Record<string, ProviderRecord>);
    setRendererGatewayClient(client(report()));

    const view = renderRail();
    await settle();

    const filesRow = Array.from(view.container.querySelectorAll('button')).find((button) =>
      (button.textContent ?? '').includes('Project Files'),
    );
    expect(filesRow).toBeDefined();
    act(() => {
      filesRow?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(view.container.textContent).toContain('AGENTS.md');
    view.unmount();
  });

  it('says the usage is unavailable when the Gateway holds no report', async () => {
    sessionsStore.set([session()]);
    activeSessionIdStore.set(SESSION_ID);
    setRendererGatewayClient(client(undefined));

    const view = renderRail();
    await settle();

    expect(view.container.textContent).toContain('Context usage unavailable');
    view.unmount();
  });
});
