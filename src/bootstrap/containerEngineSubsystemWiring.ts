/**
 * ContainerEngineSubsystem wiring.
 *
 * Registers the ContainerEngineSubsystem into a SubsystemRegistry so that
 * the system_config meta-tool can read and steer the CRM container engine
 * through natural language (e.g. "qual engine está ativa?", "troque para
 * podman").
 *
 * This is called after registerCrmServices() has created the CRM and engine
 * registry. The SubsystemRegistry instance must be shared with the
 * SystemConfigTool (see selfConfigWiring.ts) so that both sides see the same
 * registered subsystems.
 */
import { SubsystemRegistry } from '../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { ContainerEngineSubsystem } from '../domain/container-runtime/application/ContainerEngineSubsystem.js';
import type { IContainerRuntimeManager } from '../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { IEngineRegistry } from '../domain/container-runtime/domain/ports/IEngineRegistry.js';

export function registerContainerEngineSubsystem(
  subsystemRegistry: SubsystemRegistry,
  crm: IContainerRuntimeManager | null,
  engineRegistry: IEngineRegistry | null,
): void {
  const subsystem = new ContainerEngineSubsystem(crm, engineRegistry);
  if (subsystemRegistry.get(subsystem.id)) {
    return;
  }

  subsystemRegistry.register(subsystem);
}
