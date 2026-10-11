export type AccessDecisionType = 'allow' | 'deny' | 'ask-owner';

export interface AccessPolicyDecision {
  readonly decision: AccessDecisionType;
  readonly actorId: string;
  readonly action: string;
  readonly reason: string;
  readonly timestamp: string;
  readonly requiresPin?: boolean;
}
