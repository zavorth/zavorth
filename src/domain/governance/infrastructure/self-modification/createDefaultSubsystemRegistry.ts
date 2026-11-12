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
import { VoiceConsentService } from '../../../channels/voice/VoiceConsentService.js';
import { VoiceDictationSubsystem } from '../../../channels/voice/VoiceDictationSubsystem.js';
import { VoiceHotkeyService } from '../../../channels/voice/VoiceHotkeyService.js';
import { createVoiceConsentFileStorage } from '../../../channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js';
import { VoiceDictationReadinessService } from '../../../channels/infrastructure/adapters/voice/VoiceDictationReadinessService.js';
import { createVoiceHotkeyFileStorage } from '../../../channels/infrastructure/adapters/voice/VoiceHotkeyFileStorage.js';
import { VOICE_DICTATION_OPERATOR_ID } from '../../../../contracts/voice/VoiceDictationContract.js';
import type { TaskRouteService } from '../../../providers/infrastructure/llm/TaskRouteService.js';

export function createDefaultSubsystemRegistry(options?: {
  routeService?: TaskRouteService;
  scopeId?: string;
  trustOptions?: TrustSubsystemOptions;
  /** Where the voice keeps its consent grants and its shortcut overrides. */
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
  registry.register(createVoiceDictationSubsystem(options?.projectRoot));
  return registry;
}

/**
 * Builds the voice subsystem on the owners of the voice.
 *
 * The consent owner, the shortcut owner and the read-model are the **same**
 * objects the desktop binds to: the grants live in one file and the
 * shortcuts in one other, and the subsystem only decides which of them a
 * change may touch.
 *
 * The read-model is built on the first read instead of on the boot: a runtime
 * that never asks about the voice must not pay for the recognizer probe.
 */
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
