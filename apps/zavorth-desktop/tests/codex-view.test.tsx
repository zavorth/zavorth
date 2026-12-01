// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import {
  GatewayClientImpl,
  type CodexArtifactRecord,
  type CodexMessageRecord,
  type CodexSourceRecord,
  type CodexWorkspaceSummary,
  type Transport,
} from '@zavorth/gateway-client-core';
import {
  $activeCodexId,
  $artifactsByCodex,
  $codexActiveTab,
  $codexError,
  $codexModels,
  $codexRouteMode,
  $codices,
  $messagesByCodex,
  $sourcesByCodex,
  addSource,
  createCodex,
  sendCodexMessage,
  setCodexScopeMode,
  synthesizeArtifact,
} from '@/store/codex';
import { rightRailOpenStore, rightRailTabStore } from '@/core/shell/LayoutBus';
import { STUDIO_PANE_ID, closeStudio } from '@/store/studio';
import { setRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import {
  AddSourceDialog,
  CodexSettingsModal,
  CodexSourceViewerModal,
  CodexStudioPanel,
  CodexView,
} from '@/app/codex';
import {
  CodexDataTableViewer,
  CodexFlashcardsViewer,
  CodexQuizViewer,
} from '@/app/codex/CodexStudyArtifactViewers';
import {
  parseCodexFlashcards,
  parseCodexMarkdownTable,
  parseCodexQuiz,
} from '@/app/codex/codexArtifactContent';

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

function setFormValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

interface MockGatewayHarness {
  readonly client: GatewayClientImpl;
  readonly rpcLog: string[];
  setFailQuery(reason: string | null): void;
}

function createRealClientOverTransport(): MockGatewayHarness {
  const rpcLog: string[] = [];
  let failQueryReason: string | null = null;

  const workspaces = new Map<string, CodexWorkspaceSummary>();
  const sources = new Map<string, CodexSourceRecord[]>();
  const artifacts = new Map<string, CodexArtifactRecord[]>();
  const messages = new Map<string, CodexMessageRecord[]>();

  const transport: Transport = {
    state: 'connected',
    connect: async () => {},
    disconnect: async () => {},
    notify: async () => {},
    on: () => () => {},
    onServerRequest: () => () => {},
    call: async <M extends string, P, R>(method: M, params: P): Promise<R> => {
      rpcLog.push(method);
      const p = (params ?? {}) as Record<string, unknown>;

      switch (method) {
        case 'codex.list':
          return { codices: Array.from(workspaces.values()) } as R;

        case 'codex.models.list':
          return {
            models: [
              {
                id: 'sovereign-model-1',
                label: 'Sovereign Model 1',
                providerId: 'local',
                providerLabel: 'Local',
              },
            ],
          } as R;

        case 'codex.create': {
          const id = `codex-${workspaces.size + 1}`;
          const now = new Date().toISOString();
          const ws: CodexWorkspaceSummary = {
            id,
            title: String(p.title ?? 'Untitled'),
            description: String(p.description ?? ''),
            scopeMode:
              p.scopeMode === 'sources_and_agent_web' ? 'sources_and_agent_web' : 'strict_sources',
            tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
            sourceIds: [],
            sourceCount: 0,
            artifactCount: 0,
            tone: (p.tone as CodexWorkspaceSummary['tone']) ?? 'executive',
            language: (p.language as CodexWorkspaceSummary['language']) ?? 'en',
            customInstructions:
              typeof p.customInstructions === 'string' ? p.customInstructions : '',
            createdAt: now,
            updatedAt: now,
          };
          workspaces.set(id, ws);
          sources.set(id, []);
          artifacts.set(id, []);
          messages.set(id, []);
          return { codex: ws } as R;
        }

        case 'codex.get': {
          const codexId = String(p.codexId ?? '');
          const codex = workspaces.get(codexId);
          if (!codex) throw new Error(`Codex not found: ${codexId}`);
          return {
            codex,
            sources: sources.get(codexId) ?? [],
            artifacts: artifacts.get(codexId) ?? [],
            messages: messages.get(codexId) ?? [],
          } as R;
        }

        case 'codex.update': {
          const codexId = String(p.codexId ?? '');
          const existing = workspaces.get(codexId);
          if (!existing) throw new Error(`Codex not found: ${codexId}`);
          const updated: CodexWorkspaceSummary = {
            ...existing,
            ...(typeof p.title === 'string' ? { title: p.title } : {}),
            ...(typeof p.description === 'string' ? { description: p.description } : {}),
            ...(typeof p.scopeMode === 'string'
              ? { scopeMode: p.scopeMode as CodexWorkspaceSummary['scopeMode'] }
              : {}),
            ...(typeof p.tone === 'string'
              ? { tone: p.tone as CodexWorkspaceSummary['tone'] }
              : {}),
            ...(typeof p.language === 'string'
              ? { language: p.language as CodexWorkspaceSummary['language'] }
              : {}),
            ...(typeof p.customInstructions === 'string'
              ? { customInstructions: p.customInstructions }
              : {}),
            updatedAt: new Date().toISOString(),
          };
          workspaces.set(codexId, updated);
          return { codex: updated } as R;
        }

        case 'codex.delete': {
          const codexId = String(p.codexId ?? '');
          workspaces.delete(codexId);
          sources.delete(codexId);
          artifacts.delete(codexId);
          messages.delete(codexId);
          return { ok: true, codexId } as R;
        }

        case 'codex.sources.add': {
          const codexId = String(p.codexId ?? '');
          const content = String(p.content ?? '');
          const src: CodexSourceRecord = {
            id: `src-${(sources.get(codexId)?.length ?? 0) + 1}`,
            codexId,
            title: String(p.title ?? 'Source.md'),
            originalFilename: String(p.originalFilename ?? p.title ?? 'Source.md'),
            mimeType: String(p.mimeType ?? 'text/markdown'),
            byteSize: content.length,
            sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
            casStoragePath: 'cas/src',
            status: 'indexed',
            chunkCount: Math.max(1, Math.ceil(content.length / 80)),
            wordCount: Math.max(1, content.split(/\s+/).length),
            totalTokens: Math.max(1, Math.ceil(content.length / 4)),
            isActive: true,
            contentPreview: content.slice(0, 120),
            aiSummary: `Backend CAS summary for ${String(p.title ?? 'Source')}`,
            fullContent: content || '[binary uploaded bytes]',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          const list = [src, ...(sources.get(codexId) ?? [])];
          sources.set(codexId, list);
          const ws = workspaces.get(codexId);
          if (ws) workspaces.set(codexId, { ...ws, sourceCount: list.length });
          return { source: src } as R;
        }

        case 'codex.sources.get': {
          const sourceId = String(p.sourceId ?? '');
          for (const list of sources.values()) {
            const found = list.find((s) => s.id === sourceId);
            if (found) {
              return { source: found, fullText: found.fullContent ?? found.contentPreview } as R;
            }
          }
          throw new Error(`Source not found: ${sourceId}`);
        }

        case 'codex.sources.toggle': {
          const codexId = String(p.codexId ?? '');
          const sourceId = String(p.sourceId ?? '');
          const list = sources.get(codexId) ?? [];
          let active = true;
          sources.set(
            codexId,
            list.map((s) => {
              if (s.id !== sourceId) return s;
              active = typeof p.active === 'boolean' ? p.active : !s.isActive;
              return { ...s, isActive: active };
            }),
          );
          return { ok: true, sourceId, codexId, active } as R;
        }

        case 'codex.query': {
          if (failQueryReason) {
            throw new Error(failQueryReason);
          }
          const codexId = String(p.codexId ?? '');
          const query = String(p.query ?? '');
          const activeList = (sources.get(codexId) ?? []).filter((s) => s.isActive);
          const firstSource = activeList[0];
          const now = new Date().toISOString();
          const userMessage: CodexMessageRecord = {
            id: `msg-u-${Date.now()}`,
            codexId,
            role: 'user',
            content: query,
            citations: [],
            timestamp: now,
          };
          const assistantMessage: CodexMessageRecord = {
            id: `msg-a-${Date.now() + 1}`,
            codexId,
            role: 'assistant',
            content: `Backend MNEMOS verified synthesis for "${query}" using ${firstSource?.title ?? 'no source'}.`,
            citations: firstSource
              ? [
                  {
                    index: 1,
                    pill: `[1] ${firstSource.title}`,
                    sourceId: firstSource.id,
                    sourceTitle: firstSource.title,
                    quote: firstSource.contentPreview,
                    classification: 'supported',
                    entailmentScore: 0.94,
                  },
                ]
              : [],
            modelName: typeof p.modelName === 'string' ? p.modelName : 'sovereign-model-1',
            timestamp: now,
          };
          messages.set(codexId, [...(messages.get(codexId) ?? []), userMessage, assistantMessage]);
          return {
            codexId,
            scopeMode: workspaces.get(codexId)?.scopeMode ?? 'strict_sources',
            userMessage,
            assistantMessage,
            retrievalHitsCount: firstSource ? 1 : 0,
            webResultsCount: 0,
          } as R;
        }

        case 'codex.artifacts.synthesize': {
          const codexId = String(p.codexId ?? '');
          const artifactType = String(p.artifactType ?? 'report') as CodexArtifactRecord['artifactType'];
          const art: CodexArtifactRecord = {
            id: `art-${(artifacts.get(codexId)?.length ?? 0) + 1}`,
            codexId,
            artifactType,
            title:
              artifactType === 'slide_deck'
                ? 'Synthesized Deck'
                : artifactType === 'audio_overview'
                  ? 'Synthesized Podcast'
                  : 'Synthesized Artifact',
            format:
              artifactType === 'audio_overview'
                ? 'json'
                : artifactType === 'mind_map'
                  ? 'mermaid'
                  : 'markdown',
            sourceEvidenceIds: [],
            content:
              artifactType === 'slide_deck'
                ? '# Slide 1: Overview\n---\n# Slide 2: CAS Evidence'
                : artifactType === 'audio_overview'
                  ? JSON.stringify({
                      totalDurationSeconds: 120,
                      waveformData: [0.4, 0.8, 0.6],
                      turns: [{ speakerName: 'Elena', text: 'Grounded technical review.' }],
                    })
                  : artifactType === 'flashcards'
                    ? '### Card 1\n**Question:** What protects source integrity?\n\n**Answer:** SHA-256 content addressing.\n*Citation:* [#L4-L8]'
                    : artifactType === 'quiz'
                      ? '### Question 1\nWhich mechanism protects source integrity?\n\nA) SHA-256 content addressing\nB) Unverified guesses\nC) Anonymous state\nD) None of the above\n\n*Correct Answer: A — The source contract specifies SHA-256.*'
                      : artifactType === 'data_table'
                        ? '| Section | Evidence | Lines |\n| :--- | :--- | :--- |\n| CAS | SHA-256 addressing | L4-L8 |'
                        : '# Grounded Report',
            metadata:
              artifactType === 'slide_deck'
                ? { slideCount: 2 }
                : artifactType === 'flashcards'
                  ? { cardCount: 1 }
                  : artifactType === 'quiz'
                    ? { questionCount: 1 }
                    : artifactType === 'data_table'
                      ? { rowCount: 1 }
                      : { totalDurationSeconds: 120 },
            createdAt: new Date().toISOString(),
          };
          const list = [art, ...(artifacts.get(codexId) ?? [])];
          artifacts.set(codexId, list);
          const ws = workspaces.get(codexId);
          if (ws) workspaces.set(codexId, { ...ws, artifactCount: list.length });
          return { artifact: art } as R;
        }

        case 'codex.artifacts.get': {
          const artifactId = String(p.artifactId ?? '');
          for (const list of artifacts.values()) {
            const found = list.find((a) => a.id === artifactId);
            if (found) {
              return {
                artifact: found,
                ...(found.artifactType === 'audio_overview'
                  ? { audioBase64: 'UklGRiQAAABXQVZF', audioMimeType: 'audio/wav' }
                  : {}),
              } as R;
            }
          }
          throw new Error(`Artifact not found: ${artifactId}`);
        }

        default:
          throw new Error(`Unhandled RPC in test harness: ${method}`);
      }
    },
  };

  return {
    client: new GatewayClientImpl(transport),
    rpcLog,
    setFailQuery: (reason) => {
      failQueryReason = reason;
    },
  };
}

describe('Codex Grounded Intelligence Workspace (Gateway Wired)', () => {
  let harness: MockGatewayHarness;

  beforeEach(() => {
    harness = createRealClientOverTransport();
    setRendererGatewayClient(harness.client);
    $codices.set([]);
    $activeCodexId.set(null);
    $codexRouteMode.set('detail');
    $codexActiveTab.set('chat');
    $sourcesByCodex.set({});
    $artifactsByCodex.set({});
    $messagesByCodex.set({});
    $codexModels.set([]);
    $codexError.set(null);
    closeStudio();
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    while (roots.length > 0) {
      const root = roots.pop();
      act(() => root?.unmount());
    }
    document.body.innerHTML = '';
  });

  it('fails loudly without fake fallback answers when Gateway or LLM is offline', async () => {
    setRendererGatewayClient(null);

    await expect(sendCodexMessage('missing', 'What is CAS?')).rejects.toThrow(
      /Gateway client is not initialized/i,
    );
    expect($codexError.get()).toMatch(/Gateway client is not initialized/i);
    expect($messagesByCodex.get()['missing']).toBeUndefined();

    setRendererGatewayClient(harness.client);
    const created = await createCodex({ title: 'Offline Query Test' });
    await addSource(created.id, {
      title: 'Note.md',
      content: 'Authoritative CAS SHA-256 note.',
    });
    harness.setFailQuery('llm_unavailable: No enabled LLM provider');

    await expect(sendCodexMessage(created.id, 'Explain CAS')).rejects.toThrow(/llm_unavailable/i);
    expect($codexError.get()).toContain('llm_unavailable');
    expect(($messagesByCodex.get()[created.id] ?? []).length).toBe(0);
  });

  it('creates workspace, ingests source, inspects full CAS content, and queries via Gateway', async () => {
    const created = await createCodex('Gateway Parity Notebook', 'Technical specification');
    expect(harness.rpcLog).toContain('codex.create');

    await addSource(created.id, {
      title: 'Gateway_Contract.md',
      content: 'Control socket RPC authentication enforces challenge-nonce HMAC validation.',
    });
    expect(harness.rpcLog).toContain('codex.sources.add');

    const container = renderWithI18n(<CodexView />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toContain('Gateway Parity Notebook');
    expect(container.textContent).toContain('Gateway_Contract.md');

    // Execute grounded query through real store + client pipeline
    await act(async () => {
      await sendCodexMessage(created.id, 'How does RPC authentication work?');
    });

    const msgs = $messagesByCodex.get()[created.id] ?? [];
    expect(msgs.length).toBe(2);
    expect(msgs[1]?.content).toContain('Backend MNEMOS verified synthesis');
    expect(msgs[1]?.citations?.[0]?.classification).toBe('supported');
    expect(container.textContent).toContain('Backend MNEMOS verified synthesis');

    // Toggle scope mode via sidebar button
    const webButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(EN_MESSAGES['codex.sources.scopeWeb']),
    );
    expect(webButton).toBeDefined();
    await act(async () => {
      webButton?.click();
      await Promise.resolve();
    });
    expect($codices.get().find((c) => c.id === created.id)?.scopeMode).toBe(
      'sources_and_agent_web',
    );
    await setCodexScopeMode(created.id, 'strict_sources');
    expect($codices.get().find((c) => c.id === created.id)?.scopeMode).toBe('strict_sources');

    // Inspect source modal fetches full text via codex.sources.get
    const source = ($sourcesByCodex.get()[created.id] ?? [])[0]!;
    const viewerContainer = renderWithI18n(
      <CodexSourceViewerModal
        codexId={created.id}
        source={{ ...source, fullContent: undefined }}
        isOpen
        onClose={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(harness.rpcLog).toContain('codex.sources.get');
    expect(viewerContainer.textContent).toContain('challenge-nonce HMAC validation');
  });

  it('ingests sources, synthesizes artifacts, and opens Studio', async () => {
    const created = await createCodex({ title: 'Studio E2E' });

    const dialogContainer = renderWithI18n(
      <AddSourceDialog codexId={created.id} open onClose={() => {}} />,
    );
    const titleInput = dialogContainer.querySelector<HTMLInputElement>('input[type="text"]');
    const contentArea = dialogContainer.querySelector<HTMLTextAreaElement>('textarea');
    expect(titleInput).not.toBeNull();
    expect(contentArea).not.toBeNull();

    await act(async () => {
      if (titleInput) setFormValue(titleInput, 'Architecture.md');
      if (contentArea) setFormValue(contentArea, 'SHA-256 content addressing and AST chunking.');
    });

    const submitBtn = dialogContainer.querySelector<HTMLButtonElement>('button[type="submit"]');
    await act(async () => {
      submitBtn?.click();
      await Promise.resolve();
    });

    expect(($sourcesByCodex.get()[created.id] ?? []).some((s) => s.title === 'Architecture.md')).toBe(
      true,
    );

    const artifact = await synthesizeArtifact(created.id, 'slide_deck');
    expect(artifact?.artifactType).toBe('slide_deck');

    const studioContainer = renderWithI18n(
      <CodexStudioPanel
        codexId={created.id}
        artifacts={$artifactsByCodex.get()[created.id] ?? []}
        sources={$sourcesByCodex.get()[created.id] ?? []}
      />,
    );
    expect(studioContainer.textContent).toContain('Synthesized Deck');

    const openStudioBtn = studioContainer.querySelector<HTMLButtonElement>(
      `button[title="${EN_MESSAGES['codex.studio.openInStudio']}"]`,
    );
    await act(async () => {
      openStudioBtn?.click();
    });
    expect(rightRailTabStore.get()).toBe(STUDIO_PANE_ID);
    expect(rightRailOpenStore.get()).toBe(true);
  });

  it('preserves all seven artifact contracts and exposes every creation and filter control', async () => {
    const created = await createCodex({ title: 'Complete Studio' });
    await addSource(created.id, {
      title: 'CAS.md',
      content: 'SHA-256 content addressing protects source integrity.',
    });
    const artifactTypes = [
      'audio_overview',
      'slide_deck',
      'mind_map',
      'report',
      'flashcards',
      'quiz',
      'data_table',
    ] as const;
    const artifacts = [];
    for (const artifactType of artifactTypes) {
      const artifact = await synthesizeArtifact(created.id, artifactType);
      expect(artifact?.artifactType).toBe(artifactType);
      artifacts.push(artifact!);
    }

    expect(new Set(artifacts.map((artifact) => artifact.artifactType))).toEqual(
      new Set(artifactTypes),
    );
    expect(artifacts.find((artifact) => artifact.artifactType === 'flashcards')?.metadata?.cardCount).toBe(1);
    expect(artifacts.find((artifact) => artifact.artifactType === 'quiz')?.metadata?.questionCount).toBe(1);
    expect(artifacts.find((artifact) => artifact.artifactType === 'data_table')?.metadata?.rowCount).toBe(1);

    const studio = renderWithI18n(
      <CodexStudioPanel
        codexId={created.id}
        artifacts={artifacts}
        sources={$sourcesByCodex.get()[created.id] ?? []}
      />,
    );
    for (const artifactType of artifactTypes) {
      expect(studio.textContent).toContain(EN_MESSAGES[`codex.studio.type${artifactType === 'audio_overview' ? 'Audio' : artifactType === 'slide_deck' ? 'Slides' : artifactType === 'mind_map' ? 'Map' : artifactType === 'data_table' ? 'DataTable' : artifactType[0].toUpperCase() + artifactType.slice(1)}` as keyof typeof EN_MESSAGES]);
    }

    const dataFilter = Array.from(studio.querySelectorAll('button')).find(
      (button) => button.textContent === EN_MESSAGES['codex.studio.typeDataTable'],
    );
    await act(async () => dataFilter?.click());
    expect(studio.textContent).toContain('Data Table · 1');
    expect(studio.textContent).not.toContain('Synthesized Podcast');
    expect(
      studio.querySelectorAll(`button[title="${EN_MESSAGES['codex.studio.downloadArtifact']}"]`),
    ).toHaveLength(1);
  });

  it('parses canonical study artifacts and runs reveal, scoring, and table workflows', async () => {
    const portugueseCards = parseCodexFlashcards(
      '### Cartão 1\n**Pergunta:** O que protege a fonte?\n\n**Resposta:** Endereçamento SHA-256.\n*Citação:* [#L2-L4]',
    );
    expect(portugueseCards).toEqual([
      {
        number: 1,
        front: 'O que protege a fonte?',
        back: 'Endereçamento SHA-256.',
        citation: '[#L2-L4]',
      },
    ]);
    const quizContent =
      '### Question 1\nWhich mechanism protects source integrity?\n\nA) SHA-256 content addressing\nB) Unverified guesses\n\n*Correct Answer: A — The source contract specifies SHA-256.*';
    expect(parseCodexQuiz(quizContent)[0]).toMatchObject({
      correctAnswer: 'A',
      explanation: 'The source contract specifies SHA-256.',
    });
    expect(
      parseCodexMarkdownTable(
        '| Section | Evidence |\n| :--- | :--- |\n| CAS | SHA-256 \\| immutable |',
      ),
    ).toEqual({ headers: ['Section', 'Evidence'], rows: [['CAS', 'SHA-256 | immutable']] });

    const flashcards = renderWithI18n(
      <CodexFlashcardsViewer content={'### Card 1\n**Question:** What protects integrity?\n\n**Answer:** SHA-256 addressing.\n*Citation:* [#L4-L8]'} />,
    );
    const reveal = Array.from(flashcards.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(EN_MESSAGES['codex.studio.showAnswer']),
    );
    expect(reveal).toBeDefined();
    await act(async () => reveal?.click());
    expect(flashcards.textContent).toContain('SHA-256 addressing.');
    expect(reveal?.getAttribute('aria-expanded')).toBe('true');

    const quiz = renderWithI18n(<CodexQuizViewer content={quizContent} />);
    const correctOption = quiz.querySelector<HTMLInputElement>('input[value="A"]');
    await act(async () => correctOption?.click());
    const check = Array.from(quiz.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(EN_MESSAGES['codex.studio.checkAnswers']),
    );
    expect(check).toBeDefined();
    expect(check?.disabled).toBe(false);
    await act(async () => check?.click());
    expect(quiz.textContent).toContain('Score: 1/1');
    expect(quiz.textContent).toContain('The source contract specifies SHA-256.');

    const table = renderWithI18n(
      <CodexDataTableViewer content={'| Section | Evidence |\n| :--- | :--- |\n| CAS | SHA-256 addressing |'} />,
    );
    expect(table.querySelector('table')).not.toBeNull();
    expect(table.textContent).toContain('SHA-256 addressing');
  });

  it('updates codex settings and confirms two-step delete via CodexSettingsModal', async () => {
    const created = await createCodex({ title: 'Settings Vault' });
    let deletedCalled = false;

    const modal = renderWithI18n(
      <CodexSettingsModal
        codex={created}
        isOpen
        onClose={() => {}}
        onDeleted={() => {
          deletedCalled = true;
        }}
      />,
    );

    const deleteTrigger = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(EN_MESSAGES['codex.settings.deleteConfirmButton']),
    );
    expect(deleteTrigger).toBeDefined();
    await act(async () => {
      deleteTrigger?.click();
    });
    expect(modal.textContent).toContain(EN_MESSAGES['codex.settings.deleteConfirm']);

    const confirmBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(EN_MESSAGES['codex.settings.deleteConfirmButton']),
    );
    await act(async () => {
      confirmBtn?.click();
      await Promise.resolve();
    });

    expect(deletedCalled).toBe(true);
    expect($codices.get().some((c) => c.id === created.id)).toBe(false);
  });
});
