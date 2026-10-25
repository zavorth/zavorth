import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  SparkRegistryService,
  type SparkRegistryServiceOptions,
} from '../../../../ecosystem/sparks/application/services/SparkRegistryService.js';
import type { SparkDefinition } from '../../../../ecosystem/sparks/contracts/SparkContracts.js';

export class SparksSubsystem implements SelfConfigSubsystem {
  public readonly id = 'sparks';
  public readonly sensitivity = 'normal' as const;

  private readonly registry: SparkRegistryService;

  constructor(options?: SparkRegistryServiceOptions) {
    this.registry = new SparkRegistryService(options);
  }

  public getRegistry(): SparkRegistryService {
    return this.registry;
  }

  public describe(): SelfConfigDescription {
    const sparks = this.registry.listSparks();
    return {
      summary: `Manages autonomous Zavorth Sparks (${sparks.length} active Sparks) under unified Omni-Kernel governance.`,
      state: {
        totalSparks: sparks.length,
        sparks: sparks.map((s) => ({
          id: s.id,
          name: s.name,
          role: s.role,
          avatar: s.avatar,
          modelPreference: s.modelPreference,
          swarmEnabled: s.swarmEnabled,
          toolsCount: s.allowedTools?.length ?? 0,
        })),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['create', 'update', 'delete', 'toggle_swarm'],
            description: 'Action to perform on Sparks.',
          },
          id: {
            type: 'string',
            description: 'Target Spark identifier.',
          },
          name: {
            type: 'string',
            description: 'Display name of the Spark.',
          },
          role: {
            type: 'string',
            description: 'Domain role or specialty.',
          },
          systemPrompt: {
            type: 'string',
            description: 'SOUL prompt / system instructions.',
          },
          modelPreference: {
            type: 'string',
            description: 'Dedicated model (e.g. claude-3-5-sonnet, gemini-2.5-pro, gpt-4o).',
          },
          allowedTools: {
            type: 'array',
            items: { type: 'string' },
            description: 'Authorized tools for this Spark.',
          },
          swarmEnabled: {
            type: 'boolean',
            description: 'Whether this Spark participates in the autonomous Swarm.',
          },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const action = change.action;
    if (typeof action !== 'string') {
      return { ok: false, errors: ['Missing required string property "action"'] };
    }

    const errors: string[] = [];

    switch (action) {
      case 'create': {
        if (!change.name || typeof change.name !== 'string' || !change.name.trim()) {
          errors.push('Property "name" must be a non-empty string.');
        }
        if (!change.role || typeof change.role !== 'string' || !change.role.trim()) {
          errors.push('Property "role" must be a non-empty string.');
        }
        break;
      }
      case 'update': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid Spark identifier.');
        }
        break;
      }
      case 'delete': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid Spark identifier.');
        }
        break;
      }
      case 'toggle_swarm': {
        if (!change.id || typeof change.id !== 'string') {
          errors.push('Property "id" must be a valid Spark identifier.');
        }
        break;
      }
      default:
        errors.push(`Unsupported action "${action}". Allowed: create, update, delete, toggle_swarm`);
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid change for subsystem "${this.id}": ${validation.errors.join(', ')}`);
    }

    const action = change.action as string;

    switch (action) {
      case 'create': {
        const created = this.registry.createSpark({
          id: typeof change.id === 'string' ? change.id : undefined,
          name: change.name as string,
          role: change.role as string,
          avatar: typeof change.avatar === 'string' ? change.avatar : undefined,
          systemPrompt: typeof change.systemPrompt === 'string' ? change.systemPrompt : undefined,
          modelPreference: typeof change.modelPreference === 'string' ? change.modelPreference : null,
          allowedTools: Array.isArray(change.allowedTools) ? (change.allowedTools as string[]) : [],
          swarmEnabled: typeof change.swarmEnabled === 'boolean' ? change.swarmEnabled : true,
        });
        return { success: true, action: 'create', spark: created };
      }
      case 'update': {
        const updated = this.registry.updateSpark(change.id as string, {
          name: typeof change.name === 'string' ? change.name : undefined,
          role: typeof change.role === 'string' ? change.role : undefined,
          avatar: typeof change.avatar === 'string' ? change.avatar : undefined,
          systemPrompt: typeof change.systemPrompt === 'string' ? change.systemPrompt : undefined,
          modelPreference: typeof change.modelPreference === 'string' ? change.modelPreference : undefined,
          allowedTools: Array.isArray(change.allowedTools) ? (change.allowedTools as string[]) : undefined,
          swarmEnabled: typeof change.swarmEnabled === 'boolean' ? change.swarmEnabled : undefined,
        });
        return { success: true, action: 'update', spark: updated };
      }
      case 'delete': {
        const deleted = this.registry.deleteSpark(change.id as string);
        return { success: deleted, action: 'delete', id: change.id };
      }
      case 'toggle_swarm': {
        const spark = this.registry.getSpark(change.id as string);
        if (!spark) {
          throw new Error(`Spark "${change.id}" not found.`);
        }
        const updated = this.registry.updateSpark(spark.id, {
          swarmEnabled: !spark.swarmEnabled,
        });
        return { success: true, action: 'toggle_swarm', id: spark.id, swarmEnabled: updated.swarmEnabled };
      }
      default:
        return { success: false, action };
    }
  }

  public snapshot(): Record<string, unknown> {
    return {
      sparks: this.registry.listSparks(),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (Array.isArray(snapshot.sparks)) {
      for (const spark of snapshot.sparks as SparkDefinition[]) {
        const exists = this.registry.getSpark(spark.id);
        if (exists) {
          this.registry.updateSpark(spark.id, spark);
        } else {
          this.registry.createSpark(spark);
        }
      }
    }
  }

  public healthcheck(): boolean {
    return this.registry.listSparks().length > 0;
  }
}
