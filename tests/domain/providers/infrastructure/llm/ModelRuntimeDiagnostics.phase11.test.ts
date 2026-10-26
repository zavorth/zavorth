import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ModelRuntimeDiagnosticsService } from '../../../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';
import { ProviderHotPathCircuitBreaker } from '../../../../../src/domain/providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { FabricResilienceTelemetry } from '../../../../../src/domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';
import {
  getFabricResilienceRuntime,
  resetFabricResilienceRuntimeForTests,
} from '../../../../../src/domain/providers/infrastructure/fabric/FabricResilienceRuntime.js';
import { runModelRuntimeDoctor } from '../../../../../src/presentation/cli/ZavorthCliModelRuntimeDoctor.js';
import { renderModelRuntimeDiagnosticsReport } from '../../../../../src/presentation/cli/doctor/ModelRuntimeDiagnosticsReport.js';
import type { RuntimeRouteResolverDeps } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';

function pluginStyleResolverDeps(preferred: string): RuntimeRouteResolverDeps {
  return {
    preferredProviderName: () => preferred,
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => ({
      providerName: providerId,
      runtimeSupported: true,
      adapterKind: 'openai_compatible',
      baseUrl: `https://api.${providerId}.test/v1`,
      modelName: `${providerId}/default`,
      apiKey: 'live-secret-value-DO-NOT-LEAK',
    }),
    resolveDefaultModel: (providerId) => `${providerId}/default`,
    resolveSelection: () => ({ providerId: preferred, modelId: null }),
    lookupModelDefinition: () => null,
    lookupRegisteredProvider: (providerId) => ({
      id: providerId,
      name: providerId,
      category: 'cloud',
      envKey: `${providerId.toUpperCase()}_API_KEY`,
      protocol: 'openai_compatible',
      runtimeSupported: true,
      custom: false,
      apiKeyEnv: `${providerId.toUpperCase()}_API_KEY`,
      baseUrl: `https://api.${providerId}.test/v1`,
    }),
    observedToolCalling: () => 'unknown',
    now: () => new Date('2026-06-01T00:00:00.000Z'),
  };
}

function engineWith(preferred: string): LlmRuntimeService {
  return new LlmRuntimeService(preferred, {
    routeResolver: new RuntimeRouteResolver(pluginStyleResolverDeps(preferred)),
  });
}

function engineWithoutProvider(): LlmRuntimeService {
  const resolver = new RuntimeRouteResolver({
    ...pluginStyleResolverDeps(''),
    preferredProviderName: () => '',
    resolveSelection: () => ({ providerId: null, modelId: null }),
  });
  return new LlmRuntimeService(undefined, { routeResolver: resolver });
}

