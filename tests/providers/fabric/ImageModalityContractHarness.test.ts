import { describe, it, expect } from '@jest/globals';
import { ImageModalityContractHarness } from '../../../src/domain/providers/infrastructure/harness/ImageModalityContractHarness.js';
import type {
  AdapterGenerationOutput,
  IMediaGenerationAdapter,
  MediaGenerationRequest,
} from '../../../src/contracts/core/MediaGenerationContract.js';

function makeOutput(overrides: Partial<AdapterGenerationOutput> = {}): AdapterGenerationOutput {
  return {
    data: Buffer.from('png-bytes'),
    sourceUrl: null,
    contentType: 'image/png',
    sizeBytes: 9,
    providerEvidence: { providerId: 'fake-image', modelId: null },
    ...overrides,
  };
}

function makeImageAdapter(
  generate: (request: MediaGenerationRequest) => Promise<AdapterGenerationOutput[]>,
  adapterId = 'fake-image',
): IMediaGenerationAdapter {
  return { adapterId, supportedModalities: ['image'], generate };
}

describe('ImageModalityContractHarness', () => {
  it('passes a healthy adapter through all five modality checks', async () => {
    const calls: MediaGenerationRequest[] = [];
    const adapter = makeImageAdapter(async (request) => {
      calls.push(request);
      return [makeOutput()];
    });

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      modelId: 'fake-model',
      timeoutMs: 1_000,
    });

    expect(report.contractVersion).toBe('zavorth-image-modality-ruler/1');
    expect(report.providerId).toBe('fake-provider');
    expect(report.adapterId).toBe('fake-image');
    expect(report.allPassed).toBe(true);
    expect(report.passedCount).toBe(5);
    expect(report.failedCount).toBe(0);
    expect(report.summary).toContain('PASSED');
    expect(report.checks.map((check) => check.id)).toEqual([
      'egress_guard',
      'generation_request',
      'delivery_format',
      'error_mapping',
      'timeout_budget',
    ]);

    expect(calls).toHaveLength(2);
    expect(String(calls[1]?.providerHints?.model)).toMatch(/^invalid/);
    const errorMapping = report.checks.find((check) => check.id === 'error_mapping');
    expect(errorMapping?.passed).toBe(true);
  });

  it('fails generation and delivery checks when the provider throws', async () => {
    const adapter = makeImageAdapter(async () => {
      throw new Error('renderer exploded');
    });

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      timeoutMs: 1_000,
    });

    expect(report.allPassed).toBe(false);
    const failed = report.checks.filter((check) => !check.passed).map((check) => check.id);
    expect(failed).toEqual(['generation_request', 'delivery_format']);
    const generation = report.checks.find((check) => check.id === 'generation_request');
    expect(generation?.error).toContain('renderer exploded');
    const errorMapping = report.checks.find((check) => check.id === 'error_mapping');
    expect(errorMapping?.passed).toBe(true);
    expect(String(errorMapping?.details?.capturedErrorMessage)).toContain('renderer exploded');
  });

  it('fails the delivery format check when outputs carry no usable payload', async () => {
    const adapter = makeImageAdapter(async () => [
      makeOutput({ data: null, sourceUrl: null, contentType: 'text/html' }),
    ]);

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      timeoutMs: 1_000,
    });

    const failed = report.checks.filter((check) => !check.passed).map((check) => check.id);
    expect(failed).toEqual(['delivery_format']);
    expect(report.allPassed).toBe(false);
  });

  it('fails generation and delivery checks when the provider returns no outputs', async () => {
    const adapter = makeImageAdapter(async () => []);

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      timeoutMs: 1_000,
    });

    const failed = report.checks.filter((check) => !check.passed).map((check) => check.id);
    expect(failed).toEqual(['generation_request', 'delivery_format']);
    const generation = report.checks.find((check) => check.id === 'generation_request');
    expect(generation?.error).toContain('no image outputs');
  });

  it('fails closed when a provider hangs past the wall-clock budget', async () => {
    const adapter = makeImageAdapter(() => new Promise(() => {}));

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      timeoutMs: 25,
    });

    expect(report.allPassed).toBe(false);
    const failed = report.checks.filter((check) => !check.passed).map((check) => check.id);
    expect(failed).toEqual(['generation_request', 'delivery_format', 'timeout_budget']);
    const generation = report.checks.find((check) => check.id === 'generation_request');
    expect(generation?.error).toContain('exceeded the 25ms budget');
  });

  it('blocks private egress targets unless the env override is set', async () => {
    const adapter = makeImageAdapter(async () => [makeOutput()]);
    const previous = process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
    delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;

    try {
      const blocked = await new ImageModalityContractHarness().execute({
        providerId: 'fake-provider',
        adapter,
        baseUrl: 'http://127.0.0.1:9',
        timeoutMs: 1_000,
      });
      const egressBlocked = blocked.checks.find((check) => check.id === 'egress_guard');
      expect(egressBlocked?.passed).toBe(false);
      expect(blocked.allPassed).toBe(false);

      process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = 'true';
      const allowed = await new ImageModalityContractHarness().execute({
        providerId: 'fake-provider',
        adapter,
        baseUrl: 'http://127.0.0.1:9',
        timeoutMs: 1_000,
      });
      const egressAllowed = allowed.checks.find((check) => check.id === 'egress_guard');
      expect(egressAllowed?.passed).toBe(true);
    } finally {
      if (previous === undefined) {
        delete process.env.ALLOW_PRIVATE_PROVIDER_TARGETS;
      } else {
        process.env.ALLOW_PRIVATE_PROVIDER_TARGETS = previous;
      }
    }
  });

  it('skips the negative error probe on request without losing the check', async () => {
    const calls: MediaGenerationRequest[] = [];
    const adapter = makeImageAdapter(async (request) => {
      calls.push(request);
      return [makeOutput()];
    });

    const report = await new ImageModalityContractHarness().execute({
      providerId: 'fake-provider',
      adapter,
      timeoutMs: 1_000,
      skipErrorProbe: true,
    });

    expect(calls).toHaveLength(1);
    const errorMapping = report.checks.find((check) => check.id === 'error_mapping');
    expect(errorMapping?.passed).toBe(true);
    expect(errorMapping?.details?.skipped).toBe(true);
    expect(report.allPassed).toBe(true);
  });
});
