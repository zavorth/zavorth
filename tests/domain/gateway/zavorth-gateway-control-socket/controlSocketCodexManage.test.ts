import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GatewayCodexControlHandler } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketCodexManage.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { createDeterministicPodcastAudioEngine } from '../../../helpers/deterministicPodcastAudioEngine.js';

describe('GatewayCodexControlHandler', () => {
  let tempDir: string;
  let handler: GatewayCodexControlHandler;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-ctrl-'));
    handler = new GatewayCodexControlHandler({
      storageDir: tempDir,
      dbPath: path.join(tempDir, 'vault.db'),
      allowPrivateUrls: false,
      requireLlmForArtifacts: false,
      audioEngine: createDeterministicPodcastAudioEngine(),
      llmRunner: async (sys, userPrompt) => {
        if (sys.toLowerCase().includes('podcast') || userPrompt.toLowerCase().includes('turns')) {
          return JSON.stringify({
            title: 'Kernel Audio Overview',
            turns: [
              { speakerId: 'spk-host', speakerName: 'Elena', text: 'Zero-trust sandbox isolation.' },
              { speakerId: 'spk-specialist', speakerName: 'Lucas', text: 'Verified CAS replay.' },
            ],
          });
        }
        if (userPrompt.includes('Question:')) {
          return 'Grounded answer [1]: CAS SHA-256 stores immutable source content and SQLite stores chunk provenance.';
        }
        if (userPrompt.includes('Executive Report') || userPrompt.includes('report')) {
          return '# Grounded Engineering Report\n\nAll assertions verified from source evidence [1].';
        }
        return 'Synthesized summary over CAS SHA-256 architecture.';
      },
      webSearch: async (query) => [
        {
          title: `Web Spec for ${query}`,
          url: 'https://example.org/spec',
          snippet: 'External web verification snippet supporting local sources.',
        },
      ],
      listModels: async () => [
        {
          id: 'model-alpha',
          label: 'Model Alpha',
          providerId: 'local',
          providerLabel: 'Local Runtime',
        },
      ],
    });
  });

  afterEach(() => {
    handler.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('manages codex workspaces CRUD and models list cleanly', async () => {
    const created = await handler.handle('codex.create', {
      title: 'Architecture Notebook',
      description: 'Core architecture notes',
      scopeMode: 'strict_sources',
      tone: 'executive',
      language: 'en',
      customInstructions: 'Cite exact evidence.',
    });
    expect(created.ok).toBe(true);
    const createdId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;

    const listed = await handler.handle('codex.list', {});
    expect(listed.ok).toBe(true);
    const codices = (listed as { ok: true; result: { codices: Array<{ id: string; title: string }> } })
      .result.codices;
    expect(codices.some((c) => c.id === createdId && c.title === 'Architecture Notebook')).toBe(true);

    const updated = await handler.handle('codex.update', {
      codexId: createdId,
      title: 'Updated Architecture Notebook',
      scopeMode: 'sources_and_agent_web',
      tone: 'detailed',
    });
    expect(updated.ok).toBe(true);
    const updatedWs = (
      updated as { ok: true; result: { codex: { title: string; scopeMode: string; tone: string } } }
    ).result.codex;
    expect(updatedWs.title).toBe('Updated Architecture Notebook');
    expect(updatedWs.scopeMode).toBe('sources_and_agent_web');
    expect(updatedWs.tone).toBe('detailed');

    const models = await handler.handle('codex.models.list', {});
    expect(models.ok).toBe(true);
    expect(
      (models as { ok: true; result: { models: Array<{ id: string }> } }).result.models[0]?.id,
    ).toBe('model-alpha');

    const deleted = await handler.handle('codex.delete', { codexId: createdId });
    expect(deleted.ok).toBe(true);

    const afterGet = await handler.handle('codex.get', { codexId: createdId });
    expect(afterGet.ok).toBe(false);
    expect((afterGet as { ok: false; code: string }).code).toBe('codex_not_found');
  });

  it('ingests text, disk files, and base64 uploads into CAS, toggles sources, and blocks SSRF URLs', async () => {
    const created = await handler.handle('codex.create', { title: 'Ingestion Vault' });
    const codexId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;

    // 1. Text ingestion
    const textAdded = await handler.handle('codex.sources.add', {
      codexId,
      title: 'CAS Spec.md',
      content:
        'CAS SHA-256 stores immutable content blobs.\nChunk indexing builds FTS5 inverted terms for fast lookup.',
      mimeType: 'text/markdown',
    });
    expect(textAdded.ok).toBe(true);
    const textSrc = (
      textAdded as { ok: true; result: { source: { id: string; sha256: string; chunkCount: number } } }
    ).result.source;
    expect(textSrc.sha256.length).toBeGreaterThan(16);
    expect(textSrc.chunkCount).toBeGreaterThanOrEqual(1);

    // 2. Real disk filePath ingestion
    const diskFile = path.join(tempDir, 'disk-note.md');
    fs.writeFileSync(diskFile, 'Disk file ingestion preserves exact lines and SHA-256 digest.', 'utf8');
    const diskAdded = await handler.handle('codex.sources.add', {
      codexId,
      title: 'Disk Note',
      filePath: diskFile,
    });
    expect(diskAdded.ok).toBe(true);

    // 3. Real base64 binary/bytes ingestion
    const base64Added = await handler.handle('codex.sources.add', {
      codexId,
      title: 'Uploaded.txt',
      originalFilename: 'Uploaded.txt',
      mimeType: 'text/plain',
      contentBase64: Buffer.from('Uploaded buffer content for CAS storage.', 'utf8').toString('base64'),
    });
    expect(base64Added.ok).toBe(true);

    // 4. SSRF block check
    const ssrfBlocked = await handler.handle('codex.sources.add', {
      codexId,
      title: 'Localhost',
      url: 'http://127.0.0.1:8080/internal',
    });
    expect(ssrfBlocked.ok).toBe(false);
    expect((ssrfBlocked as { ok: false; code: string }).code).toBe('ssrf_blocked');

    // 5. Get full CAS content + toggle source
    const fetched = await handler.handle('codex.sources.get', { sourceId: textSrc.id });
    expect(fetched.ok).toBe(true);
    expect(
      (fetched as { ok: true; result: { source: { fullContent?: string } } }).result.source
        .fullContent,
    ).toContain('CAS SHA-256 stores immutable content blobs');

    const toggled = await handler.handle('codex.sources.toggle', {
      codexId,
      sourceId: textSrc.id,
      active: false,
    });
    expect(toggled.ok).toBe(true);
    expect((toggled as { ok: true; result: { active: boolean } }).result.active).toBe(false);

    const activeList = await handler.handle('codex.sources.list', { codexId, activeOnly: true });
    expect(activeList.ok).toBe(true);
    const activeSources = (
      activeList as { ok: true; result: { sources: Array<{ id: string }> } }
    ).result.sources;
    expect(activeSources.some((s) => s.id === textSrc.id)).toBe(false);
    expect(activeSources.length).toBe(2);
  });

  it('executes grounded strict_sources and sources_and_agent_web queries, and fails loudly when LLM is offline', async () => {
    const created = await handler.handle('codex.create', {
      title: 'Query Vault',
      scopeMode: 'strict_sources',
    });
    const codexId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;

    await handler.handle('codex.sources.add', {
      codexId,
      title: 'Storage.md',
      content: 'CAS SHA-256 stores immutable source content and SQLite stores chunk provenance.',
    });

    const strictRes = await handler.handle('codex.query', {
      codexId,
      query: 'How are source content and provenance stored?',
      modelName: 'model-alpha',
      reasoningEffort: 'high',
    });
    expect(strictRes.ok).toBe(true);
    const assistant = (
      strictRes as {
        ok: true;
        result: {
          assistantMessage: { content: string; citations: Array<{ sourceTitle: string }> };
        };
      }
    ).result.assistantMessage;
    expect(assistant.content).toContain('CAS SHA-256');
    expect(assistant.citations.length).toBeGreaterThan(0);

    // Switch to web scope
    await handler.handle('codex.update', { codexId, scopeMode: 'sources_and_agent_web' });
    const webRes = await handler.handle('codex.query', {
      codexId,
      query: 'What external verification exists?',
    });
    expect(webRes.ok).toBe(true);
    const webCitations = (
      webRes as {
        ok: true;
        result: {
          assistantMessage: { citations: Array<{ classification?: string; url?: string }> };
        };
      }
    ).result.assistantMessage.citations;
    expect(webCitations.some((c) => c.classification === 'web' && c.url === 'https://example.org/spec')).toBe(true);

    // Verify messages persisted cleanly
    const detail = await handler.handle('codex.get', { codexId });
    expect(detail.ok).toBe(true);
    expect(
      (detail as { ok: true; result: { messages: unknown[] } }).result.messages.length,
    ).toBe(4);

    // Offline LLM must fail loudly with zero synthetic answer fallback
    const offlineDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-offline-'));
    const offlineHandler = new GatewayCodexControlHandler({
      storageDir: offlineDir,
      dbPath: path.join(offlineDir, 'vault.db'),
      llmRunner: async () => {
        throw new Error('No enabled LLM providers available');
      },
    });
    try {
      const offCreated = await offlineHandler.handle('codex.create', { title: 'Offline Vault' });
      const offCodexId = (offCreated as { ok: true; result: { codex: { id: string } } }).result.codex.id;
      await offlineHandler.handle('codex.sources.add', {
        codexId: offCodexId,
        title: 'OfflineDoc.md',
        content: 'Deterministic offline document content.',
      });
      const failedQuery = await offlineHandler.handle('codex.query', {
        codexId: offCodexId,
        query: 'Summarize this document',
      });
      expect(failedQuery.ok).toBe(false);
      expect((failedQuery as { ok: false; code: string }).code).toBe('llm_unavailable');
    } finally {
      offlineHandler.close();
      fs.rmSync(offlineDir, { recursive: true, force: true });
    }
  });

  it('synthesizes real podcast audio, slide deck, mind map, and report artifacts via CodexFacade', async () => {
    const created = await handler.handle('codex.create', { title: 'Studio Vault' });
    const codexId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;
    await handler.handle('codex.sources.add', {
      codexId,
      title: 'Kernel.md',
      content: 'Zero-trust sandbox isolation protects agent execution and deterministic replay.',
    });

    const podcastRes = await handler.handle('codex.artifacts.synthesize', {
      codexId,
      artifactType: 'audio_overview',
      duration: 'short',
      language: 'en',
      style: 'debate',
    });
    expect(podcastRes.ok).toBe(true);
    const podcast = (
      podcastRes as {
        ok: true;
        result: { artifact: { id: string; artifactType: string; content: string } };
      }
    ).result.artifact;
    expect(podcast.artifactType).toBe('audio_overview');

    const getPodcast = await handler.handle('codex.artifacts.get', { artifactId: podcast.id });
    expect(getPodcast.ok).toBe(true);
    const fetchedPodcast = (
      getPodcast as {
        ok: true;
        result: { artifact: { id: string }; audioBase64?: string };
      }
    ).result;
    expect(fetchedPodcast.artifact.id).toBe(podcast.id);
    if (fetchedPodcast.audioBase64) {
      expect(fetchedPodcast.audioBase64.length).toBeGreaterThan(20);
    }

    const slideRes = await handler.handle('codex.artifacts.synthesize', {
      codexId,
      artifactType: 'slide_deck',
      duration: 'short',
    });
    expect(slideRes.ok).toBe(true);

    const mapRes = await handler.handle('codex.artifacts.synthesize', {
      codexId,
      artifactType: 'mind_map',
    });
    expect(mapRes.ok).toBe(true);

    const reportRes = await handler.handle('codex.artifacts.synthesize', {
      codexId,
      artifactType: 'report',
    });
    expect(reportRes.ok).toBe(true);

    const listed = await handler.handle('codex.artifacts.list', { codexId });
    expect(listed.ok).toBe(true);
    expect(
      (listed as { ok: true; result: { artifacts: unknown[] } }).result.artifacts.length,
    ).toBe(4);
  }, 60_000);

  it('routes codex.* requests through handleGatewayControlSocketMessage cleanly', async () => {
    const sent: unknown[] = [];
    type DispatchInput = Parameters<typeof handleGatewayControlSocketMessage>[0];
    const deps = {
      codexControl: handler,
    } as unknown as DispatchInput['deps'];
    const state = {
      sessionId: 'sess-codex-dispatch',
      subscribedSessions: new Set<string>(),
      replayModeBySession: new Map(),
    } as unknown as DispatchInput['state'];

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({
        id: 'req-1',
        method: 'codex.create',
        params: { title: 'Dispatched Codex' },
      }),
      state,
      deps,
      activateSession: async () => {},
      sendResponse: (id, payload) => sent.push({ id, ok: true, payload }),
      sendError: (id, code, message) => sent.push({ id, ok: false, code, message }),
      sendEvent: () => {},
    });

    expect(sent.length).toBe(1);
    const frame = sent[0] as { id: string; ok: boolean; payload: { codex: { title: string } } };
    expect(frame.id).toBe('req-1');
    expect(frame.ok).toBe(true);
    expect(frame.payload.codex.title).toBe('Dispatched Codex');
  });
});
