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
import {
    BrowserControlLease,
    BrowserLeaseCorruptError,
    type BrowserLeaseHolder,
} from '../../../../ecosystem/tool-runtime/tools/browser/BrowserControlLease.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { CompanionModeServiceToken } from '../../../../../bootstrap/companionModeServiceToken.js';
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

/** Browser-control sub-result for `/companion browser …` (no mode state). */
export type CompanionBrowserControlData = {
  readonly kind: 'browser_control';
  readonly holder: BrowserLeaseHolder | null;
  readonly epoch: number;
  readonly state?: undefined;
};

/**
 * Result payload across /companion actions: the mode snapshot for the
 * historical verbs, the setup proposal, the saved profile, or the browser
 * control lease snapshot. The `state?: undefined` marks keep snapshot-only
 * consumers typechecking; onboarding and browser payloads never carry a mode
 * state.
 */
export type CompanionModeCommandData =
  | CompanionModeSnapshot
  | (CompanionSetupProposal & { readonly state?: undefined })
  | (CompanionProfile & { readonly state?: undefined })
  | CompanionBrowserControlData;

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
    },
  };

  private modeService: CompanionModeService | null = null;
  private fallbackBrowserLease: BrowserControlLease | null = null;

  public constructor(
    private readonly serviceOptions?: CompanionModeServiceOptions,
    private readonly browserControlLease?: BrowserControlLease,
  ) {}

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

    if (action === 'browser') {
      try {
        return await this.executeBrowserControl(this.resolveBrowserVerb(args));
      } catch (error: unknown) {
        if (error instanceof BrowserLeaseCorruptError) {
          return {
            success: false,
            message:
              'The browser control lease file is corrupt. Run /companion browser take to re-establish operator control.',
            error: 'BROWSER_LEASE_CORRUPT',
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

  /**
   * Human-facing browser-control verbs over the same on-disk lease the
   * Playwright runtime gates on. `take` is the operator's explicit takeover:
   * it preempts any holder, per the human-sovereignty rule.
   */
  private async executeBrowserControl(
    verb: 'take' | 'give' | 'status',
  ): Promise<CommandExecutionResult<CompanionModeCommandData>> {
    const lease = this.browserLease();

    if (verb === 'take') {
      const taken = lease.humanTakeover('operator command: /companion browser take');
      return {
        success: true,
        message: 'You have the wheel: Thea browser actions now fail closed.',
        formattedOutput:
          'You have the wheel. Every autonomous browser action (screenshot included) now fails ' +
          `closed with HUMAN_HAS_CONTROL (lease epoch ${taken.epoch}). ` +
          'Hand it back with /companion browser give.',
        data: { kind: 'browser_control', holder: taken.holder, epoch: taken.epoch },
      };
    }

    if (verb === 'give') {
      const released = lease.release('human');
      if (!released) {
        const current = lease.status();
        return {
          success: false,
          message:
            current.holder === 'agent'
              ? 'Thea holds the browser control lease; there is no human-held control to give back.'
              : 'Nobody holds the browser control lease; there is nothing to give back.',
          error: 'NOT_HELD_BY_HUMAN',
          data: { kind: 'browser_control', holder: current.holder, epoch: current.epoch },
        };
      }
      return {
        success: true,
        message: 'Browser control handed back. Thea may drive the browser again.',
        formattedOutput: 'Browser control handed back. Thea may drive the browser again.',
        data: { kind: 'browser_control', holder: null, epoch: 0 },
      };
    }

    const current = lease.status();
    return {
      success: true,
      message:
        current.holder === null
          ? 'Nobody holds the browser control lease; Thea may drive the browser.'
          : `Browser control is held by ${current.holder} (lease epoch ${current.epoch}).`,
      formattedOutput:
        current.holder === null
          ? 'Browser control: free (nobody holds the wheel).'
          : `Browser control: held by ${current.holder} (lease epoch ${current.epoch}).`,
      data: { kind: 'browser_control', holder: current.holder, epoch: current.epoch },
    };
  }

  /**
   * The lease instance whose on-disk document the Playwright runtime gates
   * on. Explicitly injected leases win (tests); the fallback uses the same
   * default path as the tool, so both sides observe one shared document.
   */
  private browserLease(): BrowserControlLease {
    if (this.browserControlLease) {
      return this.browserControlLease;
    }
    if (!this.fallbackBrowserLease) {
      this.fallbackBrowserLease = new BrowserControlLease();
    }
    return this.fallbackBrowserLease;
  }

  private applyTransition(
    action: Exclude<CompanionModeAction, 'status' | 'setup' | 'apply' | 'browser'>,
  ): CompanionModeSnapshot {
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
