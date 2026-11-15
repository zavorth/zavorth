import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import {
    SparkRegistryService,
    type SparkRegistryServiceOptions,
} from '../../../../ecosystem/sparks/application/services/SparkRegistryService.js';
import type { SparkDefinition } from '../../../../ecosystem/sparks/contracts/SparkContracts.js';
import { createSparkExecutor } from '../../../../ecosystem/sparks/application/services/SparkExecutor.js';

export interface SparkCommandArgs {
  readonly action?: 'list' | 'info' | 'create' | 'toggle' | 'delete' | 'run';
  readonly id?: string;
  readonly name?: string;
  readonly role?: string;
  readonly prompt?: string;
  readonly _?: readonly string[];
  readonly [key: string]: unknown;
}

export class SparkCommandDescriptor implements UniversalCommandDescriptor<SparkCommandArgs> {
  public readonly id = 'sparks.manage';
  public readonly name = 'Zavorth Spark Manager';
  public readonly description = 'Chat-first management and invocation of autonomous Zavorth Sparks.';
  public readonly toolName = 'spark_command';
  public readonly slashAliases = ['/spark', '/sparks'] as const;
  public readonly group = 'general' as const;
  public readonly riskLevel = 'safe_mutation' as const;
  public readonly requiresApproval = false;

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string' as const,
        description: 'Action to perform: list, info, create, toggle, delete, or run.',
        enum: ['list', 'info', 'create', 'toggle', 'delete', 'run'],
      },
      id: {
        type: 'string' as const,
        description: 'Spark identifier.',
      },
      name: {
        type: 'string' as const,
        description: 'Spark display name.',
      },
      role: {
        type: 'string' as const,
        description: 'Spark specialty or role.',
      },
      prompt: {
        type: 'string' as const,
        description: 'Task or prompt to execute with the Spark.',
      },
    },
  };

  private readonly registry: SparkRegistryService;

  constructor(options?: SparkRegistryServiceOptions) {
    this.registry = new SparkRegistryService(options);
  }

  public getRegistry(): SparkRegistryService {
    return this.registry;
  }

  public async execute(
    args: SparkCommandArgs,
    _context?: CommandExecutionContext,
  ): Promise<CommandExecutionResult> {
    const positional = args._ || [];
    let action = args.action;
    let targetId = args.id;
    let name = args.name;
    let role = args.role;
    let prompt = args.prompt;

    // Fast-path positional parsing:
    // e.g. /sparks -> positional [] -> action 'list'
    // /spark -> positional [] -> action 'list'
    // /spark list -> action 'list'
    // /spark info coder -> action 'info', id 'coder'
    // /spark create designer UI/UX -> action 'create', name 'designer', role 'UI/UX'
    // /spark toggle coder -> action 'toggle', id 'coder'
    // /spark delete designer -> action 'delete', id 'designer'
    // /spark run coder fix bug -> action 'run', id 'coder', prompt 'fix bug'
    // /spark coder fix bug -> action 'run', id 'coder', prompt 'fix bug'
    if (positional.length > 0) {
      const first = positional[0].toLowerCase();
      if (['list', 'info', 'create', 'toggle', 'delete', 'run'].includes(first)) {
        action = first as SparkCommandArgs['action'];
        if (action === 'info' || action === 'toggle' || action === 'delete') {
          targetId = targetId || positional[1];
        } else if (action === 'create') {
          name = name || positional[1];
          role = role || positional.slice(2).join(' ') || undefined;
        } else if (action === 'run') {
          targetId = targetId || positional[1];
          prompt = prompt || positional.slice(2).join(' ') || undefined;
        }
      } else {
        // Direct spark invocation: /spark coder fix bug -> run
        const allSparks = this.registry.listSparks();
        const found = allSparks.find((s) => s.id.toLowerCase() === first);
        if (found) {
          action = 'run';
          targetId = found.id;
          prompt = prompt || positional.slice(1).join(' ') || undefined;
        } else {
          // Fallback: treated as action if unknown
          action = 'list';
        }
      }
    }

    if (!action) {
      action = 'list';
    }

    switch (action) {
      case 'list': {
        const sparks = this.registry.listSparks();
        const formatted = this.formatSparkList(sparks);
        return {
          success: true,
          message: `Listed ${sparks.length} Zavorth Spark(s).`,
          formattedOutput: formatted,
          data: sparks,
        };
      }

      case 'info': {
        if (!targetId) {
          return {
            success: false,
            message: 'Spark ID required. Usage: /spark info <id>',
            error: 'MISSING_SPARK_ID',
          };
        }
        const spark = this.registry.getSpark(targetId);
        if (!spark) {
          return {
            success: false,
            message: `Spark "${targetId}" not found. Use /sparks to see available agents.`,
            error: 'SPARK_NOT_FOUND',
          };
        }
        const formatted = this.formatSparkDetails(spark);
        return {
          success: true,
          message: `Retrieved details for Spark "${spark.name}".`,
          formattedOutput: formatted,
          data: spark,
        };
      }

      case 'create': {
        if (!name) {
          return {
            success: false,
            message: 'Spark name required. Usage: /spark create <name> [role]',
            error: 'MISSING_SPARK_NAME',
          };
        }
        const created = this.registry.createSpark({
          id: targetId,
          name,
          role: role || 'Autonomous Specialist',
          systemPrompt: `# Soul of ${name}\n\nYou are ${name}, an autonomous Zavorth Spark specializing in ${role || 'problem solving'}.`,
        });
        const output = `⚡ Spark "${created.name}" created successfully (ID: ${created.id}).\nRole: ${created.role}\nSwarm Mesh: ${created.swarmEnabled ? 'Enabled' : 'Disabled'}`;
        return {
          success: true,
          message: `Spark "${created.name}" created.`,
          formattedOutput: output,
          data: created,
        };
      }

      case 'toggle': {
        if (!targetId) {
          return {
            success: false,
            message: 'Spark ID required. Usage: /spark toggle <id>',
            error: 'MISSING_SPARK_ID',
          };
        }
        const toggled = this.registry.toggleSwarm(targetId);
        if (!toggled) {
          return {
            success: false,
            message: `Spark "${targetId}" not found.`,
            error: 'SPARK_NOT_FOUND',
          };
        }
        const statusStr = toggled.swarmEnabled ? 'ENABLED (participating in auctions)' : 'DISABLED (isolated)';
        const output = `⚡ Spark "${toggled.name}" Swarm Mesh participation is now ${statusStr}.`;
        return {
          success: true,
          message: `Spark "${toggled.name}" swarm status toggled.`,
          formattedOutput: output,
          data: toggled,
        };
      }

      case 'delete': {
        if (!targetId) {
          return {
            success: false,
            message: 'Spark ID required. Usage: /spark delete <id>',
            error: 'MISSING_SPARK_ID',
          };
        }
        const deleted = this.registry.deleteSpark(targetId);
        if (!deleted) {
          return {
            success: false,
            message: `Spark "${targetId}" not found.`,
            error: 'SPARK_NOT_FOUND',
          };
        }
        return {
          success: true,
          message: `Spark "${targetId}" removed successfully.`,
          formattedOutput: `⚡ Spark "${targetId}" deleted.`,
        };
      }

      case 'run': {
        if (!targetId) {
          return {
            success: false,
            message: 'Spark ID required. Usage: /spark run <id> <task> or @<id> <task>',
            error: 'MISSING_SPARK_ID',
          };
        }
        const spark = this.registry.getSpark(targetId);
        if (!spark) {
          return {
            success: false,
            message: `Spark "${targetId}" not found. Use /sparks to see active agents.`,
            error: 'SPARK_NOT_FOUND',
          };
        }
        const effectivePrompt = prompt || 'Standby for instructions.';

        // Execute the spark's task using the governed SparkExecutor
        const executor = await createSparkExecutor({ registryService: this.registry });
        const result = await executor.executeSparkTask(
            spark.id,
            spark.name,
            spark.isolationMode ?? 'direct',
            effectivePrompt,
            {
                allowedTools: spark.allowedTools,
                allowedDomains: spark.allowedDomains,
                networkConfig: spark.networkConfig,
                timeoutMs: spark.maxConcurrency * 60000, // rough estimate
                allowMutatingTools: true,
                approvalId: null,
            }
        );

        const output = `⚡ [Target: ${spark.name} (${spark.id})] -> ${effectivePrompt}\nSoul: ${spark.role}\nStatus: ${result.error ? 'Failed' : 'Completed'}\n${result.output ? `Output: ${result.output.slice(0, 500)}${result.output.length > 500 ? '...' : ''}` : ''}`;
        return {
            success: !result.error,
            message: result.error ? `Spark execution failed: ${result.error}` : `Routed to Spark "${spark.name}" and executed.`,
            formattedOutput: output,
            data: {
                sparkId: spark.id,
                sparkName: spark.name,
                role: spark.role,
                prompt: effectivePrompt,
                peerDescriptor: this.registry.toPeerDescriptor(spark),
                executionResult: result,
            },
        };
      }

      default: {
        return {
          success: false,
          message: `Unknown action "${String(action)}". Valid actions: list, info, create, toggle, delete, run.`,
          error: 'UNKNOWN_ACTION',
        };
      }
    }
  }

  private formatSparkList(sparks: readonly SparkDefinition[]): string {
    const lines: string[] = [];
    lines.push('⚡ Zavorth Sparks (Autonomous Agents)');
    lines.push('====================================');
    if (sparks.length === 0) {
      lines.push('  No Sparks configured yet. Create one with /spark create <name> [role]');
    } else {
      for (const spark of sparks) {
        const swarmTag = spark.swarmEnabled ? '[SWARM ON]' : '[SWARM OFF]';
        const toolsTag = `${spark.allowedTools?.length ?? 0} tools`;
        lines.push(`  • ${spark.id} (${spark.name}) - ${spark.role}`);
        lines.push(`    Status: ${swarmTag} | ${toolsTag} | Model: ${spark.modelPreference || 'default'}`);
      }
    }
    lines.push('');
    lines.push('Chat-First: invoke any Spark directly with @<id> <task> or /spark run <id> <task>');
    return lines.join('\n');
  }

  private formatSparkDetails(spark: SparkDefinition): string {
    const lines: string[] = [];
    lines.push(`⚡ Spark Details: ${spark.name} (${spark.id})`);
    lines.push('====================================');
    lines.push(`Role: ${spark.role}`);
    lines.push(`SOUL: ${spark.systemPrompt ? 'declared' : 'None'}`);
    lines.push(`Isolation: ${spark.isolationMode}`);
    lines.push(`Swarm Mesh: ${spark.swarmEnabled ? 'Active Peer' : 'Disabled'}`);
    lines.push(`Model Preference: ${spark.modelPreference || 'Inherit'}`);
    lines.push(`Allowed Tools: ${spark.allowedTools?.join(', ') || 'All (unrestricted)'}`);
    lines.push(`Routines: ${spark.scheduleRoutines?.length ?? 0} periodic routines`);
    lines.push('');
    lines.push('--- SOUL.md Preview ---');
    const soulPreview = (spark.systemPrompt || '').slice(0, 300);
    lines.push(soulPreview + ((spark.systemPrompt?.length ?? 0) > 300 ? '...' : ''));
    return lines.join('\n');
  }
}

export const defaultSparkCommandDescriptor = new SparkCommandDescriptor();
