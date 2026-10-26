/**
 * Decides whether an external agent invocation resumes a persisted session.
 *
 * Resume happens only when all of the following hold:
 * - the profile declares resume mode `flag` with a safe flag template,
 * - a binding exists for the profile,
 * - the binding's transport matches the transport being invoked now.
 *
 * ACP is registered as informational: the runtime creates a fresh ACP session
 * per invocation today, so a stored ACP session id is audit metadata, not a
 * resume handle.
 */

import type { ExternalAgentSessionBinding, SessionResumeProfileConfig, SessionResumeMode } from '../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import { buildResumeArgs, isValidSessionId } from '../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import type { TransportKind } from '../../domain/ecosystem/domain/external-agents/TransportKind.js';

export type SessionResumeDecision = {
  attempted: boolean;
  applied: boolean;
  sessionId: string | null;
  resumeArgs: string[];
  reason: string | null;
};

export type SessionResumeInput = {
  profileId: string;
  config: SessionResumeProfileConfig | null | undefined;
  binding: ExternalAgentSessionBinding | null;
  transportKind: TransportKind;
};

export type SessionResumeServiceRuntime = {
  now?: () => Date;
};

export class SessionResumeService {
  private readonly now: () => Date;

  constructor(runtime: SessionResumeServiceRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
  }

  public resolve(input: SessionResumeInput): SessionResumeDecision {
    const notAttempted = { attempted: false, applied: false, sessionId: null, resumeArgs: [], reason: null };
    const mode: SessionResumeMode = input.config?.mode ?? 'none';
    if (mode !== 'flag') {
      return notAttempted;
    }
    if (!input.config?.flagTemplate) {
      return { attempted: true, applied: false, sessionId: null, resumeArgs: [], reason: 'resume mode is flag but no flag template is configured.' };
    }
    if (!input.binding || !isValidSessionId(input.binding.sessionId)) {
      return { attempted: true, applied: false, sessionId: null, resumeArgs: [], reason: 'no previous session binding for this profile.' };
    }
    if (input.binding.transportKind !== input.transportKind) {
      return { attempted: true, applied: false, sessionId: null, resumeArgs: [], reason: `binding transport (${input.binding.transportKind}) differs from invocation transport (${input.transportKind}).` };
    }

    const resumeArgs = buildResumeArgs(input.config.flagTemplate, input.binding.sessionId);
    if (!resumeArgs) {
      return { attempted: true, applied: false, sessionId: null, resumeArgs: [], reason: 'flag template or session id failed the safety pattern.' };
    }

    return { attempted: true, applied: true, sessionId: input.binding.sessionId, resumeArgs, reason: null };
  }

  /** Touches the binding after a successful resumed invocation. */
  public touch(binding: ExternalAgentSessionBinding): ExternalAgentSessionBinding {
    return {
      ...binding,
      lastUsedAt: this.now().toISOString(),
      useCount: binding.useCount + 1,
    };
  }
}
