import type {
  GateEvaluationResult,
  ToolApprovalMode,
  ToolApprovalRequest,
  ToolExecutionGate
} from '@/domain/session'

export class EvaluateToolPermissionUseCase {
  constructor(private readonly executionGate: ToolExecutionGate) {}

  execute(request: ToolApprovalRequest, mode: ToolApprovalMode): GateEvaluationResult {
    return this.executionGate.evaluate(request, mode)
  }
}
