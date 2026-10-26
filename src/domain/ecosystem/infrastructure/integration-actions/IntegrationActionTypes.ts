import fs from 'fs';
import type {
  IntegrationActionExecutionRecord,
  IntegrationGuidedAction,
  IntegrationManifest,
} from '../../../../contracts/core/IntegrationHubContract.js';
import { spawnCommand } from '../../../../shared/runtime/core/CommandSpawn.js';

import type { AIGatewaySidecarService } from '../../../gateway/application/AIGatewaySidecarService.js';
import type { ZavorthBridgeRemoteUpstreamSyncService } from '../../../../application/services/ZavorthBridgeRemoteUpstreamSyncService.js';
import type { GatewayUpstreamSyncService } from '../../../gateway/application/GatewayUpstreamSyncService.js';
import type { IntegrationHealthService } from '../../application/IntegrationHealthService.js';
import type { IntegrationInstallerService } from '../../application/IntegrationInstallerService.js';
import type { IntegrationProbeService } from '../../application/IntegrationProbeService.js';
import type { IntegrationRegistryService } from '../../application/IntegrationRegistryService.js';
import type { TerminalSidecarService } from '../../../../../src/domain/surface/infrastructure/terminal/TerminalSidecarService.js';
import type { ToolHookPipelineService } from '../../../workspace/application/ToolHookPipelineService.js';

export type IntegrationActionExecution = IntegrationActionExecutionRecord;

export type IntegrationActionRuntime = {
  now?: () => Date;
  defaultWorkspace?: string | null;
  spawn?: typeof spawnCommand;
  registryService?: IntegrationRegistryService;
  installerService?: IntegrationInstallerService;
  healthService?: IntegrationHealthService;
  probeService?: IntegrationProbeService;
  TerminalSidecarService?: Pick<TerminalSidecarService, 'start'>;
  AIGatewaySidecarService?: Pick<AIGatewaySidecarService, 'start'>;
  zavorthBridgeRemoteUpstreamSyncService?: Pick<ZavorthBridgeRemoteUpstreamSyncService, 'sync' | 'promote' | 'rollback'>;
  GatewayUpstreamSyncService?: Pick<GatewayUpstreamSyncService, 'sync' | 'promote' | 'rollback'>;
  hookPipelineService?: Pick<ToolHookPipelineService, 'run'>;
  envFilePath?: string;
  mkdirSync?: typeof fs.mkdirSync;
  openSync?: typeof fs.openSync;
  closeSync?: typeof fs.closeSync;
  writeFileSync?: typeof fs.writeFileSync;
  appendFileSync?: typeof fs.appendFileSync;
};

export type IntegrationActionExecuteOptions = {
  requestedBy?: string | null;
  workspace?: string | null;
};

export type IntegrationActionExecutionContext = {
  requestedBy: string | null;
  workspace: string | null;
};

export type IntegrationActionManifestResolver = (integrationId: string) => IntegrationManifest | null;

export type IntegrationActionTarget = {
  action: IntegrationGuidedAction;
  integrationId: string;
};
