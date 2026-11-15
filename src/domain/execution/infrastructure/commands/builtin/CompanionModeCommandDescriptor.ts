import type {
  CommandExecutionContext,
  CommandExecutionResult,
  UniversalCommandDescriptor,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { describeEnvelopeCard } from '../../../../channels/companion/application/services/CompanionAutonomyResolver.js';
import { SparkRegistryService } from '../../../../ecosystem/sparks/application/services/SparkRegistryService.js';
import type { SparkDefinition } from '../../../../ecosystem/sparks/contracts/SparkContracts.js';
import { createSparkExecutor } from '../../../../ecosystem/sparks/application/services/SparkExecutor.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { CompanionOnboardingToken } from '../../../../../bootstrap/companionOnboardingToken.js';

export interface CompanionModeCommandArgs {
  readonly action?:
    | 'status'
    | 'activate'
    | 'pause'
    | 'resume'
    | 'exit'
    | 'setup'
    | 'apply'
    | 'browser';
  readonly browser?: 'take' | 'give' | 'status';
  readonly _?: readonly string[];
  readonly [key: string]: unknown;
}

type CompanionModeAction = NonNullable<CompanionModeCommandArgs['action']>;

export type CompanionModeCommandData = Record<string, unknown>;

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseWatchSources(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!isUnknownArray(value)) {
    throw new TypeError('watch must be an array of source identifiers.');
  }
  return value.map((source) => {
    if (typeof source !== 'string') {
      throw new TypeError('watch must contain only source identifiers.');
    }
    return source;
  });
}

function parseNotes(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new TypeError('notes must be an object.');
  }
  return value;
}

const POSITIONAL_ACTIONS: Record<string, CompanionModeAction> = {
  status: 'status',
  activate: 'activate',
  on: 'activate',
  pause: 'pause',
  resume: 'resume',
  exit: 'exit',
  off: 'exit',
  setup: 'setup',
  apply: 'apply',
  browser: 'browser',
};

/**
 * `/companion` — the explicit consent surface for the Thea companion.
 * The explicit command is the approval: no background activation, ever.
 * 
 * U3: Bot Mode = Spark Mask. Thea is now a Spark with isolationMode='desktop'.
 * All actions delegate to Spark commands via SparkExecutor.
 */
