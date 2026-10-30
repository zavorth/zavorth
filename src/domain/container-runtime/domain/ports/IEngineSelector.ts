import type { IContainerEngine } from './IContainerEngine.js';
import type { EngineCapabilities } from '../models/index.js';

/**
 * IEngineSelector — capability-based engine selection. Never hardcodes
 * engine names; decides purely on capabilities and runtime availability.
 */
export interface IEngineSelector {
  pickBestFor(
    required: Partial<EngineCapabilities>,
    preferences?: {
      readonly preferDesktop?: boolean;
      readonly preferRootless?: boolean;
      readonly preferNoDaemon?: boolean;
      readonly exclude?: readonly string[];
    },
    available: readonly IContainerEngine[],
  ): IContainerEngine | null;

  rankByCapabilities(
    engines: readonly IContainerEngine[],
    required: Partial<EngineCapabilities>,
  ): readonly IContainerEngine[];
}
