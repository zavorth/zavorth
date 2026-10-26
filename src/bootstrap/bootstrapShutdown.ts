import { loadAutomationsYaml } from '../shared/config/automationsGate.js';
import { yamlFirst } from '../shared/config/yamlPrecedence.js';
import { Database } from '../shared/infrastructure/storage/Database.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../domain/channels/infrastructure/gateway/managedShutdown.js';
import type {
  BootstrapFoundation,
  BootstrapRuntimeServices,
  BootstrapSupervisor,
  BootstrapSurfaceRuntime,
} from './bootstrapTypes.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { logger } from '../logger.js';
import { drainAllMemoryWrites } from '../domain/memory/application/services/MemoryWriteWorker.js';

export function registerShutdownHandlers(
  foundation: BootstrapFoundation,
  runtimeServices: BootstrapRuntimeServices,
  surfaceRuntime: BootstrapSurfaceRuntime,
  supervisor: BootstrapSupervisor,
): void {
  const shutdown = async (signal?: string) => {
    foundation.logRepo.log('info', 'System', `Encerrando Zavorth V2${signal ? ` (${signal})` : ''}...`);

    try {
      const { runPluginOsHook } = await import('../domain/ecosystem/application/PluginOsHookPipelineAccess.js');
      await runPluginOsHook({
        event: 'shutdown.before',
        context: { signal: signal || null, source: 'bootstrapShutdown' },
      });
    } catch {
      /* ignore */
    }

    // Scheduler drain visibility before tearing down runtimes: the engine
    // holds new dispatches, waits bounded for in-flight runs, and reports
    // what the next boot will pick up.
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
      if (ServiceRegistry.has(ServiceTokens.SchedulerEngine)) {
        const engine = ServiceRegistry.get(ServiceTokens.SchedulerEngine);
        const drained = await engine.drain({ timeoutMs: drainTimeoutMs });
        foundation.logRepo.log(
          drained.timedOut ? 'warn' : 'info',
          'SchedulerDrain',
          `inFlight=${drained.inFlight} due=${drained.dueTasks.length} waitedMs=${drained.waitedMs}` +
            (drained.dueTasks.length > 0
              ? ` dueList=[${drained.dueTasks.slice(0, 8).map(task => `${task.id}:${task.name}`).join(', ')}]`
              : ''),
        );
      }
    } catch (error: unknown) {
      foundation.logRepo.log(
        'warn',
        'SchedulerDrain',
        `Scheduler drain skipped: ${error instanceof Error ? error.message : String(error)}`,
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
      const { SessionPersistenceService } = await import('../shared/infrastructure/storage/SessionPersistenceService.js');
      const { AutonomousMemorySessionLifecycleBridge } = await import('../domain/memory/application/services/AutonomousMemorySessionLifecycleBridge.js');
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
      const { runPluginOsHook } = await import('../domain/ecosystem/application/PluginOsHookPipelineAccess.js');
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
