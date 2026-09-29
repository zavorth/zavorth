import { ServiceRegistry, type ServiceResolver } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';

describe('ServiceRegistry factories', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('resolves a factory lazily on first get and caches the instance', () => {
    const factory = jest.fn(() => ({ marker: 'resolved' }));
    ServiceRegistry.registerFactory(ServiceTokens.MemoryService, factory);

    expect(factory).not.toHaveBeenCalled();
    const first = ServiceRegistry.get(ServiceTokens.MemoryService);
    const second = ServiceRegistry.get(ServiceTokens.MemoryService);

    expect(first).toBe(second);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('resolves nested dependencies through the resolver view', () => {
    ServiceRegistry.registerFactory(ServiceTokens.GatewaySessionStoreService, () => ({ marker: 'store' }));
    ServiceRegistry.registerFactory(ServiceTokens.GatewaySessionService, (resolver: ServiceResolver) => ({
      store: resolver.get(ServiceTokens.GatewaySessionStoreService),
    }));

    const session = ServiceRegistry.get(ServiceTokens.GatewaySessionService) as { store: { marker: string } };

    expect(session.store.marker).toBe('store');
  });

  it('throws a clear error on circular factory dependencies', () => {
    ServiceRegistry.registerFactory(ServiceTokens.GatewaySessionService, (resolver: ServiceResolver) =>
      resolver.get(ServiceTokens.GatewaySessionReadModelService));
    ServiceRegistry.registerFactory(ServiceTokens.GatewaySessionReadModelService, (resolver: ServiceResolver) =>
      resolver.get(ServiceTokens.GatewaySessionService));

    expect(() => ServiceRegistry.get(ServiceTokens.GatewaySessionService)).toThrow(/Circular service dependency/);
    expect(ServiceRegistry.has(ServiceTokens.GatewaySessionService)).toBe(true);
  });

  it('rejects duplicate factory or instance registration for the same token', () => {
    ServiceRegistry.registerFactory(ServiceTokens.MemoryService, () => ({}));

    expect(() => ServiceRegistry.registerFactory(ServiceTokens.MemoryService, () => ({}))).toThrow(/Duplicate/);
    expect(() => ServiceRegistry.register(ServiceTokens.MemoryService, {})).toThrow(/Duplicate/);
  });

  it('attaches disposers to resolved instances and runs them on disposeAll', () => {
    const onDispose = jest.fn();
    ServiceRegistry.registerFactory(ServiceTokens.MemoryService, () => ({ marker: 'resolved' }));
    ServiceRegistry.get(ServiceTokens.MemoryService);
    ServiceRegistry.attachDisposable(ServiceTokens.MemoryService, onDispose);
    ServiceRegistry.attachDisposable(ServiceTokens.MemoryService, onDispose);

    ServiceRegistry.disposeAll();

    expect(onDispose).toHaveBeenCalledTimes(1);
  });

  it('clears unresolved factories on disposeAll and resetForTests', () => {
    const factory = jest.fn(() => ({}));
    ServiceRegistry.registerFactory(ServiceTokens.MemoryService, factory);
    ServiceRegistry.disposeAll();

    expect(() => ServiceRegistry.get(ServiceTokens.MemoryService)).toThrow(/Service not found/);
  });
});
