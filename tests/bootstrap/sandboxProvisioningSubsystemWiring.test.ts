import { SubsystemRegistry } from '../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { registerSandboxProvisioningSubsystem } from '../../src/bootstrap/sandboxProvisioningSubsystemWiring.js';

describe('sandbox provisioning subsystem wiring', () => {
  it('registers the governed subsystem exactly once', () => {
    const registry = new SubsystemRegistry();

    registerSandboxProvisioningSubsystem(registry, null);
    registerSandboxProvisioningSubsystem(registry, null);

    expect(registry.list()).toHaveLength(1);
    expect(registry.get('sandbox-provisioning')).toBeDefined();
  });
});
