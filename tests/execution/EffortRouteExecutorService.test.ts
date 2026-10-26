import { EffortRouteExecutorService } from '../../src/domain/execution/execution/EffortRouteExecutorService.js';
import type { EffortRouterInput } from '../../src/domain/execution/execution/EffortRouterService.js';

describe('EffortRouteExecutorService', () => {
  it('prefers and executes available api route over script and browser', async () => {
    const mockBrowser = { execute: jest.fn() };
    const mockScript = { run: jest.fn() };
    const mockApi = jest.fn(async () => ({ ok: true, summary: 'API query returned payload.' }));

    const executor = new EffortRouteExecutorService({
      browserTool: mockBrowser,
      appScriptService: mockScript,
      apiExecutor: mockApi,
    });

    const input: EffortRouterInput = {
      candidates: [
        { id: 'browser-check', kind: 'browser', label: 'Browser check', available: true, confidence: 0.9, estimatedLatencyMs: 1500, estimatedCost: 0.3, mutation: false },
        { id: 'script-check', kind: 'script', label: 'Script check', available: true, confidence: 0.85, estimatedLatencyMs: 200, estimatedCost: 0.1, mutation: false },
        { id: 'api-check', kind: 'api', label: 'API check', available: true, confidence: 0.95, estimatedLatencyMs: 50, estimatedCost: 0.01, mutation: false },
      ],
    };

    const result = await executor.routeAndExecute(input);

    expect(result.ok).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.routeKind).toBe('api');
    expect(result.routeId).toBe('api-check');
    expect(mockApi).toHaveBeenCalledTimes(1);
    expect(mockBrowser.execute).not.toHaveBeenCalled();
    expect(mockScript.run).not.toHaveBeenCalled();
    expect(result.receipt.routeKind).toBe('api');
  });

  it('routes to script when api is unavailable', async () => {
    const mockBrowser = { execute: jest.fn() };
    const mockScript = {
      run: jest.fn(async () => ({
        ok: true,
        status: 'executed' as const,
        summary: 'CLI script finished.',
        stdout: 'CLI output',
        stderr: '',
        executionId: 'exec-123',
        adapterId: 'script-task',
        receipt: {
          id: 'receipt-1',
          createdAt: new Date().toISOString(),
          target: null,
          sourceSurface: null,
          actorId: null,
          approved: false,
          liveExecution: true,
          authorizationDigest: null,
        },
      })),
    };

    const executor = new EffortRouteExecutorService({
      browserTool: mockBrowser,
      appScriptService: mockScript,
    });

    const input: EffortRouterInput = {
      candidates: [
        { id: 'browser-task', kind: 'browser', label: 'Browser DOM', available: true, confidence: 0.9, estimatedLatencyMs: 1200, estimatedCost: 0.3, mutation: false },
        { id: 'script-task', kind: 'script', label: 'CLI script', available: true, confidence: 0.85, estimatedLatencyMs: 200, estimatedCost: 0.1, mutation: false },
      ],
    };

    const result = await executor.routeAndExecute(input);

    expect(result.ok).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.routeKind).toBe('script');
    expect(result.routeId).toBe('script-task');
    expect(mockScript.run).toHaveBeenCalledTimes(1);
    expect(mockBrowser.execute).not.toHaveBeenCalled();
  });

  it('routes to browser when api and script are unavailable, and propagates instanceProfile', async () => {
    const mockBrowser = {
      execute: jest.fn(async () => ({
        success: true,
        message: 'Browser navigated to dashboard and verified metrics.',
        data: { metricValue: 42 },
      })),
    };

    const executor = new EffortRouteExecutorService({
      browserTool: mockBrowser,
    });

    const input: EffortRouterInput = {
      candidates: [
        { id: 'browser-panel', kind: 'browser', label: 'Verify panel number', available: true, confidence: 0.92, estimatedLatencyMs: 1800, estimatedCost: 0.4, mutation: false },
      ],
    };

    const result = await executor.routeAndExecute(input, {
      instanceProfile: 'work',
      actionPayload: { action: 'navigate', url: 'https://example.com/panel' },
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.routeKind).toBe('browser');
    expect(result.routeId).toBe('browser-panel');
    expect(mockBrowser.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'navigate',
        url: 'https://example.com/panel',
        instanceProfile: 'work',
      }),
      expect.objectContaining({
        sessionId: 'work',
      }),
    );
    expect(result.receipt.status).toBe('completed');
    expect(result.receipt.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('requires operator approval when policy mandates require_owner_approval and no approvalId is provided', async () => {
    const mockBrowser = { execute: jest.fn() };
    const executor = new EffortRouteExecutorService({ browserTool: mockBrowser });

    const input: EffortRouterInput = {
      candidates: [
        { id: 'browser-mutation', kind: 'browser', label: 'Mutating browser action', available: true, confidence: 0.9, estimatedLatencyMs: 1000, estimatedCost: 0.5, mutation: true },
      ],
      riskCategory: 'banking-or-payment',
      mutationRequested: true,
      postureSource: { getPosture: () => 'approval' },
    };

    const result = await executor.routeAndExecute(input);

    expect(result.ok).toBe(false);
    expect(result.status).toBe('approval_required');
    expect(mockBrowser.execute).not.toHaveBeenCalled();
    expect(result.summary).toContain('requires explicit operator approval');
  });

  it('blocks execution when risk policy denies the route', async () => {
    const mockBrowser = { execute: jest.fn() };
    const executor = new EffortRouteExecutorService({ browserTool: mockBrowser });

    const input: EffortRouterInput = {
      candidates: [
        { id: 'browser-mutation', kind: 'browser', label: 'Blocked route', available: true, confidence: 0.9, estimatedLatencyMs: 1000, estimatedCost: 0.5, mutation: true },
      ],
      riskCategory: 'banking-or-payment',
      mutationRequested: true,
      postureSource: { getPosture: () => 'blocked' },
    };

    const result = await executor.routeAndExecute(input);

    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
    expect(mockBrowser.execute).not.toHaveBeenCalled();
  });
});
