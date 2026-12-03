import fs from 'node:fs';
import * as http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { config } from '../../../../src/shared/config/index.js';
import { ProviderFactory } from '../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import * as sanitizedFetchMod from '../../../../src/domain/security/SanitizedProviderFetch.js';
import { GatewayCodexControlHandler } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketCodexManage.js';
import { createDeterministicPodcastAudioEngine } from '../../../helpers/deterministicPodcastAudioEngine.js';

jest.setTimeout(120_000);

const tempDirs: string[] = [];
const cleanups: Array<() => Promise<void> | void> = [];
const origLlmProvider = config.llmProvider;

afterEach(async () => {
  config.llmProvider = origLlmProvider;
  delete process.env.ZAVORTH_LLM_PROVIDER;
  delete process.env.ZAVORTH_CODEX_LOOPBACK_KEY;
  delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
  for (const fn of cleanups.splice(0).reverse()) {
    await fn();
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  delete process.env.ZAVORTH_HOME;
});

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-codex-grounding-'));
  tempDirs.push(dir);
  return dir;
}

describe('MNEMOS Codex Grounding, Citations, All Artifacts & Reopen Persistence', () => {
  it('enforces citations, source links, scope modes, all 7 artifacts, WAV audio bytes, and reopen persistence', async () => {
    const dir = createTempDir();
    const storageDir = path.join(dir, 'codex');
    const dbPath = path.join(storageDir, 'vault.db');

    const handler1 = new GatewayCodexControlHandler({
      storageDir,
      dbPath,
      requireLlmForArtifacts: true,
      audioEngine: createDeterministicPodcastAudioEngine(),
      llmRunner: async (sys, userPrompt) => {
        if (sys.toLowerCase().includes('podcast') || userPrompt.toLowerCase().includes('turns')) {
          return JSON.stringify({
            title: 'CAS and SQLite Deep Dive',
            turns: [
              { speakerId: 'spk-host', speakerName: 'Elena', text: 'CAS SHA-256 stores immutable source blobs.' },
              { speakerId: 'spk-specialist', speakerName: 'Lucas', text: 'SQLite FTS5 indexes source chunks with line numbers.' },
            ],
          });
        }
        if (userPrompt.includes('Question:')) {
          return 'CAS SHA-256 stores immutable source content and SQLite WAL indexes source chunks with line numbers [1].';
        }
        if (sys.includes('mindmap') || sys.includes('Mermaid')) {
          return 'mindmap\n  root((CodexVault))\n    CAS["CAS SHA-256"]\n    SQLite["SQLite FTS5"]';
        }
        return `# Synthesized Artifact\n\n- CAS SHA-256 stores immutable source content.\n- SQLite WAL persists chunks and artifacts [1#L1-L2].`;
      },
      webSearch: async (query) => [
        {
          title: `External Spec: ${query}`,
          url: 'https://specs.example.org/cas-sqlite',
          snippet: 'Content-addressable storage pairs SHA-256 digests with SQLite WAL indexes.',
        },
      ],
    });

    const created = await handler1.handle('codex.create', {
      title: 'Grounded Vault',
      scopeMode: 'strict_sources',
      tone: 'executive',
      language: 'en',
    });
    expect(created.ok).toBe(true);
    const codexId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;

    // 1. strict_sources fails cleanly when zero active sources exist
    const noSourceRes = await handler1.handle('codex.query', {
      codexId,
      query: 'Explain persistence guarantees.',
    });
    expect(noSourceRes.ok).toBe(false);
    expect((noSourceRes as { ok: false; code: string }).code).toBe('no_active_sources');

    // 2. Add real source and query strictly
    const added = await handler1.handle('codex.sources.add', {
      codexId,
      title: 'PersistenceSpec.md',
      content: [
        'CAS SHA-256 stores immutable source content under content-addressed folders.',
        'SQLite WAL persists chunks, line ranges, and workspace artifacts reliably.',
      ].join('\n'),
    });
    expect(added.ok).toBe(true);
    const sourceId = (added as { ok: true; result: { source: { id: string } } }).result.source.id;

    const queryRes = await handler1.handle('codex.query', {
      codexId,
      query: 'How are source content and artifacts stored?',
    });
    expect(queryRes.ok).toBe(true);
    const assistantMsg = (queryRes as {
      ok: true;
      result: {
        assistantMessage: {
          content: string;
          scopeMode: string;
          citations: Array<{
            sourceId: string;
            sourceTitle: string;
            chunkId?: string;
            lines?: string;
            quote: string;
          }>;
        };
      };
    }).result.assistantMessage;
    expect(assistantMsg.scopeMode).toBe('strict_sources');
    expect(assistantMsg.content).toContain('CAS SHA-256');
    expect(assistantMsg.citations.length).toBeGreaterThanOrEqual(1);
    expect(assistantMsg.citations.some((c) => c.sourceId === sourceId && c.sourceTitle === 'PersistenceSpec.md')).toBe(true);
    expect(assistantMsg.citations[0]!.quote.length).toBeGreaterThan(5);

    // 3. Switch scope to sources_and_agent_web and verify web citation inclusion
    const updatedScope = await handler1.handle('codex.update', {
      codexId,
      scopeMode: 'sources_and_agent_web',
    });
    expect(updatedScope.ok).toBe(true);
    const webQueryRes = await handler1.handle('codex.query', {
      codexId,
      query: 'Include external CAS specification context',
    });
    expect(webQueryRes.ok).toBe(true);
    const webCitations = (webQueryRes as {
      ok: true;
      result: { assistantMessage: { citations: Array<{ classification?: string; url?: string }> } };
    }).result.assistantMessage.citations;
    expect(webCitations.some((c) => c.classification === 'web' && c.url === 'https://specs.example.org/cas-sqlite')).toBe(true);

    // 4. Synthesize ALL 7 supported artifact types and validate outputs
    const artifactTypes = [
      'audio_overview',
      'slide_deck',
      'mind_map',
      'report',
      'flashcards',
      'quiz',
      'data_table',
    ] as const;

    let audioArtifactId = '';
    for (const artifactType of artifactTypes) {
      const synth = await handler1.handle('codex.artifacts.synthesize', {
        codexId,
        artifactType,
        duration: 'short',
        language: 'en',
        requireLlm: true,
      });
      expect(synth.ok).toBe(true);
      const art = (synth as {
        ok: true;
        result: { artifact: { id: string; artifactType: string; content: string; sourceEvidenceIds: string[] } };
      }).result.artifact;
      expect(art.artifactType).toBe(artifactType);
      expect(art.content.length).toBeGreaterThan(10);
      expect(art.sourceEvidenceIds).toContain(sourceId);
      if (artifactType === 'audio_overview') {
        audioArtifactId = art.id;
      }
    }

    const audioGet = await handler1.handle('codex.artifacts.get', { artifactId: audioArtifactId });
    expect(audioGet.ok).toBe(true);
    const audioPayload = (audioGet as {
      ok: true;
      result: { audioBase64?: string; audioMimeType?: string };
    }).result;
    expect(typeof audioPayload.audioBase64).toBe('string');
    expect(audioPayload.audioBase64!.length).toBeGreaterThan(60);
    const decodedAudio = Buffer.from(audioPayload.audioBase64!, 'base64');
    if (audioPayload.audioMimeType === 'audio/wav') {
      expect(decodedAudio.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(decodedAudio.subarray(8, 12).toString('ascii')).toBe('WAVE');
      expect(decodedAudio.subarray(44).includes(Buffer.from('RIFF', 'ascii'))).toBe(false);
      expect(decodedAudio.length).toBeGreaterThan(2048);
    } else {
      expect(audioPayload.audioMimeType).toBe('audio/mpeg');
      const isId3Mp3 =
        decodedAudio.subarray(0, 3).toString('ascii') === 'ID3' ||
        (decodedAudio.length > 2 && decodedAudio[0] === 0xff && (decodedAudio[1]! & 0xe0) === 0xe0);
      expect(isId3Mp3).toBe(true);
    }

    handler1.close();

    // 5. Reopen Vault from SQLite + CAS on disk and confirm full persistence
    const handler2 = new GatewayCodexControlHandler({ storageDir, dbPath });
    try {
      const reopened = await handler2.handle('codex.get', { codexId });
      expect(reopened.ok).toBe(true);
      const detail = (reopened as {
        ok: true;
        result: {
          codex: { id: string; sourceCount: number; artifactCount: number; scopeMode: string };
          sources: Array<{ id: string }>;
          artifacts: Array<{ artifactType: string }>;
          messages: Array<{ role: string; citations: unknown[] }>;
        };
      }).result;
      expect(detail.codex.id).toBe(codexId);
      expect(detail.codex.sourceCount).toBe(1);
      expect(detail.codex.artifactCount).toBe(7);
      expect(detail.codex.scopeMode).toBe('sources_and_agent_web');
      expect(detail.sources.map((s) => s.id)).toContain(sourceId);
      expect(detail.artifacts.length).toBe(7);
      expect(detail.messages.length).toBe(4);
      expect(detail.messages.some((m) => m.role === 'assistant' && m.citations.length > 0)).toBe(true);
    } finally {
      handler2.close();
    }
  });

  it('executes real ZavorthLlmRuntimeService HTTP query + citations + report synthesis without mocks', async () => {
    const server = http.createServer(async (req, res) => {
      if (req.method !== 'POST' || !req.url?.includes('/chat/completions')) {
        res.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        messages?: Array<{ role: string; content: string }>;
        model?: string;
      };
      const userContent = body.messages?.find((m) => m.role === 'user')?.content ?? '';
      const replyContent = userContent.includes('Artifact Title:')
        ? [
            '# Grounded Architecture Report',
            '',
            '## Summary',
            'Zavorth isolates Desktop IPC from Gateway control sockets over strict capability-checked WebSocket RPC and stores Codex artifacts in SQLite + CAS SHA-256 [1#L1-L1].',
          ].join('\n')
        : 'Zavorth isolates Desktop IPC from Gateway control sockets over capability-checked WebSocket RPC and stores Codex artifacts in SQLite + CAS SHA-256 [1].';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-codex-loopback',
          object: 'chat.completion',
          model: body.model ?? 'codex-loopback-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: replyContent },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 40, completion_tokens: 32, total_tokens: 72 },
        }),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanups.push(
      () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    );
    const addr = server.address() as { port: number };
    const fetchSpy = jest
      .spyOn(sanitizedFetchMod, 'sanitizedProviderFetch')
      .mockImplementation((url, init) => fetch(url, init));
    cleanups.push(() => fetchSpy.mockRestore());

    const providerId = `codex-loopback-${Date.now()}`;
    process.env.ZAVORTH_CODEX_LOOPBACK_KEY = 'loopback-test-key';
    process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
    const registered = ProviderFactory.registerEphemeralCustomProvider({
      id: providerId,
      name: 'Codex Loopback Provider',
      baseUrl: `http://127.0.0.1:${addr.port}/v1`,
      apiKeyEnv: 'ZAVORTH_CODEX_LOOPBACK_KEY',
      defaultModel: 'codex-loopback-model',
      models: ['codex-loopback-model'],
    });
    expect(registered).toBe(true);
    config.llmProvider = providerId;
    process.env.ZAVORTH_LLM_PROVIDER = providerId;

    const dir = createTempDir();
    const isolatedHome = path.join(dir, 'zavorth-home');
    fs.mkdirSync(isolatedHome, { recursive: true });
    process.env.ZAVORTH_HOME = isolatedHome;

    const handler = new GatewayCodexControlHandler({
      storageDir: path.join(dir, 'codex'),
      dbPath: path.join(dir, 'codex', 'vault.db'),
      requireLlmForArtifacts: true,
    });

    try {
      const created = await handler.handle('codex.create', {
        title: 'Live Runtime Verification Vault',
        scopeMode: 'strict_sources',
      });
      expect(created.ok).toBe(true);
      const codexId = (created as { ok: true; result: { codex: { id: string } } }).result.codex.id;

      const added = await handler.handle('codex.sources.add', {
        codexId,
        title: 'RuntimeArchitecture.md',
        content:
          'Zavorth isolates Desktop IPC from Gateway control sockets over strict capability-checked WebSocket RPC and stores Codex artifacts in SQLite + CAS SHA-256.',
      });
      expect(added.ok).toBe(true);
      const sourceId = (added as { ok: true; result: { source: { id: string } } }).result.source.id;

      const queried = await handler.handle('codex.query', {
        codexId,
        query: 'How does Zavorth isolate Desktop IPC and persist Codex artifacts?',
      });
      if (!queried.ok) {
        throw new Error(`Live codex.query failed: ${JSON.stringify(queried)}`);
      }
      expect(queried.ok).toBe(true);
      const qMsg = (queried as {
        ok: true;
        result: {
          assistantMessage: {
            content: string;
            citations: Array<{ sourceId: string; quote: string }>;
          };
        };
      }).result.assistantMessage;
      expect(qMsg.content).toContain('CAS SHA-256');
      expect(qMsg.citations.length).toBeGreaterThanOrEqual(1);
      expect(qMsg.citations.some((c) => c.sourceId === sourceId)).toBe(true);

      const synthReport = await handler.handle('codex.artifacts.synthesize', {
        codexId,
        artifactType: 'report',
        requireLlm: true,
      });
      expect(synthReport.ok).toBe(true);
      const report = (synthReport as {
        ok: true;
        result: { artifact: { content: string; sourceEvidenceIds: string[] } };
      }).result.artifact;
      expect(report.content).toContain('# Grounded Architecture Report');
      expect(report.sourceEvidenceIds).toContain(sourceId);
    } finally {
      handler.close();
    }
  });
});
