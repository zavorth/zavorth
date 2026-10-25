import { AchievementsService } from '../domain/ecosystem/AchievementsService.js';
import { SkinEngineService } from '../domain/surface/SkinEngineService.js';
import { TrajectoryResearchService } from '../domain/observability/TrajectoryResearchService.js';
import { DiskCleanupService } from '../domain/workspace/DiskCleanupService.js';
import { CodexSupervisorService } from '../domain/execution/CodexSupervisorService.js';
import { BrowserPlaywrightService } from '../domain/channels/browser/BrowserPlaywrightService.js';
import { SearchExaService } from '../domain/ecosystem/search/SearchExaService.js';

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
