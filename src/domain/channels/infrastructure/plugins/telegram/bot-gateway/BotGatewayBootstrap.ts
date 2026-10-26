import { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { RuntimeCompositionService } from '../../../../../infrastructure/application/RuntimeCompositionService.js';
import { initializeBotGatewayControllers } from './BotGatewayControllerBootstrap.js';
import { finalizeBotGatewayBootstrap } from './BotGatewayFinalizationBootstrap.js';
import { initializeBotGatewayFoundation } from './BotGatewayFoundationBootstrap.js';
import { initializeTelegramOperationsServices } from './BotGatewayOperationsBootstrap.js';
import type { BotGatewayRuntimeOptions } from './BotGatewayBootstrapTypes.js';
import type { BotGateway } from '../BotGateway.js';

export type { BotGatewayRuntimeOptions } from './BotGatewayBootstrapTypes.js';

export function initializeBotGateway(
  gateway: BotGateway,
  token: string,
  taskManager: TaskManager,
  logRepo: LogRepository,
  runtimeComposition?: RuntimeCompositionService,
  runtimeOptions?: BotGatewayRuntimeOptions,
): void {
  // Bootstrap step: assign private properties via Object.assign
  Object.assign(gateway, { taskManager, logRepo });
  initializeBotGatewayFoundation(
    gateway as never,
    token,
    logRepo,
    runtimeComposition,
    runtimeOptions,
  );

  const { workflowRunService, productObservabilityService } =
    initializeTelegramOperationsServices(
      gateway as never,
      taskManager,
      logRepo,
      runtimeOptions as never,
    );
  initializeBotGatewayControllers(
    gateway as never,
    taskManager,
    logRepo,
    workflowRunService,
    productObservabilityService,
    runtimeOptions as never,
  );
  finalizeBotGatewayBootstrap(gateway as never, taskManager, logRepo, workflowRunService, runtimeOptions);
}
