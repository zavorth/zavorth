/**
 * Unified failure-presentation contract (hardening phase U1).
 *
 * One wire shape every surface renders failures from. The taxon converges the
 * three historical error taxonomies (canonical runtime classes, provider
 * failure categories, CLI operational kinds) into a single presentation
 * pair `{ class, code }`; severity/retry/recovery guidance is derived from it
 * deterministically so every surface explains failures identically.
 *
 * LEI ZERO: `apiKeyEnv` carries an environment variable NAME only — never a
 * secret value. `rawCapped` is redacted before it can reach any surface.
 */
import { CONTRACTS } from '../registry.js';
import type { RuntimeFailureClass } from '../runtime/model/RuntimeFailureTaxonomy.js';

export const FAILURE_PRESENTATION_CONTRACT_VERSION = CONTRACTS.FAILURE_PRESENTATION;

/**
 * What the user can do next. Flags with a fixed CLI command are mapped through
 * {@link RECOVERY_FLAG_COMMANDS}; `retry`, `editMessage` and `topUpBilling`
 * are surface affordances with no fixed command.
 */
export type FailureRecoveryFlag =
  | 'retry'
  | 'runDoctor'
  | 'runSetup'
  | 'switchProvider'
  | 'catalogSync'
  | 'checkConfig'
  | 'editMessage'
  | 'topUpBilling';

/** Canonical runtime failure classes plus the operational bucket for local setup/environment failures. */
export type PresentationFailureClass = RuntimeFailureClass | 'operational';

/** The wire presentation every failure block carries. */
export type FailurePresentation = {
  contractVersion: typeof FAILURE_PRESENTATION_CONTRACT_VERSION;
  /** Converged taxon: exactly one class and one code. */
  taxon: {
    class: PresentationFailureClass;
    code: string;
  };
  severity: 'recoverable' | 'blocked' | 'error';
  /**
   * User-facing guidance: whether a MANUAL retry can make progress. NOT
   * authorization for engine auto-retry — that stays with the runtime
   * taxonomy's `isRetryableFailureClass` (e.g. `aborted` is retryable here
   * because the user can re-send, but the engine must never auto-retry it).
   */
  retryable: boolean;
  recovery: FailureRecoveryFlag[];
  /** Human-facing provider label (e.g. 'OpenAI'); optional. */
  providerLabel?: string;
  /** Environment variable NAME that carries the provider key; never a value. */
  apiKeyEnv?: string;
  /** ISO timestamp when the rate-limit window resets, when known. */
  resetsAt?: string;
  /** Redacted first line of the underlying error, capped at 300 chars. */
  rawCapped?: string;
  /** Correlation reference, 'err_' + 8 hex, generated only when rawCapped exists. */
  reference?: string;
};

/**
 * Pure table mapping recovery flags to the real CLI command that performs the
 * recovery. Verified against the command registry and existing guided-fix
 * guidance ('zavorth doctor', 'zavorth setup', 'zavorth providers switch',
 * 'zavorth catalog sync'). Affordance-only flags are intentionally absent.
 */
export const RECOVERY_FLAG_COMMANDS: Readonly<Partial<Record<FailureRecoveryFlag, string>>> = {
  runDoctor: 'zavorth doctor',
  runSetup: 'zavorth setup',
  switchProvider: 'zavorth providers switch',
  catalogSync: 'zavorth catalog sync',
  checkConfig: 'zavorth doctor',
};
