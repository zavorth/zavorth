import { DomainFacadeBase, type DomainSnapshot } from '../../shared/kernel/DomainFacadeBase.js';
import {
  ALWAYS_BLOCKED_TOOL_IDENTIFIERS,
  ALWAYS_BLOCKED_TOOL_PATTERNS,
  APPROVAL_POSTURE_CONTRACT_VERSION,
} from './posture/ApprovalPostureContract.js';
import { ApprovalPostureResolver } from './posture/ApprovalPostureResolver.js';

type GovernanceFacadeRuntime = {
  now?: () => Date;
};

export type GovernanceDomainSnapshot = DomainSnapshot & {
  metrics: {
    contractVersion: string;
    invariantRules: number;
    alwaysBlockedIdentifiers: number;
    alwaysBlockedPatterns: number;
    resolverReady: boolean;
  };
};

const INVARIANT_RULE_COUNT = 7;

export class GovernanceFacade extends DomainFacadeBase<GovernanceDomainSnapshot> {
  private readonly clock: () => Date;

  constructor(runtime: GovernanceFacadeRuntime = {}) {
    super('governance', 'Governance', runtime.now);
    this.clock = runtime.now || (() => new Date());
  }

  public buildSnapshot(): GovernanceDomainSnapshot {
    const probe = ApprovalPostureResolver.resolve({
      toolName: '__governance_facade_probe__',
      currentTimeIso: this.clock().toISOString(),
    });

    return this.composeSnapshot({
      summary:
        'Governance facade active: approval posture resolver, policy and approval-lease domains consolidated.',
      details: [
        `Approval posture contract ${APPROVAL_POSTURE_CONTRACT_VERSION} enforced by ${INVARIANT_RULE_COUNT} fail-closed invariant rules.`,
        `${ALWAYS_BLOCKED_TOOL_IDENTIFIERS.size} always-blocked tool identifiers and ${ALWAYS_BLOCKED_TOOL_PATTERNS.length} always-blocked patterns are inviolable.`,
        `Probe resolution completed with decision "${probe.decision}" (source: ${probe.source}).`,
      ],
      metrics: {
        contractVersion: probe.contractVersion,
        invariantRules: INVARIANT_RULE_COUNT,
        alwaysBlockedIdentifiers: ALWAYS_BLOCKED_TOOL_IDENTIFIERS.size,
        alwaysBlockedPatterns: ALWAYS_BLOCKED_TOOL_PATTERNS.length,
        resolverReady: true,
      },
    }) as GovernanceDomainSnapshot;
  }
}
