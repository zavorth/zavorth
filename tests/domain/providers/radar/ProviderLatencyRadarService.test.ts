import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ProviderLatencyRadarService } from '../../../../src/domain/providers/application/services/ProviderLatencyRadarService.js';

describe('ProviderLatencyRadarService', () => {
  let service: ProviderLatencyRadarService;

  beforeEach(() => {
    service = new ProviderLatencyRadarService();
    vi.restoreAllMocks();
  });

  it('exposes known default provider endpoints', () => {
    const endpoints = service.getKnownEndpoints();
    expect(endpoints.openai).toBeDefined();
    expect(endpoints.anthropic).toBeDefined();
    expect(endpoints.google).toBeDefined();
    expect(endpoints.ollama).toBeDefined();
    expect(endpoints.groq).toBeDefined();
  });

  it('correctly calculates status thresholds', () => {
    expect(service.calculateStatus(50)).toBe('optimal');
    expect(service.calculateStatus(250)).toBe('optimal');
    expect(service.calculateStatus(251)).toBe('moderate');
    expect(service.calculateStatus(800)).toBe('moderate');
    expect(service.calculateStatus(850)).toBe('slow');
    expect(service.calculateStatus(-1)).toBe('offline');
    expect(service.calculateStatus(100, true)).toBe('offline');
  });

  it('probes a provider successfully and estimates TTFT', async () => {
    // Mock global fetch
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK'
    });
    vi.stubGlobal('fetch', mockFetch);

    const metric = await service.probeProvider('openai');
    expect(metric.providerId).toBe('openai');
    expect(metric.providerName).toBe('OpenAI');
    expect(metric.latencyMs).toBeGreaterThanOrEqual(1);
    expect(metric.estimatedTtftMs).toBeGreaterThanOrEqual(metric.latencyMs);
    expect(metric.status).toBe('optimal');

    // Should be cached
    const cached = service.getCachedMetric('openai');
    expect(cached).toBeDefined();
    expect(cached?.endpointUrl).toBe(metric.endpointUrl);
  });

  it('handles network failure gracefully and marks status as offline', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('Connection refused'));
    vi.stubGlobal('fetch', mockFetch);

    const metric = await service.probeProvider('ollama');
    expect(metric.providerId).toBe('ollama');
    expect(metric.status).toBe('offline');
    expect(metric.error).toContain('Connection refused');
    expect(metric.estimatedTtftMs).toBe(-1);
  });

  it('probes multiple providers concurrently', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200
    });
    vi.stubGlobal('fetch', mockFetch);

    const results = await service.probeAllActiveProviders(['openai', 'anthropic', 'google']);
    expect(results).toHaveLength(3);
    expect(results.map(r => r.providerId)).toEqual(expect.arrayContaining(['openai', 'anthropic', 'google']));
  });
});
