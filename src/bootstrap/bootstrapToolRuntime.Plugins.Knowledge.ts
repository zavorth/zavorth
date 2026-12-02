import { ZavorthPluginMarketplaceService } from '../domain/ecosystem/plugins/ZavorthPluginMarketplaceService.js';
import {
  DocumentIntelligenceService,
  type DocumentIntelligenceLlmClient,
} from '../domain/ecosystem/DocumentIntelligenceService.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { CodeIntelligenceService } from '../domain/ecosystem/CodeIntelligenceService.js';
import { DataPipelineService } from '../domain/workspace/DataPipelineService.js';
import { NotificationCenterService } from '../domain/surface/NotificationCenterService.js';
import { VersionControlService } from '../domain/workspace/VersionControlService.js';

export function createZavorthPluginMarketplaceService(): ZavorthPluginMarketplaceService {
  return new ZavorthPluginMarketplaceService();
}

export function createDocumentIntelligenceService(): DocumentIntelligenceService {
  let llmRuntime: DocumentIntelligenceLlmClient | null = null;
  try {
    const runtime = getRuntimeCompositionRoot('tool').getLlmRuntimeService();
    llmRuntime = {
      chat: async (messages, options) => {
        const res = await runtime.chat([...messages], undefined, options);
        return { content: res.content ?? undefined };
      },
    };
  } catch {
    llmRuntime = null;
  }
  return new DocumentIntelligenceService({ llmRuntime });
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
