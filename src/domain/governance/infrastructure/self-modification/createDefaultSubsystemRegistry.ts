import { SubsystemRegistry } from './SubsystemRegistry.js';
import { TaskRouteSubsystem } from './TaskRouteSubsystem.js';
import { TrustSubsystem, type TrustSubsystemOptions } from './TrustSubsystem.js';
import { ProvidersConfigSubsystem } from './subsystems/ProvidersConfigSubsystem.js';
import { ChannelsConfigSubsystem } from './subsystems/ChannelsConfigSubsystem.js';
import { EcosystemExtensionsSubsystem } from './subsystems/EcosystemExtensionsSubsystem.js';
import { RuntimeGovernanceSubsystem } from './subsystems/RuntimeGovernanceSubsystem.js';
import { ModelPricingSubsystem, type ModelPricingSubsystemOptions } from './subsystems/ModelPricingSubsystem.js';
import { ModelFoldersSubsystem } from './subsystems/ModelFoldersSubsystem.js';
import { SparksSubsystem } from './subsystems/SparksSubsystem.js';
import { SandboxProvisioningSubsystem } from './subsystems/SandboxProvisioningSubsystem.js';
import type { TaskRouteService } from '../../../providers/infrastructure/llm/TaskRouteService.js';

export function createDefaultSubsystemRegistry(options?: {
  routeService?: TaskRouteService;
  scopeId?: string;
  trustOptions?: TrustSubsystemOptions;
  pricingOptions?: ModelPricingSubsystemOptions;
}): SubsystemRegistry {
  const registry = new SubsystemRegistry();
  registry.register(new TaskRouteSubsystem(options || {}));
  registry.register(new TrustSubsystem(options?.trustOptions || {}));
  registry.register(new ProvidersConfigSubsystem());
  registry.register(new ChannelsConfigSubsystem());
  registry.register(new EcosystemExtensionsSubsystem());
  registry.register(new RuntimeGovernanceSubsystem());
  registry.register(new ModelPricingSubsystem(options?.pricingOptions));
  registry.register(new ModelFoldersSubsystem());
  registry.register(new SparksSubsystem());
  // P8/S7: governed chat-first provisioning of the sandbox sibling boxes
  // (detect gap -> propose in chat -> approve -> docker pull + probe ->
  // persist receipt -> live delegation cards; rollback tears the box down).
  registry.register(new SandboxProvisioningSubsystem());
  return registry;
}
