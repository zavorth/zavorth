// @vitest-environment jsdom
/**
 * Codex View Component Unit Tests (Legacy Parity + Real Gateway Transport)
 */

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import {
  GatewayClientImpl,
  type CodexArtifactRecord,
  type CodexSourceRecord,
  type CodexWorkspaceSummary,
  type Transport,
} from '@zavorth/gateway-client-core';
import {
  $activeCodexId,
  $artifactsByCodex,
  $codexError,
  $codexRouteMode,
  $codices,
  $messagesByCodex,
  $sourcesByCodex,
  setCodexScopeMode,
} from '@/store/codex';
import { setRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { CodexCreateView } from './CodexCreateView';
import { CodexSourceTray } from './CodexSourceTray';
import { CodexStudioPanel } from './CodexStudioPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function renderWithI18n(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="en">{ui}</I18nProvider>);
  });
  return container;
}

function createStatefulCodexTransport(): {
  readonly transport: Transport;
  readonly workspaces: Map<string, CodexWorkspaceSummary>;
  readonly sources: Map<string, CodexSourceRecord[]>;
  readonly artifacts: Map<string, CodexArtifactRecord[]>;
} {
  const workspaces = new Map<string, CodexWorkspaceSummary>([
    [
      'codex-teste',
      {
        id: 'codex-teste',
        title: 'Test Codex',
        description: 'Grounded engineering notebook',
        scopeMode: 'strict_sources',
        tags: ['research'],
        sourceIds: ['src-1'],
        sourceCount: 1,
        artifactCount: 1,
        tone: 'executive',
        language: 'en',
        customInstructions: '',
        createdAt: '2026-11-24T00:00:00.000Z',
        updatedAt: '2026-11-24T00:00:00.000Z',
      },
    ],
  ]);

  const sources = new Map<string, CodexSourceRecord[]>([
    [
      'codex-teste',
      [
        {
          id: 'src-1',
          codexId: 'codex-teste',
          title: 'Doc_A.md',
          originalFilename: 'Doc_A.md',
          mimeType: 'text/markdown',
          byteSize: 42,
          sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          casStoragePath: 'cas/src-1',
          status: 'indexed',
          chunkCount: 10,
          wordCount: 7,
          totalTokens: 500,
          isActive: true,
          contentPreview: 'CAS SHA-256 stores immutable source blobs.',
          aiSummary: 'Summary of Doc_A.md',
          fullContent: 'CAS SHA-256 stores immutable source blobs.',
          createdAt: '2026-11-24T00:00:00.000Z',
          updatedAt: '2026-11-24T00:00:00.000Z',
        },
      ],
    ],
  ]);

  const artifacts = new Map<string, CodexArtifactRecord[]>([
    [
      'codex-teste',
      [
        {
          id: 'art-1',
          codexId: 'codex-teste',
          artifactType: 'audio_overview',
          title: 'Architecture Deep Dive',
          format: 'json',
          sourceEvidenceIds: ['src-1'],
          content: JSON.stringify({
            totalDurationSeconds: 180,
            waveformData: [0.3, 0.7, 0.5, 0.9],
            dialogue: [
              { speaker: 'Elena (Host)', time: '00:00', text: 'Grounded audio walkthrough.' },
            ],
          }),
          createdAt: '2026-11-24T00:00:00.000Z',
        },
      ],
    ],
  ]);

  const transport: Transport = {
    state: 'connected',
    connect: async () => {},
    disconnect: async () => {},
    notify: async () => {},
    on: () => () => {},
    onServerRequest: () => () => {},
    call: async <M extends string, P, R>(method: M, params: P): Promise<R> => {
      const p = (params ?? {}) as Record<string, unknown>;
      if (method === 'codex.create') {
        const ws: CodexWorkspaceSummary = {
          id: `codex-${workspaces.size + 1}`,
          title: String(p.title ?? 'Untitled'),
          description: String(p.description ?? ''),
          scopeMode:
            p.scopeMode === 'sources_and_agent_web' ? 'sources_and_agent_web' : 'strict_sources',
          tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
          sourceIds: [],
          sourceCount: 0,
          artifactCount: 0,
          tone: 'executive',
          language: 'en',
          customInstructions: '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        workspaces.set(ws.id, ws);
        sources.set(ws.id, []);
        artifacts.set(ws.id, []);
        return { codex: ws } as R;
      }
      if (method === 'codex.update') {
        const codexId = String(p.codexId ?? '');
        const existing = workspaces.get(codexId);
        if (!existing) throw new Error(`Codex not found: ${codexId}`);
        const updated: CodexWorkspaceSummary = {
          ...existing,
          ...(typeof p.scopeMode === 'string'
            ? { scopeMode: p.scopeMode as CodexWorkspaceSummary['scopeMode'] }
            : {}),
          updatedAt: new Date().toISOString(),
        };
        workspaces.set(codexId, updated);
        return { codex: updated } as R;
      }
      if (method === 'codex.get') {
        const codexId = String(p.codexId ?? '');
        const codex = workspaces.get(codexId);
        if (!codex) throw new Error(`Codex not found: ${codexId}`);
        return {
          codex,
          sources: sources.get(codexId) ?? [],
          artifacts: artifacts.get(codexId) ?? [],
          messages: [],
        } as R;
      }
      throw new Error(`Unexpected RPC method: ${method}`);
    },
  };

  return { transport, workspaces, sources, artifacts };
}

describe('Codex Desktop Surfaces & Interactions (Parity)', () => {
  let state: ReturnType<typeof createStatefulCodexTransport>;

  beforeEach(() => {
    state = createStatefulCodexTransport();
    setRendererGatewayClient(new GatewayClientImpl(state.transport));
    $codices.set(Array.from(state.workspaces.values()));
    $activeCodexId.set('codex-teste');
    $codexRouteMode.set('detail');
    $codexError.set(null);
    $sourcesByCodex.set({
      'codex-teste': (state.sources.get('codex-teste') ?? []).map((s) => ({ ...s })),
    });
    $artifactsByCodex.set({
      'codex-teste': [
        {
          id: 'art-1',
          codexId: 'codex-teste',
          artifactType: 'audio_overview',
          title: 'Architecture Deep Dive',
          format: 'json',
          content: state.artifacts.get('codex-teste')?.[0]?.content ?? '',
          createdAt: '2026-11-24T00:00:00.000Z',
        },
      ],
    });
    $messagesByCodex.set({});
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    while (roots.length > 0) {
      const root = roots.pop();
      act(() => root?.unmount());
    }
    document.body.innerHTML = '';
  });

  it('renders CodexCreateView with title input and intent cards and creates via Gateway', async () => {
    let createdId = '';
    const container = renderWithI18n(
      <CodexCreateView
        onCreated={(id) => {
          createdId = id;
        }}
      />,
    );

    expect(container.textContent).toContain(EN_MESSAGES['codex.create.heading']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.create.intent.research.title']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.create.intent.engineering.title']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.create.intent.audio.title']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.create.intent.strategy.title']);

    const input = container.querySelector<HTMLInputElement>(
      `input[placeholder="${EN_MESSAGES['codex.create.placeholder']}"]`,
    );
    expect(input).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'My New Project');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const submitBtn = container.querySelector<HTMLButtonElement>(
      `button[title="${EN_MESSAGES['codex.create.submitTitle']}"]`,
    );
    expect(submitBtn).not.toBeNull();

    await act(async () => {
      submitBtn?.click();
      await Promise.resolve();
    });

    expect(createdId).toContain('codex-');
    expect($codices.get().some((c) => c.title === 'My New Project')).toBe(true);
  });

  it('renders CodexSourceTray cleanly with active grounding summary', () => {
    const sampleSources = $sourcesByCodex.get()['codex-teste'] ?? [];
    const container = renderWithI18n(
      <CodexSourceTray codexId="codex-teste" sources={sampleSources} onOpenAddSource={() => {}} />,
    );

    expect(container.textContent).toContain(EN_MESSAGES['codex.tray.title']);
    expect(container.textContent).toContain('Doc_A.md');
    expect(container.textContent).toContain('1 of 1 active for grounding');
  });

  it('renders CodexStudioPanel with creation cards and synthesized artifacts', () => {
    const artifacts = $artifactsByCodex.get()['codex-teste'] ?? [];
    const sources = $sourcesByCodex.get()['codex-teste'] ?? [];

    const container = renderWithI18n(
      <CodexStudioPanel codexId="codex-teste" artifacts={artifacts} sources={sources} />,
    );

    expect(container.textContent).toContain(EN_MESSAGES['codex.studio.synthesizedHeading']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.studio.audioOverview']);
    expect(container.textContent).toContain(EN_MESSAGES['codex.studio.slideDeck']);
    expect(container.textContent).toContain('Architecture Deep Dive');
  });

  it('toggles scope mode between strict sources and agent web via Gateway', async () => {
    await setCodexScopeMode('codex-teste', 'sources_and_agent_web');
    let current = $codices.get().find((c) => c.id === 'codex-teste');
    expect(current?.scopeMode).toBe('sources_and_agent_web');

    await setCodexScopeMode('codex-teste', 'strict_sources');
    current = $codices.get().find((c) => c.id === 'codex-teste');
    expect(current?.scopeMode).toBe('strict_sources');
  });
});
