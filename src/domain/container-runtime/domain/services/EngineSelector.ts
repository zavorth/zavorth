import type { IContainerEngine } from '../ports/IContainerEngine.js';
import type { EngineCapabilities } from '../models/index.js';

/**
 * EngineSelector — picks the best engine for a job based purely on
 * capabilities and availability. Zero hardcoded engine names. To add a new
 * engine, just register it; the selector automatically considers it.
 */
export class EngineSelector {
  pickBestFor(
    required: Partial<EngineCapabilities>,
    available: readonly IContainerEngine[],
    preferences?: {
      readonly preferDesktop?: boolean;
      readonly preferRootless?: boolean;
      readonly preferNoDaemon?: boolean;
      readonly exclude?: readonly string[];
    },
  ): IContainerEngine | null {
    const exclude = new Set(preferences?.exclude ?? []);
    const candidates = available.filter((e) => !exclude.has(e.name) && e.isAvailable !== undefined);

    // Filter by required capabilities
    const capable = candidates.filter((engine) => {
      const cap = engine.capabilities;
      if (required.exec !== undefined && cap.exec !== required.exec) return false;
      if (required.attach !== undefined && cap.attach !== required.attach) return false;
      if (required.snapshot !== undefined && cap.snapshot !== required.snapshot) return false;
      if (required.desktop !== undefined && cap.desktop !== required.desktop) return false;
      if (required.rootless !== undefined && cap.rootless !== required.rootless) return false;
      return true;
    });

    if (capable.length === 0) return null;

    // Rank: prefer rootless > prefer no-daemon > prefer desktop
    return capable
      .sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;
        if (preferences?.preferRootless) {
          scoreA += a.capabilities.rootless ? 1 : 0;
          scoreB += b.capabilities.rootless ? 1 : 0;
        }
        if (preferences?.preferNoDaemon) {
          // Rootless engines typically have no daemon; use rootless as proxy
          scoreA += a.capabilities.rootless ? 1 : 0;
          scoreB += b.capabilities.rootless ? 1 : 0;
        }
        if (preferences?.preferDesktop) {
          scoreA += a.capabilities.desktop ? 1 : 0;
          scoreB += b.capabilities.desktop ? 1 : 0;
        }
        return scoreB - scoreA;
      })[0];
  }

  rankByCapabilities(
    engines: readonly IContainerEngine[],
    required: Partial<EngineCapabilities>,
  ): readonly IContainerEngine[] {
    return [...engines].filter((engine) => {
      const cap = engine.capabilities;
      if (required.exec !== undefined && cap.exec !== required.exec) return false;
      if (required.attach !== undefined && cap.attach !== required.attach) return false;
      if (required.snapshot !== undefined && cap.snapshot !== required.snapshot) return false;
      if (required.desktop !== undefined && cap.desktop !== required.desktop) return false;
      if (required.rootless !== undefined && cap.rootless !== required.rootless) return false;
      return true;
    });
  }
}