export class CompanionModeCommandDescriptor
  implements UniversalCommandDescriptor<CompanionModeCommandArgs, CompanionModeCommandData> {
  public readonly id = 'companion.mode';
  public readonly name = 'Thea Companion';
  public readonly description =
    'Manages Thea companion (a Spark with isolationMode=desktop).';
  public readonly toolName = 'companion_mode';
  public readonly slashAliases = ['/companion', '/thea'] as const;
  public readonly group = 'general' as const;
  public readonly riskLevel = 'safe_mutation' as const;
  public readonly requiresApproval = false;

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string' as const,
        description: 'Action to perform: status, activate, pause, resume, exit, setup, apply, or browser.',
        enum: ['status', 'activate', 'pause', 'resume', 'exit', 'setup', 'apply', 'browser'],
      },
      browser: {
        type: 'string' as const,
        description:
          'Browser-control verb for the "browser" action: take (operator takes the wheel), give (hand it back), or status.',
        enum: ['take', 'give', 'status'],
      },
      watch: {
        type: 'array' as const,
        description:
          'Watch sources to save into the Thea profile (connector or repository identifiers); defaults to every discovered candidate.',
      },
      briefTime: {
        type: 'string' as const,
        description: 'Daily brief time as a 24-hour HH:MM value, e.g. 08:00.',
      },
      quietStart: {
        type: 'string' as const,
        description: 'Quiet hours start as a 24-hour HH:MM value, e.g. 23:00.',
      },
      quietEnd: {
        type: 'string' as const,
        description: 'Quiet hours end as a 24-hour HH:MM value, e.g. 07:00.',
      },
      notes: {
        type: 'object' as const,
        description: 'Free-form notes saved into the Thea profile.',
      },
    },
    additionalProperties: true,
  };

  public constructor(private readonly storageRoot?: string) {}

  public async execute(
    args: CompanionModeCommandArgs,
    _context?: CommandExecutionContext,
  ): Promise<CommandExecutionResult<CompanionModeCommandData>> {
    const action = this.resolveAction(args);

    // Migrate legacy companion mode state to Thea spark if needed
    const registry = new SparkRegistryService(this.storageRoot ? { storageRoot: this.storageRoot } : undefined);
    await registry.migrateCompanionModeIfNeeded();

    // Ensure Thea spark exists
    const thea = registry.getOrCreateTheaSpark();

    const positional = args._ ?? [];

    switch (action) {
      case 'status': {
        const spark = registry.getSpark('thea');
        if (!spark) {
          return {
            success: true,
            message: 'Thea companion is not initialized.',
            formattedOutput: 'Thea companion is not initialized. Run "/companion activate" to initialize.',
            data: { state: 'off', thea: null },
          };
        }
        const status = spark.swarmEnabled ? 'active' : 'off';
        return {
          success: true,
          message: `Thea companion is ${status}.`,
          formattedOutput: `Thea companion is ${status}.`,
          data: { state: status, thea: { id: spark.id, name: spark.name, swarmEnabled: spark.swarmEnabled } },
        };
      }

      case 'activate': {
        const updated = registry.updateSpark('thea', { swarmEnabled: true });
        return {
          success: true,
          message: 'Thea companion activated.',
          formattedOutput: 'Thea companion activated.',
          data: { state: 'active', thea: { id: updated.id, name: updated.name, swarmEnabled: updated.swarmEnabled } },
        };
      }

      case 'pause': {
        const currentSpark = registry.getSpark('thea');
        if (!currentSpark || !currentSpark.swarmEnabled) {
          return {
            success: false,
            message: 'Cannot pause: Thea companion is not active.',
            error: 'INVALID_ACTION',
          };
        }
        const updated = registry.updateSpark('thea', { swarmEnabled: false });
        return {
          success: true,
          message: 'Thea companion paused.',
          formattedOutput: 'Thea companion paused.',
          data: { state: 'paused', thea: { id: updated.id, name: updated.name, swarmEnabled: updated.swarmEnabled } },
        };
      }

      case 'resume': {
        const updated = registry.updateSpark('thea', { swarmEnabled: true });
        return {
          success: true,
          message: 'Thea companion resumed.',
          formattedOutput: 'Thea companion resumed.',
          data: { state: 'active', thea: { id: updated.id, name: updated.name, swarmEnabled: updated.swarmEnabled } },
        };
      }

      case 'exit': {
        const updated = registry.updateSpark('thea', { swarmEnabled: false });
        return {
          success: true,
          message: 'Thea companion deactivated.',
          formattedOutput: 'Thea companion deactivated.',
          data: { state: 'off', thea: { id: updated.id, name: updated.name, swarmEnabled: updated.swarmEnabled } },
        };
      }

      case 'browser': {
        const verb = this.resolveBrowserVerb(args);
        const executor = await createSparkExecutor({
          registryService: new SparkRegistryService(this.storageRoot ? { storageRoot: this.storageRoot } : undefined),
        });

        const result = await executor.executeSparkTask(
          'thea',
          'Thea',
          'desktop',
          verb === 'take' ? 'browser take' : verb === 'give' ? 'browser give' : 'browser status',
          {
            allowedTools: ['browser_navigate', 'browser_click', 'browser_type', 'browser_screenshot', 'browser_fill', 'browser_snapshot'],
            allowedDomains: ['browser', 'desktop'],
            timeoutMs: 30000,
            allowMutatingTools: true,
          }
        );

        return {
          success: !result.error,
          message: result.error ? `Browser control ${verb} failed: ${result.error}` : `Browser control ${verb} executed.`,
          formattedOutput: result.error ? `Browser control ${verb} failed: ${result.error}` : `Browser control ${verb} executed.`,
          data: { kind: 'browser_control', result },
        };
      }

      case 'setup':
      case 'apply': {
        // Delegate to onboarding (kept for backward compatibility)
        const onboarding = ServiceRegistry.has(CompanionOnboardingToken)
          ? ServiceRegistry.get(CompanionOnboardingToken)
          : null;
        if (!onboarding) {
          return {
            success: false,
            message: 'Thea onboarding requires the booted companion composition.',
            error: 'SERVICE_UNAVAILABLE',
          };
        }
        if (action === 'setup') {
          const proposal = await onboarding.buildProposal();
          return {
            success: true,
            message: 'Thea setup proposal ready.',
            formattedOutput: proposal.card,
            data: { proposal },
          };
        }
        try {
          const profile = await onboarding.applyProposal({
            watchSources: parseWatchSources(args.watch),
            briefTime: typeof args.briefTime === 'string' ? args.briefTime : undefined,
            quietStart: typeof args.quietStart === 'string' ? args.quietStart : undefined,
            quietEnd: typeof args.quietEnd === 'string' ? args.quietEnd : undefined,
            notes: parseNotes(args.notes),
          });
          return {
            success: true,
            message: 'Thea profile saved.',
            formattedOutput: `Thea profile saved: watching ${profile.watchSources.length} source(s), daily brief at ${profile.briefTime}, quiet hours ${profile.quietHours.start} - ${profile.quietHours.end}.`,
            data: { profile },
          };
        } catch (error) {
          if (error instanceof (await import('../../../../channels/companion/contracts/CompanionProfileContracts.js')).CompanionProfileValidationError) {
            return {
              success: false,
              message: error.message,
              error: 'INVALID_PROFILE',
            };
          }
          throw error;
        }
      }

      default:
        return {
          success: false,
          message: `Unknown action "${action}". Valid actions: status, activate, pause, resume, exit, browser, setup, apply.`,
          error: 'UNKNOWN_ACTION',
        };
    }
  }

  private resolveAction(args: CompanionModeCommandArgs): CompanionModeAction {
    const positional = args._ ?? [];
    if (positional.length > 0) {
      return POSITIONAL_ACTIONS[positional[0].toLowerCase()] ?? 'status';
    }
    if (typeof args.action === 'string' && args.action.length > 0) {
      return POSITIONAL_ACTIONS[args.action.toLowerCase()] ?? 'status';
    }
    return 'status';
  }

  private resolveBrowserVerb(args: CompanionModeCommandArgs): 'take' | 'give' | 'status' {
    const positional = args._ ?? [];
    const raw = positional.length > 1 ? positional[1] : args.browser;
    if (typeof raw === 'string') {
      const verb = raw.toLowerCase();
      if (verb === 'take' || verb === 'give' || verb === 'status') {
        return verb;
      }
    }
    return 'status';
  }
}

export const defaultCompanionModeCommandDescriptor = new CompanionModeCommandDescriptor();