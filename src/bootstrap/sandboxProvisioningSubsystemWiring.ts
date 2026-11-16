import type { IContainerRuntimeManager } from '../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import {
  composeProvisioningPorts,
  SandboxProvisioningSubsystem,
} from '../domain/governance/infrastructure/self-modification/subsystems/SandboxProvisioningSubsystem.js';
import type { SubsystemRegistry } from '../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';

/**
 * Registers governed sandbox provisioning in the shared subsystem registry.
 * Registration is idempotent so repeated bootstrap calls cannot replace a
 * live subsystem with a second instance.
 */
export function registerSandboxProvisioningSubsystem(
  subsystemRegistry: SubsystemRegistry,
  crm: IContainerRuntimeManager | null,
): void {
  const existing = subsystemRegistry.get('sandbox-provisioning');
  if (existing) {
    return;
  }
  subsystemRegistry.register(new SandboxProvisioningSubsystem({
    ports: composeProvisioningPorts(crm),
  }));
}
