/**
 * Temporary forwarder barrel. The implementation moved to
 * src/shared/runtime/operator/index.ts (M9 runtime split); this path keeps
 * every existing importer working until M13 demolishes the forwarder. The
 * named re-exports preserve the tracked public surface of this barrel.
 */
export {
  OPERATOR_CONTINUITY_ENVELOPE_KIND,
  OPERATOR_CONTINUITY_ENVELOPE_VERSION,
  OperatorContinuityKernel,
  createOperatorContinuityIds,
  decisionFromActionResult,
  decisionFromBroker,
  decisionFromEffectBoundary,
  digestOperatorPayload,
  extractOperatorContinuityPublicView,
  isOperatorContinuityEnvelope,
  mergeCorrelation,
  requestFromActionGatewayInput,
  resultFromActionResult,
  resultFromToolOutcome,
  type OperatorContinuityDecision,
  type OperatorContinuityDecisionSource,
  type OperatorContinuityEnvelope,
  type OperatorContinuityExecutionMode,
  type OperatorContinuityIds,
  type OperatorContinuityKernelRuntime,
  type OperatorContinuityReceipt,
  type OperatorContinuityRequest,
  type OperatorContinuityResult,
  type OperatorContinuitySurface,
} from '../../shared/runtime/operator/index.js';
