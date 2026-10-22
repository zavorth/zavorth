import type {
  ToolApprovalDecision,
  ToolApprovalRequest,
  ToolExecutionGate
} from '@/domain/session'

export interface ResolveApprovalCommand {
  readonly request: ToolApprovalRequest
  readonly decision: ToolApprovalDecision
}

export class ResolveToolApprovalUseCase {
  constructor(private readonly executionGate: ToolExecutionGate) {}

  execute(command: ResolveApprovalCommand): { approved: boolean; toolName: string } {
    const { request, decision } = command

    this.executionGate.grant(request.sessionId, request.toolName, decision)

    return {
      approved: decision !== 'deny',
      toolName: request.toolName
    }
  }
}
