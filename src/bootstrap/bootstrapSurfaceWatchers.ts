import type {
  BootstrapFoundation,
  BootstrapSurfaceRuntime,
} from './bootstrapTypes.js';
import { RealZavorthBridgeWatcher } from '../domain/execution/orchestrator/RealZavorthBridgeWatcher.js';
import { MailboxWatcher } from '../domain/execution/orchestrator/MailboxWatcher.js';

export async function startRuntimeWatchers(
  foundation: BootstrapFoundation,
  surfaceRuntime: BootstrapSurfaceRuntime,
): Promise<void> {
  const responseWatcher = new RealZavorthBridgeWatcher(foundation.logRepo, surfaceRuntime.botGateway, {
    taskManager: foundation.taskManager,
    permissionService: surfaceRuntime.botGateway.getPermissionService(),
    botApi: surfaceRuntime.botGateway.getBotApi(),
    formatPermissionCreatedMessage: surfaceRuntime.botGateway.formatPermissionCreatedMessage.bind(surfaceRuntime.botGateway),
    buildPermissionKeyboard: surfaceRuntime.botGateway.buildPermissionKeyboard.bind(surfaceRuntime.botGateway),
  });

  if (
    foundation.runtimeProfileService.supportsAdvancedWatchers() &&
    foundation.capabilityLifecycleService.shouldBootCapability('remote')
  ) {
    responseWatcher.start();
  } else {
    foundation.logRepo.log(
      'info',
      'RealZavorthBridgeWatcher',
      `Remote watcher kept dormant on profile ${foundation.runtimeProfileService.getProfile()}.`,
    );
  }

  const mailboxWatcher = new MailboxWatcher(
    foundation.taskManager,
    foundation.logRepo,
    surfaceRuntime.botGateway,
    foundation.toolRuntime,
    {
      executionGateway: surfaceRuntime.botGateway.getExecutionGateway(),
    },
  );

  if (
    foundation.runtimeProfileService.supportsAdvancedWatchers() &&
    foundation.capabilityLifecycleService.shouldBootCapability('remote')
  ) {
    await mailboxWatcher.start();
  } else {
    foundation.logRepo.log(
      'info',
      'MailboxWatcher',
      `Remote mailbox watcher kept dormant on profile ${foundation.runtimeProfileService.getProfile()}.`,
    );
  }
}
