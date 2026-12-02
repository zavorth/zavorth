import { SubsystemRegistry } from './SubsystemRegistry.js';
import { TaskRouteSubsystem } from './TaskRouteSubsystem.js';
import { TrustSubsystem, type TrustSubsystemOptions } from './TrustSubsystem.js';
import { ProvidersConfigSubsystem } from './subsystems/ProvidersConfigSubsystem.js';
import { ChannelsConfigSubsystem } from './subsystems/ChannelsConfigSubsystem.js';
import { EcosystemExtensionsSubsystem } from './subsystems/EcosystemExtensionsSubsystem.js';
import { ConnectorsSubsystem } from './subsystems/ConnectorsSubsystem.js';
import { RuntimeGovernanceSubsystem } from './subsystems/RuntimeGovernanceSubsystem.js';
import { SurfacesConfigSubsystem } from './subsystems/SurfacesConfigSubsystem.js';
import { ChannelTransportSubsystem } from '../../../channels/application/transport/ChannelTransportSubsystem.js';
import { DocumentSubsystem } from '../../../documents/application/DocumentSubsystem.js';
import { WikiSubsystem } from '../../../memory/application/WikiSubsystem.js';
import { DesktopIslandSubsystem } from '../../../surface/experience/DesktopIslandSubsystem.js';
import { VoiceConsentService } from '../../../channels/voice/VoiceConsentService.js';
import { VoiceDictationSubsystem } from '../../../channels/voice/VoiceDictationSubsystem.js';
import { VoiceHotkeyService } from '../../../channels/voice/VoiceHotkeyService.js';
import { createVoiceConsentFileStorage } from '../../../channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js';
import { VoiceDictationReadinessService } from '../../../channels/infrastructure/adapters/voice/VoiceDictationReadinessService.js';
import { createVoiceHotkeyFileStorage } from '../../../channels/infrastructure/adapters/voice/VoiceHotkeyFileStorage.js';
import { VOICE_DICTATION_OPERATOR_ID } from '../../../../contracts/voice/VoiceDictationContract.js';
import type { TaskRouteService } from '../../../providers/infrastructure/llm/TaskRouteService.js';
import {
  ModelPricingSubsystem,
  getSharedModelPricingSubsystem,
  type ModelPricingSubsystemOptions,
} from './subsystems/ModelPricingSubsystem.js';
import { ModelPricingSubsystemPricingAdapter } from './subsystems/ModelPricingSubsystemPricingAdapter.js';
import { bindTokenPricingPort } from '../../pricing/TokenPricingRuntime.js';

export function createDefaultSubsystemRegistry(options?: {
  routeService?: TaskRouteService;
  scopeId?: string;
  trustOptions?: TrustSubsystemOptions;
  pricingSubsystem?: ModelPricingSubsystem;
  pricingOptions?: ModelPricingSubsystemOptions;
  projectRoot?: string;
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
  registry.register(new SurfacesConfigSubsystem());
  registry.register(createVoiceDictationSubsystem(options?.projectRoot));
  const pricingSubsystem = options?.pricingSubsystem
    ?? (options?.pricingOptions
      ? new ModelPricingSubsystem(options.pricingOptions)
      : getSharedModelPricingSubsystem());
  registry.register(pricingSubsystem);
  bindTokenPricingPort(new ModelPricingSubsystemPricingAdapter(pricingSubsystem));
  return registry;
}

function createVoiceDictationSubsystem(projectRoot?: string): VoiceDictationSubsystem {
  const consent = new VoiceConsentService(createVoiceConsentFileStorage(projectRoot));
  const hotkeys = new VoiceHotkeyService(createVoiceHotkeyFileStorage(projectRoot));

  let readiness: VoiceDictationReadinessService | null = null;

  return new VoiceDictationSubsystem({
    readiness: {
      read: () => {
        if (!readiness) {
          readiness = new VoiceDictationReadinessService({
            projectRoot,
            operator: VOICE_DICTATION_OPERATOR_ID,
            consent,
          });
        }
        return readiness.read();
      },
    },
    consent,
    hotkeys,
  });
}
