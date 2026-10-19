import { describe, expect, it, beforeEach } from '@jest/globals';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { registerSurfaceRuntimeFactories } from '../../src/bootstrap/surfaceRuntimeFactories.js';
import { ZavorthTransactionModelConsentResolver } from '../../src/domain/governance/infrastructure/transaction/ZavorthTransactionModelConsentResolver.js';
import { ZavorthTransactionModelIntentExtractor } from '../../src/domain/governance/infrastructure/transaction/ZavorthTransactionModelIntentExtractor.js';

describe('JIT circuit production wiring (bootstrap composition)', () => {
  it('resolves the model-driven consent resolver from the container', () => {
    registerSurfaceRuntimeFactories({
      foundation: {} as never,
      botGateway: {} as never,
    });
    const resolved = ServiceRegistry.resolve(ServiceTokens.JitConsentResolver);
    // The ServiceRegistry returns a lazy Proxy; behavioral assertion:
    expect(typeof resolved.resolveConsent).toBe('function');
  });

  it('resolves the model-driven intent extractor from the container', () => {
    registerSurfaceRuntimeFactories({
      foundation: {} as never,
      botGateway: {} as never,
    });
    const resolved = ServiceRegistry.resolve(ServiceTokens.JitIntentExtractor);
    expect(typeof resolved.extract).toBe('function');
  });

  it('delegates consent resolution to the live adapter through the proxy', async () => {
    registerSurfaceRuntimeFactories({
      foundation: {} as never,
      botGateway: {} as never,
    });
    const resolved = ServiceRegistry.resolve(ServiceTokens.JitConsentResolver);
    // The proxy delegates resolveConsent to the underlying adapter —
    // calling it exercises the full model-driven path (fail-closed without
    // a real model, which is the honest behavior in a unit test).
    const resolution = await resolved.resolveConsent({
      text: 'pode mandar',
      decisionSummary: { actionLabel: 'test' },
    });
    expect(resolution.resolved).toBe(false); // fail-closed without a real model
    expect(resolution.choice).toBe('deny');
  });
});