describe('ModelRuntimeDiagnosticsService (Phase 11)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    resetFabricResilienceRuntimeForTests();
  });

  afterEach(() => {
    process.env = { ...envBackup };
    defaultLlmRuntimeTelemetryService.clear();
    ProviderHotPathCircuitBreaker.resetInstanceForTests();
    resetFabricResilienceRuntimeForTests();
  });

  it('reports the canonical route with capabilities and evidence, secret-free', () => {
    process.env.TEST_ONLY_KEY = 'never-exposed';
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });

    const route = diagnostics.describeRoute();

    expect(route.ok).toBe(true);
    expect(route.route?.providerId).toBe('openrouter');
    expect(route.route?.credentialRef).toBe('env:OPENROUTER_API_KEY');
    expect(route.capabilityEvidence?.length).toBeGreaterThan(0);
    expect(route.capabilityEvidence?.some((entry) => entry.capability === 'tools')).toBe(true);

    const snapshot = JSON.stringify(diagnostics.snapshot());
    expect(snapshot).not.toContain('live-secret-value-DO-NOT-LEAK');
    expect(snapshot).not.toContain('never-exposed');
    expect(snapshot).toContain('env:OPENROUTER_API_KEY');
  });

  it('degrades to a classified route failure (never throws)', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWithoutProvider() });

    const route = diagnostics.describeRoute();

    expect(route.ok).toBe(false);
    expect(route.failureClass).toBeDefined();
    expect(route.message).toMatch(/provider/i);
    // The next step is presentation: the unified failure composition owns it.
    expect((route as { nextStep?: string }).nextStep).toBeUndefined();
  });

  it('describes failures with taxonomy, retryability and bounded delay', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });

    const auth = diagnostics.describeFailure(Object.assign(new Error('HTTP 401'), { status: 401 }));
    expect(auth.failureClass).toBe('authentication');
    expect(auth.retryable).toBe(false);
    expect(auth.fallbackEligible).toBe(false);
    expect(auth.retryDelayMs).toBe(0);

    const throttled = diagnostics.describeFailure(
      Object.assign(new Error('HTTP 429'), { status: 429, retryAfterMs: 1200 }),
    );
    expect(throttled.failureClass).toBe('rate_limited');
    expect(throttled.retryable).toBe(true);
    expect(throttled.retryDelayMs).toBe(1200);
  });

  it('aggregates connectivity metrics per surface from canonical telemetry', () => {
    defaultLlmRuntimeTelemetryService.recordAttempt({
      requestedProviderName: 'openrouter',
      primaryProviderName: 'openrouter',
      providerName: 'openrouter',
      modelName: 'openrouter/default',
      status: 'succeeded',
      fallback: false,
      fallbackAllowed: true,
      durationMs: 120,
      surface: 'cli',
      runId: 'run-a',
    });
    defaultLlmRuntimeTelemetryService.recordAttempt({
      requestedProviderName: 'openrouter',
      primaryProviderName: 'openrouter',
      providerName: 'openrouter',
      modelName: 'openrouter/default',
      status: 'failed',
      fallback: true,
      fallbackAllowed: true,
      durationMs: 90,
      error: 'redacted',
      surface: 'dashboard',
      runId: 'run-b',
    });

    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });
    const metrics = diagnostics.surfaceMetrics();

    expect(metrics.map((metric) => metric.surface).sort()).toEqual(['cli', 'dashboard']);
    const cli = metrics.find((metric) => metric.surface === 'cli')!;
    expect(cli.succeeded).toBe(1);
    expect(cli.providers).toContain('openrouter');
    expect(cli.lastAttemptAt).toBeTruthy();
    const dashboard = metrics.find((metric) => metric.surface === 'dashboard')!;
    expect(dashboard.failed).toBe(1);
    expect(dashboard.fallbackAttempts).toBe(1);

    const snapshot = diagnostics.snapshot();
    expect(snapshot.telemetry.totalAttempts).toBe(2);
    expect(snapshot.surfaces).toHaveLength(2);
  });

  it('records breaker state in the snapshot', async () => {
    const breaker = ProviderHotPathCircuitBreaker.getInstance();
    for (let i = 0; i < 3; i += 1) {
      await breaker.recordFailure('openrouter', new Error('boom'));
    }
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: engineWith('openrouter'),
      circuitBreaker: breaker,
    });

    const snapshot = diagnostics.snapshot();
    const openrouter = snapshot.circuitBreakers.find((entry) => entry.providerName === 'openrouter');
    expect(openrouter?.state).toBe('OPEN');
  });

  it('renders a human report without secrets', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });
    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());

    expect(report).toContain('Model Runtime Diagnostics');
    expect(report).toContain('openrouter / openrouter/default');
    expect(report).toContain('credential: env:OPENROUTER_API_KEY');
    expect(report).toContain('Provider plugins:');
    expect(report).toContain('(none registered)');
    expect(report).toContain('Circuit breakers:');
    expect(report).toContain('Surfaces:');
    expect(report).not.toContain('live-secret-value-DO-NOT-LEAK');
  });

  it('exposes fabric resilience events and counts in the snapshot', () => {
    const fabricTelemetry = new FabricResilienceTelemetry({ now: () => 1_000 });
    fabricTelemetry.record({
      type: 'circuit.transition',
      key: 'acme::tts-a',
      providerId: 'acme',
      adapterId: 'tts-a',
      from: 'CLOSED',
      to: 'OPEN',
      reason: 'threshold_reached',
      consecutiveFailures: 3,
    });
    fabricTelemetry.record({
      type: 'failover.proposed',
      modality: 'chat',
      reason: 'provider_unavailable',
      fromKey: 'acme::llm',
      toKey: 'beta::chat-1',
      advisory: true,
      retryAfterMs: 1200,
    });
    fabricTelemetry.record({
      type: 'failover.unavailable',
      modality: 'speech',
      reason: 'provider_unavailable',
      considered: ['acme::tts-a'],
    });
    fabricTelemetry.record({ type: 'routing.advisory', note: 'Fabric routing is disabled by default.' });

    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: engineWith('openrouter'),
      fabricTelemetry,
    });

    const snapshot = diagnostics.snapshot();
    expect(snapshot.fabricResilience.counts).toEqual({
      transitions: 1,
      failoverProposed: 1,
      failoverUnavailable: 1,
      routingAdvisory: 1,
    });
    expect(snapshot.fabricResilience.recent).toHaveLength(4);
    expect(snapshot.fabricResilience.recent[0]).toMatchObject({ type: 'circuit.transition' });
  });

  it('defaults the fabric telemetry to the runtime singleton', () => {
    getFabricResilienceRuntime().telemetry.record({
      type: 'routing.advisory',
      note: 'Failover was requested, but routing is disabled by default.',
    });

    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });

    expect(diagnostics.snapshot().fabricResilience.counts.routingAdvisory).toBe(1);
  });

  it('caps the fabric resilience window at the 20 newest events', () => {
    const fabricTelemetry = new FabricResilienceTelemetry({ now: () => 1_000 });
    for (let i = 0; i < 25; i += 1) {
      fabricTelemetry.record({ type: 'routing.advisory', note: `advisory-${i}` });
    }
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: engineWith('openrouter'),
      fabricTelemetry,
    });

    const recent = diagnostics.snapshot().fabricResilience.recent;
    expect(recent).toHaveLength(20);
    expect(recent[0]).toMatchObject({ type: 'routing.advisory', note: 'advisory-5' });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());
    expect(report).toContain('advisory-24');
    expect(report).not.toContain('advisory-4');
  });

  it('renders a concise, secret-free fabric resilience section', () => {
    const fabricTelemetry = new FabricResilienceTelemetry({ now: () => 1_000 });
    fabricTelemetry.record({
      type: 'circuit.transition',
      key: 'acme::tts-a',
      providerId: 'acme',
      adapterId: 'tts-a',
      from: 'CLOSED',
      to: 'OPEN',
      reason: 'threshold_reached',
      consecutiveFailures: 3,
    });
    fabricTelemetry.record({
      type: 'failover.proposed',
      modality: 'chat',
      reason: 'rate_limited',
      fromKey: 'acme::llm',
      toKey: 'beta::chat-1',
      advisory: true,
      retryAfterMs: 1200,
    });
    fabricTelemetry.record({
      type: 'routing.advisory',
      note: 'Failover was requested for modality "chat" (api_key=fake-key-for-test), but routing is disabled.',
    });
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: engineWith('openrouter'),
      fabricTelemetry,
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());

    expect(report).toContain('Fabric resilience:');
    // Phase U5: the events read as sentences for the operator, still
    // carrying the ids, states and reasons the diagnostics guarantee.
    expect(report).toContain('Circuit breaker for acme::tts-a moved from CLOSED to OPEN (threshold_reached, 3 consecutive failure(s)).');
    expect(report).toContain('Failover proposed for chat: acme::llm -> beta::chat-1 (rate_limited, advisory, retry in 1s).');
    expect(report).toContain('Routing advisory:');
    // Ids/reasons only: the note's credential assignment is redacted, the
    // raw key value never reaches the rendered report.
    expect(report).toContain('[redacted-secret]');
    expect(report).not.toContain('fake-key-for-test');
    expect(report).not.toContain('live-secret-value-DO-NOT-LEAK');
  });
});

describe('zavorth doctor model-runtime (Phase 11 CLI)', () => {
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

  afterEach(() => {
    logSpy.mockClear();
  });

  afterAll(() => {
    logSpy.mockRestore();
  });

  it('prints the report and exits 0 when the route resolves', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWith('openrouter') });
    const exitCode = runModelRuntimeDoctor([], diagnostics);
    expect(exitCode).toBe(0);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Model Runtime Diagnostics'));
  });

  it('prints JSON with --json and exits 1 when the route is unresolvable', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: engineWithoutProvider() });
    const exitCode = runModelRuntimeDoctor(['--json'], diagnostics);
    expect(exitCode).toBe(1);
    const printed = String(logSpy.mock.calls[0]?.[0] ?? '');
    const parsed = JSON.parse(printed) as { contractVersion: string; route: { ok: boolean } };
    expect(parsed.contractVersion).toBe('model-runtime-diagnostics/v1');
    expect(parsed.route.ok).toBe(false);
  });
});
