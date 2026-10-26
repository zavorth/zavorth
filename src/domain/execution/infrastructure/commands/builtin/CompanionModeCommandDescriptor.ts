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
import {
  CompanionProfileValidationError,
  type CompanionProfile,
  type CompanionSetupProposal,
} from '../../../../channels/companion/contracts/CompanionProfileContracts.js';
import type { CompanionOnboardingService } from '../../../../channels/companion/application/services/CompanionOnboardingService.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { CompanionModeServiceToken } from '../../../../../bootstrap/companionModeServiceToken.js';
import { CompanionOnboardingToken } from '../../../../../bootstrap/companionOnboardingToken.js';

export interface CompanionModeCommandArgs {
  readonly action?: 'status' | 'activate' | 'pause' | 'resume' | 'exit' | 'setup' | 'apply';
  readonly _?: readonly string[];
  readonly [key: string]: unknown;
}

type CompanionModeAction = NonNullable<CompanionModeCommandArgs['action']>;

/**
 * Result payload across /companion actions: the mode snapshot for the
 * historical verbs, the setup proposal, or the saved profile. The
 * `state?: undefined` marks keep snapshot-only consumers typechecking;
 * onboarding payloads never carry a mode state.
 */
export type CompanionModeCommandData =
  | CompanionModeSnapshot
  | (CompanionSetupProposal & { readonly state?: undefined })
  | (CompanionProfile & { readonly state?: undefined });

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
};

/**
 * `/companion` — the explicit consent surface for the Thea companion mode.
 * The explicit command is the approval: no background activation, ever.
 */
export class CompanionModeCommandDescriptor
  implements UniversalCommandDescriptor<CompanionModeCommandArgs, CompanionModeCommandData> {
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
        description: 'Action to perform: status, activate, pause, resume, exit, setup, or apply.',
        enum: ['status', 'activate', 'pause', 'resume', 'exit', 'setup', 'apply'],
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
    },
  };

  private modeService: CompanionModeService | null = null;

  public constructor(private readonly serviceOptions?: CompanionModeServiceOptions) {}

  public async execute(
    args: CompanionModeCommandArgs,
    _context?: CommandExecutionContext,
  ): Promise<CommandExecutionResult<CompanionModeCommandData>> {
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

    if (action === 'setup') {
      const onboarding = this.onboarding();
      if (!onboarding) {
        return {
          success: false,
          message: 'Thea onboarding requires the booted companion composition.',
          error: 'SERVICE_UNAVAILABLE',
        };
      }
      const proposal = await onboarding.buildProposal();
      return {
        success: true,
        message: 'Thea setup proposal ready.',
        formattedOutput: proposal.card,
        data: proposal,
      };
    }

    if (action === 'apply') {
      const onboarding = this.onboarding();
      if (!onboarding) {
        return {
          success: false,
          message: 'Thea onboarding requires the booted companion composition.',
          error: 'SERVICE_UNAVAILABLE',
        };
      }
      try {
        const profile = await onboarding.applyProposal({
          watchSources: this.isStringArray(args.watch) ? args.watch : undefined,
          briefTime: typeof args.briefTime === 'string' ? args.briefTime : undefined,
          quietStart: typeof args.quietStart === 'string' ? args.quietStart : undefined,
          quietEnd: typeof args.quietEnd === 'string' ? args.quietEnd : undefined,
          notes: this.isPlainRecord(args.notes) ? args.notes : undefined,
        });
        return {
          success: true,
          message: 'Thea profile saved.',
          formattedOutput:
            `Thea profile saved: watching ${profile.watchSources.length} source(s), ` +
            `daily brief at ${profile.briefTime}, quiet hours ${profile.quietHours.start} - ${profile.quietHours.end}.`,
          data: profile,
        };
      } catch (error: unknown) {
        if (error instanceof CompanionProfileValidationError) {
          return {
            success: false,
            message: error.message,
            error: 'INVALID_PROFILE',
          };
        }
        throw error;
      }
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

  private applyTransition(action: Exclude<CompanionModeAction, 'status' | 'setup' | 'apply'>): CompanionModeSnapshot {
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

  /**
   * Onboarding is only ever the registered, booted companion composition
   * instance: construction needs the discovery adapters, so there is no
   * local fallback.
   */
  private onboarding(): CompanionOnboardingService | null {
    return ServiceRegistry.has(CompanionOnboardingToken)
      ? ServiceRegistry.get(CompanionOnboardingToken)
      : null;
  }

  private isStringArray(value: unknown): value is readonly string[] {
    return Array.isArray(value) && value.every((item) => typeof item === 'string');
  }

  private isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}

export const defaultCompanionModeCommandDescriptor = new CompanionModeCommandDescriptor();
