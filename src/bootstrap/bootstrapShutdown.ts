import path from 'node:path';
import { loadAutomationsYaml } from '../config/automationsGate.js';
import { yamlFirst } from '../config/yamlPrecedence.js';
import { Database } from '../storage/Database.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../gateways/channels/managedShutdown.js';
import type {
  BootstrapFoundation,
  BootstrapRuntimeServices,
  BootstrapSupervisor,
  BootstrapSurfaceRuntime,
} from './bootstrapTypes.js';
import { logger } from '../logger.js';
import {
  CronDrainService,
  formatCronDrainForLog,
} from '../services/CronDrainService.js';
import { drainAllMemoryWrites } from '../services/memory/MemoryWriteWorker.js';

export function registerShutdownHandlers(
  foundation: BootstrapFoundation,
  runtimeServices: BootstrapRuntimeServices,
  surfaceRuntime: BootstrapSurfaceRuntime,
  supervisor: BootstrapSupervisor,
): void {
  const shutdown = async (signal?: string) => {
    foundation.logRepo.log('info', 'System', `Encerrando Zavorth V2${signal ? ` (${signal})` : ''}...`);

    try {
      const { runPluginOsHook } = await import('../services/PluginOsHookPipelineAccess.js');
      await runPluginOsHook({
        event: 'shutdown.before',
        context: { signal: signal || null, source: 'bootstrapShutdown' },
      });
    } catch {
      /* ignore */
    }

    // Cron drain visibility before tearing down runtimes
    try {
      const drainTimeoutMs = Math.max(
        0,
        yamlFirst(
          loadAutomationsYaml().cronDrainTimeoutMs ?? null,
          process.env.ZAVORTH_CRON_DRAIN_TIMEOUT_MS,
          'ZAVORTH_CRON_DRAIN_TIMEOUT_MS',
          'automations.cronDrainTimeoutMs',
          (raw) => Number(raw) || 5_000,
          5_000,
        ),
      );
      const cronDrain = new CronDrainService({
        runtimeDir: path.join(process.cwd(), 'data', 'runtime'),
      });
      const before = cronDrain.buildSnapshot();
      foundation.logRepo.log('info', 'CronDrain', formatCronDrainForLog(before));
      if (before.processDueInFlight > 0 || before.dueCount > 0) {
        const result = await cronDrain.drainForShutdown({ timeoutMs: drainTimeoutMs });
        foundation.logRepo.log(
          result.timedOut ? 'warn' : 'info',
          'CronDrain',
          result.summary,
        );
      }
    } catch (error: unknown) {
      foundation.logRepo.log(
        'warn',
        'CronDrain',
        `Cron drain skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    supervisor.clear();
    foundation.stopRuntimeMaintenance();
    runtimeServices.sysMonitor.stopHeartbeat();
    foundation.maintenanceAutomation.stop();

    // Background memory write pipeline: drain pending episode writes and
    // report exactly how many were abandoned so nothing disappears silently.
    try {
      const memoryDrain = await drainAllMemoryWrites(
        Math.max(0, Number(process.env.ZAVORTH_MEMORY_WRITE_DRAIN_TIMEOUT_MS || 5_000) || 5_000),
      );
      if (memoryDrain.workers > 0) {
        foundation.logRepo.log(
          memoryDrain.abandoned > 0 ? 'warn' : 'info',
          'MemoryWritePipeline',
          `Drained background memory writes: ${memoryDrain.completed} completed, ${memoryDrain.failed} failed, ${memoryDrain.timedOut} timed out, ${memoryDrain.abandoned} abandoned.`,
        );
      }
    } catch (error: unknown) {
      foundation.logRepo.log(
        'warn',
        'MemoryWritePipeline',
        `Memory write drain skipped: ${describeError(error)}`,
      );
    }

    await runtimeServices.terminalSidecar.stop().catch((error) => {
      foundation.logRepo.log('warn', 'ZavorthTerminalSidecar', `Failed to shut down remote sidecar: ${error.message || error}`);
    });
    await runtimeServices.aiGatewayGateway.stop().catch((error) => {
      foundation.logRepo.log('warn', 'AIGatewayGateway', `Failed to shut down own gateway: ${error.message || error}`);
    });
    await runtimeServices.aiGatewaySidecar.stop().catch((error) => {
      foundation.logRepo.log('warn', 'AIGatewaySidecar', `Failed to shut down sidecar: ${error.message || error}`);
    });
    for (const [gatewayKey, gateway] of Object.entries(surfaceRuntime.gateways)) {
      if (EXTERNALLY_MANAGED_CHANNEL_KEYS.has(gatewayKey)) {
        continue;
      }
      await Promise.resolve(gateway.stop?.()).catch((error: unknown) => {
        foundation.logRepo.log(
          'warn',
          `${gatewayKey}Gateway`,
          `Failed to shut down prepared ${gatewayKey} gateway: ${describeError(error)}`,
        );
      });
    }

    try {
      const { SessionPersistenceService } = await import('../storage/SessionPersistenceService.js');
      const { AutonomousMemorySessionLifecycleBridge } = await import('../services/memory/AutonomousMemorySessionLifecycleBridge.js');
      const sessions = SessionPersistenceService.listSessions(10);
      for (const s of sessions) {
        SessionPersistenceService.closeSession(s.id);
      }
      AutonomousMemorySessionLifecycleBridge.teardown();
    } catch (error: unknown) {
      foundation.logRepo.log('warn', 'SessionLifecycle', `Session consolidation on shutdown: ${error instanceof Error ? error.message : String(error)}`);
    }

    await foundation.mcpRuntime.stop();

    try {
      const { ServiceRegistry } = await import('./ServiceRegistry.js');
      ServiceRegistry.disposeAll();
    } catch (error: unknown) {
      foundation.logRepo.log(
        'warn',
        'ServiceRegistry',
        `Container disposal on shutdown: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    foundation.processLock.release();
    const db = await Database.getInstance();
    db.close();
    try {
      const { runPluginOsHook } = await import('../services/PluginOsHookPipelineAccess.js');
      await runPluginOsHook({
        event: 'shutdown.after',
        context: { signal: signal || null, source: 'bootstrapShutdown' },
      });
    } catch {
      /* ignore */
    }
    process.exit(0);
  };

  // Re-entrancy guard to prevent double-shutdown on rapid Ctrl+C
  let shutdownInProgress = false;
  const guardedShutdown = async (signal: string) => {
    if (shutdownInProgress) {
      logger.info(`\n${signal} received again — forcing exit.`);
      process.exit(1);
    }
    shutdownInProgress = true;
    await shutdown(signal);
  };

  process.on('SIGINT', (sig) => guardedShutdown(sig));
  process.on('SIGTERM', (sig) => guardedShutdown(sig));
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
