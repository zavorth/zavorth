/**
 * MessageOriginAuthorityGuard — server-stamped message origin authority
 * separation and hard outside-fed write guard.
 *
 * Invariant: text arriving from outside the operator's direct first-party
 * surface (webhooks, external channels, MCP relays, forwarded messages) can
 * NEVER write to connected apps or local MCP tools on its own say — not even
 * when the agent is configured to "always-approve" or "never-ask".
 */

export type MessageOriginKind =
  | 'app'
  | 'mcp'
  | 'channel'
  | 'webhook'
  | 'agent'
  | 'system'
  | 'unknown';

export type AgentApprovalMode = 'ask-every-time' | 'ask-risky' | 'always-approve' | 'never-ask';

export interface MessageOriginContext {
  readonly origin: MessageOriginKind;
  readonly isForwarded?: boolean;
  readonly verifiedOwnerDirectDm?: boolean;
}

export interface OutsideWriteEvaluationInput {
  readonly context: MessageOriginContext;
  readonly isWriteAction: boolean;
  readonly approvalMode: AgentApprovalMode;
}

export interface OutsideWriteEvaluationResult {
  readonly decision: 'allow' | 'require-human-approval' | 'deny';
  readonly allowAlwaysRule: boolean;
  readonly isOutsideFed: boolean;
  readonly reason: string;
}

/**
 * Returns true only when the message is proven to be directly authored by the
 * operator (first-party app input or verified non-forwarded owner DM).
 */
export function isOwnTypedOrigin(context: MessageOriginContext): boolean {
  if (context.isForwarded) return false;
  if (context.origin === 'app') return true;
  if (context.origin === 'channel' && context.verifiedOwnerDirectDm === true) {
    return true;
  }
  return false;
}

/**
 * Only directly authored operator messages may teach standing rules, update
 * long-term memory as user authority, create recurring routines, or grant
 * standing auto-approvals.
 */
export function canMutateOperatorAuthority(context: MessageOriginContext): boolean {
  return isOwnTypedOrigin(context);
}

/**
 * Hard outside-fed write guard:
 * - Read actions are not blocked by this guard.
 * - Direct operator-authored writes follow the configured approval mode.
 * - Outside-fed writes (`webhook`, `mcp`, unverified `channel`, forwarded text,
 *   `unknown`) are NEVER silently approved:
 *     - Under `never-ask`: refused outright (`deny`).
 *     - Under any other mode (including `always-approve`): forced to per-call
 *       human approval with `allowAlwaysRule: false`.
 */
export function evaluateOutsideFedWriteGuard(
  input: OutsideWriteEvaluationInput,
): OutsideWriteEvaluationResult {
  const isOutsideFed = !isOwnTypedOrigin(input.context) && input.context.origin !== 'system';

  if (!input.isWriteAction) {
    return {
      decision: 'allow',
      allowAlwaysRule: !isOutsideFed,
      isOutsideFed,
      reason: 'read_only_action',
    };
  }

  if (!isOutsideFed) {
    if (input.approvalMode === 'always-approve' || input.approvalMode === 'never-ask') {
      return {
        decision: 'allow',
        allowAlwaysRule: true,
        isOutsideFed: false,
        reason: 'owner_authored_auto_approved',
      };
    }
    return {
      decision: 'require-human-approval',
      allowAlwaysRule: true,
      isOutsideFed: false,
      reason: 'owner_authored_standard_approval',
    };
  }

  if (input.approvalMode === 'never-ask') {
    return {
      decision: 'deny',
      allowAlwaysRule: false,
      isOutsideFed: true,
      reason: 'outside_fed_write_denied_under_never_ask',
    };
  }

  return {
    decision: 'require-human-approval',
    allowAlwaysRule: false,
    isOutsideFed: true,
    reason: 'outside_fed_write_requires_per_call_human_approval',
  };
}
