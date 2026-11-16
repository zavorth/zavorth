import { SubsystemRegistry } from './SubsystemRegistry.js';
import { TaskRouteSubsystem } from './TaskRouteSubsystem.js';
import { TrustSubsystem, type TrustSubsystemOptions } from './TrustSubsystem.js';
import { ProvidersConfigSubsystem } from './subsystems/ProvidersConfigSubsystem.js';
import { ChannelsConfigSubsystem } from './subsystems/ChannelsConfigSubsystem.js';
import { EcosystemExtensionsSubsystem } from './subsystems/EcosystemExtensionsSubsystem.js';
import { ConnectorsSubsystem } from './subsystems/ConnectorsSubsystem.js';
import { RuntimeGovernanceSubsystem } from './subsystems/RuntimeGovernanceSubsystem.js';
import { ChannelTransportSubsystem } from '../../../channels/application/transport/ChannelTransportSubsystem.js';
import { DocumentSubsystem } from '../../../documents/application/DocumentSubsystem.js';
import { WikiSubsystem } from '../../../memory/application/WikiSubsystem.js';
import { DesktopIslandSubsystem } from '../../../surface/experience/DesktopIslandSubsystem.js';
import type { TaskRouteService } from '../../../providers/infrastructure/llm/TaskRouteService.js';
import {
  ModelPricingSubsystem,
  getSharedModelPricingSubsystem,
  type ModelPricingSubsystemOptions,
} from './subsystems/ModelPricingSubsystem.js';
import { ModelPricingSubsystemPricingAdapter } from './subsystems/ModelPricingSubsystemPricingAdapter.js';
import { bindTokenPricingPort } from '../../pricing/TokenPricingRuntime.js';
import {
  composeProvisioningPorts,
  SandboxProvisioningSubsystem,
} from './subsystems/SandboxProvisioningSubsystem.js';
import type { IContainerRuntimeManager } from '../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

export function createDefaultSubsystemRegistry(options?: {
  routeService?: TaskRouteService;
  scopeId?: string;
  trustOptions?: TrustSubsystemOptions;
  pricingSubsystem?: ModelPricingSubsystem;
  pricingOptions?: ModelPricingSubsystemOptions;
  containerRuntimeManager?: IContainerRuntimeManager | null;
}): SubsystemRegistry {
  const registry = new SubsystemRegistry();
  registry.register(new TaskRouteSubsystem(options || {}));
  registry.register(new TrustSubsystem(options?.trustOptions || {}));
  registry.register(new ProvidersConfigSubsystem());
  registry.register(new ChannelsConfigSubsystem());
  registry.register(new ChannelTransportSubsystem());
  registry.register(new DocumentSubsystem());
  registry.register(new WikiSubsystem());
  registry.register(new DesktopIslandSubsystem());
  registry.register(new EcosystemExtensionsSubsystem());
  registry.register(new ConnectorsSubsystem());
  registry.register(new RuntimeGovernanceSubsystem());
  registry.register(new SandboxProvisioningSubsystem({
    ports: composeProvisioningPorts(options?.containerRuntimeManager ?? null),
  }));
  const pricingSubsystem = options?.pricingSubsystem
    ?? (options?.pricingOptions
      ? new ModelPricingSubsystem(options.pricingOptions)
      : getSharedModelPricingSubsystem());
  registry.register(pricingSubsystem);
  bindTokenPricingPort(new ModelPricingSubsystemPricingAdapter(pricingSubsystem));
  return registry;
}
