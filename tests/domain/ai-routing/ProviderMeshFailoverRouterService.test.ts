import {
  ProviderMeshFailoverRouterService,
  type ProviderRouteCandidate,
} from '../../../src/domain/providers/domain/ProviderMeshFailoverRouterService.js';
import {
  HostErrorCatalog,
  readHostErrorCatalogFile,
} from '../../../src/domain/providers/infrastructure/protocols/HostErrorCatalog.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('ProviderMeshFailoverRouterService', () => {
  let router: ProviderMeshFailoverRouterService;

  const candidateChain: ProviderRouteCandidate[] = [
    { providerId: 'anthropic', model: 'claude-3-7-sonnet', priority: 1 },
    { providerId: 'openai', model: 'gpt-4o', priority: 2 },
    { providerId: 'ollama_local', model: 'qwen2.5-coder', priority: 3, isLocal: true },
  ];

  beforeEach(() => {
    router = new ProviderMeshFailoverRouterService();
  });

  it('classifies 429 rate limit errors as retryable on alternate providers', () => {
    const error = { status: 429, message: 'Rate limit exceeded: TPM limit reached' };
    const classification = router.classifyError(error);

    expect(classification.kind).toBe('rate_limit_429');
    expect(classification.isRetryableOnAlternateProvider).toBe(true);
  });

  it('classifies context overflow errors as non-retryable', () => {
    const error = new Error('Maximum context length exceeded: 130000 > 128000 tokens');
    const classification = router.classifyError(error);

    expect(classification.kind).toBe('context_overflow');
    expect(classification.isRetryableOnAlternateProvider).toBe(false);
  });

  it('executes primary provider successfully without falling back', async () => {
    const executor = jest.fn().mockResolvedValue('Response from Claude');

    const result = await router.executeWithFailover(candidateChain, executor);

    expect(result.success).toBe(true);
    expect(result.activeProviderId).toBe('anthropic');
    expect(result.result).toBe('Response from Claude');
    expect(result.totalAttempts).toBe(1);
  });

  it('falls back automatically to secondary provider when primary encounters 429 rate limit', async () => {
    const executor = jest.fn()
      .mockRejectedValueOnce({ status: 429, message: 'Too many requests' })
      .mockResolvedValueOnce('Response from GPT-4o');

    const result = await router.executeWithFailover(candidateChain, executor);

    expect(result.success).toBe(true);
    expect(result.activeProviderId).toBe('openai');
    expect(result.totalAttempts).toBe(2);
    expect(result.attemptHistory[0].success).toBe(false);
    expect(result.attemptHistory[1].success).toBe(true);
  });
});

describe('ProviderMeshFailoverRouterService host error catalog adoption', () => {
  const hostCatalog = HostErrorCatalog.fromData({
    rules: [
      { id: 'host-400-bounded', providerId: 'anthropic', httpStatus: 400, retryClass: 'bounded' },
      { id: 'host-503-terminal', providerId: 'openai', httpStatus: 503, retryClass: 'terminal' },
    ],
  });

  it('upgrades a generic non-retryable 400 to retryable when the host rule says bounded', () => {
    const router = new ProviderMeshFailoverRouterService({ hostErrorCatalog: hostCatalog });
    const classification = router.classifyError(
      { status: 400, message: 'Host-specific bad request' },
      { providerId: 'anthropic' },
    );

    expect(classification.isRetryableOnAlternateProvider).toBe(true);
  });

  it('downgrades a generic retryable 503 to non-retryable when the host rule says terminal', () => {
    const router = new ProviderMeshFailoverRouterService({ hostErrorCatalog: hostCatalog });
    const classification = router.classifyError(
      { status: 503, message: 'Service unavailable' },
      { providerId: 'openai' },
    );

    expect(classification.isRetryableOnAlternateProvider).toBe(false);
  });

  it('keeps the generic classification for providers without a matching host rule', () => {
    const router = new ProviderMeshFailoverRouterService({ hostErrorCatalog: hostCatalog });
    const classification = router.classifyError(
      { status: 503, message: 'Service unavailable' },
      { providerId: 'ollama_local' },
    );

    expect(classification.isRetryableOnAlternateProvider).toBe(true);
  });

  it('falls back on a host-bounded 400 that would normally halt the chain', async () => {
    const router = new ProviderMeshFailoverRouterService({ hostErrorCatalog: hostCatalog });
    const executor = jest.fn()
      .mockRejectedValueOnce({ status: 400, message: 'Host-specific bad request' })
      .mockResolvedValueOnce('Response from GPT-4o');

    const result = await router.executeWithFailover([
      { providerId: 'anthropic', model: 'claude-3-7-sonnet', priority: 1 },
      { providerId: 'openai', model: 'gpt-4o', priority: 2 },
    ], executor);

    expect(result.success).toBe(true);
    expect(result.activeProviderId).toBe('openai');
  });
});

describe('readHostErrorCatalogFile fail-closed loading', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-host-catalog-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('returns an empty catalog when the file does not exist', () => {
    const result = readHostErrorCatalogFile(path.join(dir, 'missing.json'));
    expect(result.invalid).toBe(false);
    expect(result.catalog.size).toBe(0);
  });

  it('flags malformed files as invalid and keeps the empty catalog (fail-closed)', () => {
    const file = path.join(dir, 'catalog.json');
    fs.writeFileSync(file, JSON.stringify({ rules: [{ id: 'broken' }] }), 'utf8');

    const result = readHostErrorCatalogFile(file);
    expect(result.invalid).toBe(true);
    expect(result.catalog.size).toBe(0);
  });

  it('loads valid rule files', () => {
    const file = path.join(dir, 'catalog.json');
    fs.writeFileSync(file, JSON.stringify({
      rules: [{ id: 'r1', providerId: 'p1', httpStatus: 429, retryClass: 'bounded' }],
    }), 'utf8');

    const result = readHostErrorCatalogFile(file);
    expect(result.invalid).toBe(false);
    expect(result.catalog.size).toBe(1);
  });
});
