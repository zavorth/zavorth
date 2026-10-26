import { config } from '../shared/config/index.js';
import { ZavorthComposeParserService } from '../domain/surface/application/services/compose/ZavorthComposeParserService.js';
import { AutonomousMemorySessionLifecycleBridge } from '../domain/memory/application/services/AutonomousMemorySessionLifecycleBridge.js';
import { getSentinelHarness } from '../domain/security/sentinel/SentinelHarnessComposition.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';

/**
 * Final boot integrations: the declarative compose stack declared in the
 * project root (if any), the autonomous memory session lifecycle bridge,
 * and the supervised whole-agent Sentinel daemon.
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

  // Non-blocking: the strict out-of-process supervisor spawns asynchronously
  // (or the explicit ZAVORTH_SENTINEL_IN_PROCESS=1 escape boots the local
  // supervisor); degraded activation is logged, never swallowed.
  void getSentinelHarness()
    .ensureStarted()
    .then((status) => {
      logRepo.log(
        status.state === 'listening' ? 'info' : 'warn',
        'Sentinel',
        `Supervisor mode=${status.mode} state=${status.state} pid=${status.pid ?? 'n/a'}${status.lastError ? ` error=${status.lastError}` : ''}.`,
      );
    })
    .catch((err: unknown) => {
      logRepo.log('error', 'Sentinel', `Supervisor activation failed: ${err instanceof Error ? err.message : String(err)}`);
    });
}

export function teardownFoundationBootIntegrations(): void {
  AutonomousMemorySessionLifecycleBridge.teardown();
  // Idempotent on both supervisor modes; the launcher tree-kills the
  // external daemon, the local daemon releases its socket.
  void getSentinelHarness().stop();
}
