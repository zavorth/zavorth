import { SubsystemRegistry } from './SubsystemRegistry.js';
import type { SelfConfigSubsystem } from '../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { TaskRouteSubsystem } from './TaskRouteSubsystem.js';
import { TrustSubsystem, type TrustSubsystemOptions } from './TrustSubsystem.js';
import { ProvidersConfigSubsystem } from './subsystems/ProvidersConfigSubsystem.js';
import { BrowserConfigSubsystem } from './subsystems/BrowserConfigSubsystem.js';
import { MeetingConfigSubsystem } from './subsystems/MeetingConfigSubsystem.js';
import { ChannelsConfigSubsystem } from './subsystems/ChannelsConfigSubsystem.js';
import { EcosystemExtensionsSubsystem } from './subsystems/EcosystemExtensionsSubsystem.js';
import { ConnectorsSubsystem } from './subsystems/ConnectorsSubsystem.js';
import { RuntimeGovernanceSubsystem } from './subsystems/RuntimeGovernanceSubsystem.js';
import { SurfacesConfigSubsystem } from './subsystems/SurfacesConfigSubsystem.js';
import { ThemeModSubsystem } from './subsystems/ThemeModSubsystem.js';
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
  registerDefaultSubsystems(registry, options);
  return registry;
}

/**
 * Seeds the canonical subsystems into an existing registry, skipping ids that
 * are already present. Bootstrap passes the process-wide registry (which may
 * already hold `container-engine`) so chat-driven configuration sees the same
 * subsystem catalog the tool advertises.
 */
export function registerDefaultSubsystems(
  registry: SubsystemRegistry,
  options?: {
    routeService?: TaskRouteService;
    scopeId?: string;
    trustOptions?: TrustSubsystemOptions;
    pricingSubsystem?: ModelPricingSubsystem;
    pricingOptions?: ModelPricingSubsystemOptions;
    projectRoot?: string;
  },
): void {
  const registerIfMissing = (subsystem: SelfConfigSubsystem): void => {
    if (!registry.get(subsystem.id)) {
      registry.register(subsystem);
    }
  };
  registerIfMissing(new TaskRouteSubsystem(options || {}));
  registerIfMissing(new TrustSubsystem(options?.trustOptions || {}));
  registerIfMissing(new ProvidersConfigSubsystem());
  registerIfMissing(new BrowserConfigSubsystem());
  registerIfMissing(new MeetingConfigSubsystem({ projectRoot: options?.projectRoot }));
  registerIfMissing(new ChannelsConfigSubsystem());
  registerIfMissing(new ChannelTransportSubsystem());
  registerIfMissing(new DocumentSubsystem());
  registerIfMissing(new WikiSubsystem());
  registerIfMissing(new DesktopIslandSubsystem());
  registerIfMissing(new EcosystemExtensionsSubsystem());
  registerIfMissing(new ConnectorsSubsystem());
  registerIfMissing(new RuntimeGovernanceSubsystem());
  registerIfMissing(new SurfacesConfigSubsystem());
  registerIfMissing(new ThemeModSubsystem({ projectRoot: options?.projectRoot }));
  registerIfMissing(createVoiceDictationSubsystem(options?.projectRoot));
  const pricingSubsystem = options?.pricingSubsystem
    ?? (options?.pricingOptions
      ? new ModelPricingSubsystem(options.pricingOptions)
      : getSharedModelPricingSubsystem());
  registerIfMissing(pricingSubsystem);
  const boundPricing = registry.get('pricing');
  if (boundPricing instanceof ModelPricingSubsystem) {
    bindTokenPricingPort(new ModelPricingSubsystemPricingAdapter(boundPricing));
  }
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
