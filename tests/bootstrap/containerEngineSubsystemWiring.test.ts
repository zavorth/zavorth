import { SubsystemRegistry } from '../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { registerContainerEngineSubsystem } from '../../src/bootstrap/containerEngineSubsystemWiring.js';

describe('container engine subsystem wiring', () => {
  it('registers the subsystem exactly once when wired repeatedly', () => {
    const registry = new SubsystemRegistry();

    registerContainerEngineSubsystem(registry, null, null);
    registerContainerEngineSubsystem(registry, null, null);

    expect(registry.list()).toHaveLength(1);
    expect(registry.get('container-engine')).toBeDefined();
  });
});
