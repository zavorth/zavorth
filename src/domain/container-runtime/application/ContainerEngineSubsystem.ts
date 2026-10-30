/**
 * ContainerEngineSubsystem — DDD subsystem that exposes the CRM container
 * engine to Zavorth's system_config meta-tool.
 *
 * This is NOT a slash command. It is a plain DDD subsystem that lets the
 * system_config meta-tool (and thus natural language intents like "qual
 * engine está ativa?" or "troque para podman") read and steer the CRM.
 *
 * The Zavorth core remains central. Thea and sparks are mere features within
 * Zavorth — this subsystem does not make them central in any way.
 */
import type {
  SelfConfigSensitivity,
  SelfConfigSubsystem,
  SelfConfigDescription,
  SelfConfigValidation,
} from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { ContainerEngineConfigService } from './ContainerEngineConfigService.js';
import type { IContainerRuntimeManager } from '../domain/ports/IContainerRuntimeManager.js';
import type { IEngineRegistry } from '../domain/ports/IEngineRegistry.js';

export class ContainerEngineSubsystem implements SelfConfigSubsystem {
  public readonly id = 'container-engine';
  public readonly sensitivity: SelfConfigSensitivity = 'sensitive';

  private readonly configService: ContainerEngineConfigService;

  constructor(
    crm: IContainerRuntimeManager | null,
    registry: IEngineRegistry | null,
  ) {
    this.configService = new ContainerEngineConfigService(crm, registry);
  }

  public describe(): SelfConfigDescription {
    return {
      summary: 'Container engine configuration for the CRM (Container Runtime Manager). Allows inspecting available engines and selecting the active engine for container creation.',
      state: {
        activeEngine: this.configService.getActiveEngine().name,
        engines: this.configService.listEnginesSync().map((e) => ({
          name: e.name,
          available: e.available,
          capabilities: e.capabilities,
        })),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'get', 'set'],
            description:
              'list = show all engines with availability and capabilities; ' +
              'get = show the currently active engine; ' +
              'set = change the active engine (requires engineName).',
          },
          engineName: {
            type: 'string',
            description: 'Name of the engine to set as active (required when action=set).',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;
    if (typeof action !== 'string' || !['list', 'get', 'set'].includes(action)) {
      return {
        ok: false,
        errors: ['action must be one of: list, get, set'],
      };
    }

    if (action === 'set') {
      const engineName = change.engineName;
      if (typeof engineName !== 'string' || engineName.trim().length === 0) {
        return {
          ok: false,
          errors: ['engineName is required when action=set'],
        };
      }
    }

    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const action = String(change.action);

    if (action === 'list') {
      const engines = await this.configService.listEngines();
      return {
        status: 'success',
        subsystems: engines.map((e) => ({
          id: e.name,
          sensitivity: 'sensitive',
          summary: `Engine ${e.name}: ${e.available ? 'available' : 'unavailable'} (desktop=${e.capabilities.desktop}, rootless=${e.capabilities.rootless}, exec=${e.capabilities.exec})`,
        })),
        count: engines.length,
      };
    }

    if (action === 'get') {
      const active = this.configService.getActiveEngine();
      return {
        status: 'success',
        subsystemId: 'container-engine',
        sensitivity: 'sensitive',
        activeEngine: active.name,
        reason: active.reason,
      };
    }

    if (action === 'set') {
      const engineName = String(change.engineName);
      await this.configService.setActiveEngine(engineName);
      const active = this.configService.getActiveEngine();
      return {
        status: 'success',
        subsystemId: 'container-engine',
        activeEngine: active.name,
        reason: active.reason,
        message: `Active engine changed to "${engineName}".`,
      };
    }

    throw new Error(`Unknown action: ${action}`);
  }

  public async healthcheck(): Promise<boolean> {
    try {
      const health = await this.configService.health();
      return health.anyAvailable;
    } catch {
      return false;
    }
  }
}
