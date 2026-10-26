import type {
  CommandExecutionContext,
  CommandExecutionResult,
  UniversalCommandDescriptor,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { describeEnvelopeCard } from '../../../../channels/companion/application/services/CompanionAutonomyResolver.js';
import {
  CompanionModeService,
  type CompanionModeServiceOptions,
} from '../../../../channels/companion/application/services/CompanionModeService.js';
import {
  CompanionModeTransitionError,
  type CompanionModeSnapshot,
} from '../../../../channels/companion/contracts/CompanionModeContracts.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { CompanionModeServiceToken } from '../../../../../bootstrap/companionModeServiceToken.js';

export interface CompanionModeCommandArgs {
  readonly action?: 'status' | 'activate' | 'pause' | 'resume' | 'exit';
  readonly _?: readonly string[];
  readonly [key: string]: unknown;
}

type CompanionModeAction = NonNullable<CompanionModeCommandArgs['action']>;

const POSITIONAL_ACTIONS: Record<string, CompanionModeAction> = {
  status: 'status',
  activate: 'activate',
  on: 'activate',
  pause: 'pause',
  resume: 'resume',
  exit: 'exit',
  off: 'exit',
};

/**
 * `/companion` — the explicit consent surface for the Thea companion mode.
 * The explicit command is the approval: no background activation, ever.
 */
export class CompanionModeCommandDescriptor
  implements UniversalCommandDescriptor<CompanionModeCommandArgs, CompanionModeSnapshot> {
  public readonly id = 'companion.mode';
  public readonly name = 'Thea Companion Mode';
  public readonly description =
    'Activates, pauses, or exits the Thea companion mode (autonomy envelope over the same runtime).';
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
        description: 'Action to perform: status, activate, pause, resume, or exit.',
        enum: ['status', 'activate', 'pause', 'resume', 'exit'],
      },
    },
  };

  private modeService: CompanionModeService | null = null;

  public constructor(private readonly serviceOptions?: CompanionModeServiceOptions) {}

  public async execute(
    args: CompanionModeCommandArgs,
    _context?: CommandExecutionContext,
  ): Promise<CommandExecutionResult<CompanionModeSnapshot>> {
    const action = this.resolveAction(args);

    if (action === 'status') {
      const snapshot = this.service().snapshot();
      return {
        success: true,
        message: `Thea companion mode is ${snapshot.state}.`,
        formattedOutput: describeEnvelopeCard(snapshot.state, snapshot.envelope),
        data: snapshot,
      };
    }

    try {
      const snapshot = this.applyTransition(action);
      if (action === 'activate') {
        return {
          success: true,
          message: 'Thea companion mode activated.',
          formattedOutput: describeEnvelopeCard(snapshot.state, snapshot.envelope),
          data: snapshot,
        };
      }
      return {
        success: true,
        message: `Thea companion mode is now ${snapshot.state}.`,
        formattedOutput: `Thea companion mode is now ${snapshot.state}.`,
        data: snapshot,
      };
    } catch (error: unknown) {
      if (error instanceof CompanionModeTransitionError) {
        return {
          success: false,
          message: error.message,
          error: 'ILLEGAL_TRANSITION',
        };
      }
      throw error;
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

  private applyTransition(action: Exclude<CompanionModeAction, 'status'>): CompanionModeSnapshot {
    const service = this.service();
    switch (action) {
      case 'activate':
        return service.activate();
      case 'pause':
        return service.pause();
      case 'resume':
        return service.resume();
      case 'exit':
        return service.exit();
    }
  }

  /**
   * Resolves the registered, bus-wired instance once the companion
   * composition has booted; otherwise falls back to a local instance with no
   * bus. Explicit service options always win, keeping tests deterministic.
   */
  private service(): CompanionModeService {
    if (this.modeService) {
      return this.modeService;
    }
    if (!this.serviceOptions && ServiceRegistry.has(CompanionModeServiceToken)) {
      this.modeService = ServiceRegistry.get(CompanionModeServiceToken);
      return this.modeService;
    }
    this.modeService = new CompanionModeService(this.serviceOptions);
    return this.modeService;
  }
}

export const defaultCompanionModeCommandDescriptor = new CompanionModeCommandDescriptor();
