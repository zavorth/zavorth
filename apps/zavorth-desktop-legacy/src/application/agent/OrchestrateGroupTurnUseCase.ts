import type {
  GroupChatAggregate,
  GroupTurnMessage,
  TurnOrchestrationDecision
} from '@/domain/agent/models'
import { TurnOrchestrator } from '@/domain/agent/TurnOrchestrator'

export interface OrchestrateTurnInput {
  group: GroupChatAggregate
  authorId: string
  authorName: string
  authorRole: 'member' | 'user' | 'system'
  content: string
  tokenCount?: number
}

export interface OrchestrateTurnResult {
  updatedGroup: GroupChatAggregate
  decision: TurnOrchestrationDecision
  message: GroupTurnMessage
}

export class OrchestrateGroupTurnUseCase {
  public execute(input: OrchestrateTurnInput): OrchestrateTurnResult {
    const trimmed = input.content.trim()
    const isPass = trimmed === '(pass)' || trimmed.toLowerCase() === 'pass'

    const message: GroupTurnMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      authorId: input.authorId,
      authorName: input.authorName,
      authorRole: input.authorRole,
      content: input.content,
      timestampMs: Date.now(),
      isPass,
      tokenCount: input.tokenCount ?? Math.max(1, Math.ceil(input.content.length / 4))
    }

    const decision = TurnOrchestrator.decideNextTurn(input.group, message)
    const updatedGroup = TurnOrchestrator.applyTurnMessage(input.group, message)

    return {
      updatedGroup,
      decision,
      message
    }
  }
}
