/**
 * Structural port for the mid-run safety and governance judgments the agent
 * flow machinery needs. The flow files consumed the security and governance
 * context modules directly at the legacy runtime root; this port keeps the
 * execution context free of cross-domain edges while preserving the exact
 * judgment vocabulary (type fidelity via typeof-import queries).
 */
export type AgentHallucinationFacts = Parameters<
  typeof import('../../../../domain/security/HallucinationTurnClassifier.js')['classifyHallucinationTurn']
>[0];
export type AgentHallucinationResult = ReturnType<
  typeof import('../../../../domain/security/HallucinationTurnClassifier.js')['classifyHallucinationTurn']
>;
export type AgentApprovalPostureInput = Parameters<
  typeof import('../../../../domain/governance/posture/ApprovalPostureResolver.js')['ApprovalPostureResolver']['resolve']
>[0];
export type AgentApprovalPostureResult = ReturnType<
  typeof import('../../../../domain/governance/posture/ApprovalPostureResolver.js')['ApprovalPostureResolver']['resolve']
>;

export interface AgentJudgmentPort {
  /** Classify a completed turn for hallucination signals (= classifyHallucinationTurn). */
  classifyHallucinationTurn(facts: AgentHallucinationFacts): AgentHallucinationResult;
  /** Resolve the approval posture for a governed tool execution (= ApprovalPostureResolver.resolve). */
  resolveApprovalPosture(input: AgentApprovalPostureInput): AgentApprovalPostureResult;
}
