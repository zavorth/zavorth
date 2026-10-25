import { ZavorthPluginMarketplaceService } from '../domain/ecosystem/plugins/ZavorthPluginMarketplaceService.js';
import { DocumentIntelligenceService } from '../domain/ecosystem/DocumentIntelligenceService.js';
import { CodeIntelligenceService } from '../domain/ecosystem/CodeIntelligenceService.js';
import { DataPipelineService } from '../domain/workspace/DataPipelineService.js';
import { NotificationCenterService } from '../domain/surface/NotificationCenterService.js';
import { VersionControlService } from '../domain/workspace/VersionControlService.js';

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
