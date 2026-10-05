import { AchievementsService } from '../services/plugins/AchievementsService.js';
import { SkinEngineService } from '../services/plugins/SkinEngineService.js';
import { TrajectoryResearchService } from '../services/plugins/TrajectoryResearchService.js';
import { DiskCleanupService } from '../services/plugins/DiskCleanupService.js';
import { CodexSupervisorService } from '../services/plugins/CodexSupervisorService.js';
import { BrowserPlaywrightService } from '../services/plugins/BrowserPlaywrightService.js';
import { SearchExaService } from '../services/plugins/SearchExaService.js';

export function createAchievementsService(): AchievementsService {
  return new AchievementsService();
}

export function createSkinEngineService(): SkinEngineService {
  return new SkinEngineService();
}

export function createTrajectoryResearchService(): TrajectoryResearchService {
  return new TrajectoryResearchService();
}

export function createDiskCleanupService(): DiskCleanupService {
  return new DiskCleanupService();
}

export function createCodexSupervisorService(): CodexSupervisorService {
  return new CodexSupervisorService();
}

export function createBrowserPlaywrightService(): BrowserPlaywrightService {
  return new BrowserPlaywrightService();
}

export function createSearchExaService(): SearchExaService {
  return new SearchExaService();
}
