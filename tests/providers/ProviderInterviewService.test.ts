import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ProviderInterviewService } from '../../src/domain/providers/infrastructure/interview/ProviderInterviewService.js';
import { ProviderInterviewStateStore } from '../../src/domain/providers/infrastructure/interview/ProviderInterviewStateStore.js';
import { ProviderFactory } from '../../src/providers/ProviderFactory.js';
import { TerminalInterviewRenderer } from '../../src/domain/providers/infrastructure/interview/TerminalInterviewRenderer.js';
import { PROVIDER_INTERVIEW_QUESTIONS } from '../../src/domain/providers/infrastructure/interview/providerInterviewQuestions.manifest.js';
import { getI18nService } from '../../src/i18n/ZavorthI18nService.js';
import type { LocalEncryptedProviderSecretStore } from '../../src/domain/providers/application/services/ProviderSecretStore.js';

/** In-memory fake of the vault: captures saves, resolves refs on demand. */
function makeFakeSecretStore() {
  const savedByKey = new Map<string, string>();
  let counter = 0;
  const store = {
    saveSecret: async (providerId: string, rawKey: string) => {
      counter += 1;
      const secretRef = `fake-ref-${counter}`;
      savedByKey.set(secretRef, rawKey);
      return {
        secretRef,
        keyFingerprint: `fp-${counter}`,
        keySuffix: rawKey.slice(-4),
        storeType: 'fake_store',
      };
    },
    getSecretSync: (secretRef: string) => savedByKey.get(secretRef) ?? null,
  } as unknown as LocalEncryptedProviderSecretStore;
  return { store, savedByKey };
}

