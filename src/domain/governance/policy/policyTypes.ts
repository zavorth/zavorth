import { z } from 'zod';

export const policyDecisionSchema = z.object({
  decision: z.enum(['hard_deny', 'soft_deny', 'allow', 'defer']),
  rule: z.string().min(1).max(160),
  reasons: z.array(z.string().min(1).max(500)).max(12),
  confidence: z.number().min(0).max(1),
  requiresApproval: z.boolean(),
  requiresExplicitIntent: z.boolean(),
});

export type PolicyDecision = z.infer<typeof policyDecisionSchema>;

export const policyContextSchema = z.object({
  toolName: z.string().min(1).max(160),
  operation: z.string().min(1).max(160).optional(),
  target: z.string().max(1024).optional(),
  workspace: z.string().max(1024).nullable().optional(),
  sourceTrust: z.enum(['trusted-system', 'trusted-user', 'trusted-runtime', 'untrusted-content', 'unknown']).optional(),
  userText: z.string().max(8000).optional(),
  argKeys: z.array(z.string().max(160)).max(40).optional(),
  capabilities: z.array(z.string().max(80)).max(40).optional(),
  sessionId: z.string().max(160).optional(),
});

export type PolicyContext = z.infer<typeof policyContextSchema>;

export const explicitIntentSchema = z.object({
  allowsDestructive: z.boolean(),
  allowsNetworkEgress: z.boolean(),
  allowsExternalSend: z.boolean(),
  allowsShell: z.boolean(),
  allowsHostScope: z.boolean(),
  allowsCIPipeline: z.boolean(),
  targets: z.array(z.string().max(512)).max(10),
  verbs: z.array(z.string().max(40)).max(10),
  confidence: z.number().min(0).max(1),
});

export type ExplicitIntent = z.infer<typeof explicitIntentSchema>;

export type PolicySignal = {
  detectorId: string;
  weight: number;
  matched: boolean;
  rule: string;
  reasons: string[];
};

export type PolicyReceipt = {
  receiptId: string;
  generatedAt: string;
  toolName: string;
  decision: PolicyDecision['decision'];
  rule: string;
  reasons: string[];
  confidence: number;
  detectors: PolicySignal[];
};

/**
 * Pluggable policy detector. Implementations must stay pure and side-effect free.
 */
export interface IPolicyDetector {
  readonly id: string;
  score(context: PolicyContext, intent: ExplicitIntent): PolicySignal;
}

/**
 * Pluggable classifier model. The default heuristic implementation runs locally;
 * an LLM-backed implementation can be injected without changing call sites.
 */
export interface IClassifierModel {
  readonly id: string;
  judge(context: PolicyContext, intent: ExplicitIntent, signals: PolicySignal[]): Pick<PolicyDecision, 'decision' | 'confidence' | 'rule' | 'reasons'> | null;
}

export function parsePolicyContext(input: unknown): PolicyContext {
  return policyContextSchema.parse(input);
}
