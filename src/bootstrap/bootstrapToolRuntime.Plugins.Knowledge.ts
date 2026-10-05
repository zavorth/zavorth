import { ZavorthPluginMarketplaceService } from '../services/plugins/ZavorthPluginMarketplaceService.js';
import { DocumentIntelligenceService } from '../services/plugins/DocumentIntelligenceService.js';
import { CodeIntelligenceService } from '../services/plugins/CodeIntelligenceService.js';
import { DataPipelineService } from '../services/plugins/DataPipelineService.js';
import { NotificationCenterService } from '../services/plugins/NotificationCenterService.js';
import { VersionControlService } from '../services/plugins/VersionControlService.js';

export function createZavorthPluginMarketplaceService(): ZavorthPluginMarketplaceService {
  return new ZavorthPluginMarketplaceService();
}

export function createDocumentIntelligenceService(): DocumentIntelligenceService {
  return new DocumentIntelligenceService();
}

export function createCodeIntelligenceService(): CodeIntelligenceService {
  return new CodeIntelligenceService();
}

export function createDataPipelineService(): DataPipelineService {
  return new DataPipelineService();
}

export function createNotificationCenterService(): NotificationCenterService {
  return new NotificationCenterService();
}

export function createVersionControlService(): VersionControlService {
  return new VersionControlService();
}
