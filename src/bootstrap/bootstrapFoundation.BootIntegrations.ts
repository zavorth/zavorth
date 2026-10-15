import { config } from '../config/index.js';
import { ZavorthComposeParserService } from '../services/compose/ZavorthComposeParserService.js';
import { AutonomousMemorySessionLifecycleBridge } from '../domain/memory/application/domain/memory/application/services/AutonomousMemorySessionLifecycleBridge.js';
import type { LogRepository } from '../storage/LogRepository.js';

/**
 * Final boot integrations: the declarative compose stack declared in the
 * project root (if any) and the autonomous memory session lifecycle bridge.
 */
export function initializeFoundationBootIntegrations(logRepo: LogRepository): void {
  const composeConfig = ZavorthComposeParserService.initializeFromProjectRoot(config.projectRoot);
  if (composeConfig) {
    logRepo.log(
      'info',
      'ComposeStack',
      `Loaded declarative compose stack "${composeConfig.name}" v${composeConfig.version}.`,
    );
  }

  AutonomousMemorySessionLifecycleBridge.initialize(config.projectRoot);
  logRepo.log('info', 'AutonomousMemory', 'Autonomous memory session lifecycle bridge active.');
}

export function teardownFoundationBootIntegrations(): void {
  AutonomousMemorySessionLifecycleBridge.teardown();
}