describe('ProviderInterviewService', () => {
  let tempDir: string;
  let stateStore: ProviderInterviewStateStore;

  beforeEach(() => {
    process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-interview-test-'));
    stateStore = new ProviderInterviewStateStore(tempDir);
  });

  afterEach(() => {
    delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('Happy Path (Anti-Cannibalization): Registers directly without showing interview when probe is okCompatible', async () => {
    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { role: 'assistant', content: 'hello' } }],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    };

    const service = new ProviderInterviewService({ stateStore });
    const result = await service.startInterview({
      providerId: 'happy-provider',
      baseUrl: 'http://localhost:8080',
      fetchImpl: mockFetch as unknown as typeof fetch,
      projectRoot: tempDir,
    });

    expect(result.isHappyPath).toBe(true);
    expect(result.session.status).toBe('completed');
    expect(result.session.currentObservation).toBe('okCompatible');
    expect(result.session.diagnosticLedger.length).toBeGreaterThan(0);
    expect(result.surfaceResponse.intent).toBe('status');
    expect(result.surfaceResponse.tone).toBe('success');
    expect(result.surfaceResponse.actions?.length).toBe(0);

    // Provider is registered in factory
    const provider = ProviderFactory.create('happy-provider');
    expect(provider).toBeDefined();
  });

  it('Phase 3: happy path with an apiKey stores it in the vault and persists only secretRef', async () => {
    const PLAINTEXT = 'sk-happy-path-DO-NOT-PERSIST-77cd';
    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'vaulted-model-1' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'hello' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const { store, savedByKey } = makeFakeSecretStore();
    const service = new ProviderInterviewService({ stateStore, secretStore: store });

    const result = await service.startInterview({
      providerId: 'vaulted-provider',
      baseUrl: 'http://localhost:8080',
      apiKey: PLAINTEXT,
      fetchImpl: mockFetch as unknown as typeof fetch,
      projectRoot: tempDir,
    });

    expect(result.isHappyPath).toBe(true);
    expect(result.session.secretRef).toBeTruthy();
    expect(savedByKey.get(result.session.secretRef as string)).toBe(PLAINTEXT);

    // zavorth.yml carries the reference, never the plaintext key.
    const yamlContent = fs.readFileSync(path.join(tempDir, 'zavorth.yml'), 'utf8');
    expect(yamlContent).toContain('secretRef:');
    expect(yamlContent).not.toContain(PLAINTEXT);

    // The persisted session JSON is redacted too.
    const sessionPath = path.join(tempDir, 'vaulted-provider.json');
    expect(fs.existsSync(sessionPath)).toBe(true);
    const persistedSession = JSON.parse(fs.readFileSync(sessionPath, 'utf8')) as { apiKey?: string; secretRef?: string };
    expect(persistedSession.apiKey).toBeUndefined();
    expect(persistedSession.secretRef).toBe(result.session.secretRef);

    // Resume re-hydrates the raw key from the vault for probing.
    const resumed = service.resumeInterview(result.session.resumeToken);
    expect(resumed.session.apiKey).toBe(PLAINTEXT);
  });

  it('Problem Path: Enters interview when endpoint fails discovery and recovers via manual models answer', async () => {
    let mode: 'failing' | 'recovered' = 'failing';

    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (mode === 'failing') {
        if (urlStr.includes('/models')) {
          return new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      } else {
        // Recovered: chat ping succeeds with manually specified model
        if (urlStr.includes('/chat/completions')) {
          return new Response(
            JSON.stringify({
              choices: [{ message: { role: 'assistant', content: 'recovered' } }],
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }
      }
      return new Response('Not Found', { status: 404 });
    };

    const service = new ProviderInterviewService({ stateStore });

    // 1. Initial attempt fails discovery -> enters interview
    const started = await service.startInterview({
      providerId: 'problem-api',
      baseUrl: 'http://localhost:8080',
      fetchImpl: mockFetch as unknown as typeof fetch,
      projectRoot: tempDir,
    });

    expect(started.isHappyPath).toBe(false);
    expect(started.session.status).toBe('interviewing');
    expect(started.session.currentObservation).toBe('noModelListing');
    expect(started.surfaceResponse.actions?.length).toBeGreaterThan(0);

    const manualChoice = started.surfaceResponse.actions?.find((a) => a.id === 'manual_model_ids');
    expect(manualChoice).toBeDefined();

    // 2. User answers with manual model IDs
    mode = 'recovered';
    const answerResult = await service.processAnswer(
      started.session.id,
      'manual_model_ids',
      'llama3:8b, mistral',
      {
        projectRoot: tempDir,
        fetchImpl: mockFetch as unknown as typeof fetch,
      },
    );

    expect(answerResult.completed).toBe(true);
    expect(answerResult.session.status).toBe('completed');
    expect(answerResult.session.currentObservation).toBe('okCompatible');
    expect(answerResult.surfaceResponse.tone).toBe('success');

    // 3. Resuming a completed session returns completed status
    const resumed = service.resumeInterview(started.session.resumeToken);
    expect(resumed.session.status).toBe('completed');
  });

  it('Resumes an in-progress interview using resume token', async () => {
    const mockFetch = async () => {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const service = new ProviderInterviewService({ stateStore });
    const started = await service.startInterview({
      providerId: 'auth-api',
      baseUrl: 'http://localhost:8080',
      fetchImpl: mockFetch as unknown as typeof fetch,
      projectRoot: tempDir,
    });

    expect(started.session.currentObservation).toBe('authRejected');
    const token = started.session.resumeToken;

    const resumed = service.resumeInterview(token);
    expect(resumed.session.id).toBe(started.session.id);
    expect(resumed.session.currentObservation).toBe('authRejected');
    expect(resumed.surfaceResponse.title).toContain('Authentication Rejected');
  });

  it('TerminalInterviewRenderer resolves questions through i18n service with fallback', () => {
    const renderer = new TerminalInterviewRenderer();
    const session = {
      id: 'session-i18n-1',
      providerId: 'custom-llm',
      baseUrl: 'http://localhost:11434',
      status: 'interviewing' as const,
      currentObservation: 'noModelListing' as const,
      diagnosticLedger: [],
      resumeToken: 'tok-123',
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    getI18nService().setLocale('en');
    const question = PROVIDER_INTERVIEW_QUESTIONS.noModelListing;
    const rendered = renderer.renderQuestion(session, question);

    expect(rendered).toContain('Observation: noModelListing');
    expect(rendered).toContain('Model Discovery Failed (No Models Listed)');
    expect(rendered).toContain('Enter model ID(s) manually');
  });

  it('preserves localized interview presentation across multiple interactions in non-EN locale', () => {
    const renderer = new TerminalInterviewRenderer();
    const session = {
      id: 'session-i18n-pt-1',
      providerId: 'ollama-local',
      baseUrl: 'http://localhost:11434',
      status: 'interviewing' as const,
      currentObservation: 'noModelListing' as const,
      diagnosticLedger: [],
      resumeToken: 'tok-pt-123',
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    getI18nService().setLocale('pt');
    const question = PROVIDER_INTERVIEW_QUESTIONS.noModelListing;

    // First call: renders in Portuguese
    const renderedFirst = renderer.renderQuestion(session, question);
    expect(renderedFirst).toContain('Descoberta de Modelos Falhou');
    expect(renderedFirst).toContain('Inserir ID(s) de modelos manualmente');
    expect(renderedFirst).toContain('Ações Disponíveis');

    // Second call: persists in Portuguese without missing keys
    const renderedSecond = renderer.renderQuestion(session, question);
    expect(renderedSecond).toContain('Descoberta de Modelos Falhou');
    expect(renderedSecond).toContain('Inserir ID(s) de modelos manualmente');
    expect(renderedSecond).toContain('Ações Disponíveis');
    expect(renderedSecond).not.toContain('undefined');
  });
});
