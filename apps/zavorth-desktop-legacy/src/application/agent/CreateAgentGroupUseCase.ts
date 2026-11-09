import {
  DEFAULT_TOKEN_BUDGET,
  type AgentMemberEntity,
  type GroupChatAggregate,
  type TokenBudgetConfig
} from '@/domain/agent/models'

export interface CreateAgentGroupInput {
  title: string
  objective?: string
  members: AgentMemberEntity[]
  budgetConfig?: Partial<TokenBudgetConfig>
}

export class CreateAgentGroupUseCase {
  public execute(input: CreateAgentGroupInput): GroupChatAggregate {
    if (!input.title.trim()) {
      throw new Error('Group title cannot be empty')
    }

    if (!input.members || input.members.length === 0) {
      throw new Error('Group must have at least one agent member')
    }

    // Ensure at least one member is designated as leader
    const hasLeader = input.members.some(m => m.isLeader)
    const membersWithLeader: AgentMemberEntity[] = input.members.map((m, idx) => ({
      ...m,
      isLeader: hasLeader ? Boolean(m.isLeader) : idx === 0
    }))

    const id = `group_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`

    return {
      id,
      title: input.title.trim(),
      objective: input.objective?.trim(),
      members: membersWithLeader,
      messages: [],
      currentRound: 1,
      status: 'idle',
      budgetConfig: {
        ...DEFAULT_TOKEN_BUDGET,
        ...(input.budgetConfig ?? {})
      },
      totalTokensUsed: 0
    }
  }
}
