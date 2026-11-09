import type {
  AgentMemberEntity,
  GroupChatAggregate,
  GroupTurnMessage,
  TokenBudgetConfig,
  TurnOrchestrationDecision
} from './models'

export class TurnOrchestrator {
  /**
   * Deterministically parses @mentions from a text payload against registered members.
   * Understands @handle, @name (case-insensitive), and @all / @everyone.
   */
  public static parseMentions(text: string, members: readonly AgentMemberEntity[]): AgentMemberEntity[] {
    const cleanText = text.trim()
    if (!cleanText) {
      return []
    }

    if (/@(all|everyone)\b/i.test(cleanText)) {
      return [...members]
    }

    const matched: AgentMemberEntity[] = []
    const seen = new Set<string>()

    for (const member of members) {
      const escapedHandle = member.handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const escapedName = member.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

      const handleRegex = new RegExp(`@${escapedHandle}\\b`, 'i')
      const nameRegex = new RegExp(`@${escapedName}\\b`, 'i')

      if ((handleRegex.test(cleanText) || nameRegex.test(cleanText)) && !seen.has(member.id)) {
        seen.add(member.id)
        matched.push(member)
      }
    }

    return matched
  }

  /**
   * Evaluates whether a candidate turn response indicates a self-reinforcing infinite loop.
   * Triggers if the agent produces identical non-empty text to any of its last 2 turns,
   * or if two agents echo identical text sequentially.
   */
  public static detectRepetition(
    messages: readonly GroupTurnMessage[],
    authorId: string,
    candidateText: string,
    threshold: number,
    candidateId?: string
  ): boolean {
    const normalizedCandidate = candidateText.trim().toLowerCase()
    if (!normalizedCandidate || normalizedCandidate === '(pass)' || normalizedCandidate === 'pass') {
      return false
    }

    let repeatCount = 1

    // Inspect the last 6 messages
    const recent = messages.slice(-6).reverse()

    for (const msg of recent) {
      // Ignore identical message instance
      if (candidateId && msg.id === candidateId) {
        continue
      }

      const normalizedMsg = msg.content.trim().toLowerCase()

      // Sequential echo check: immediately preceding message had identical text from another author
      if (recent.length > 0 && recent[0].id !== candidateId && recent[0].content.trim().toLowerCase() === normalizedCandidate && recent[0].authorId !== authorId) {
        return true
      }

      if (normalizedMsg === normalizedCandidate) {
        repeatCount += 1
        if (repeatCount >= threshold) {
          return true
        }
      }
    }

    return false
  }

  /**
   * Pure domain decision engine evaluating the next speaker in a group room.
   */
  public static decideNextTurn(
    group: GroupChatAggregate,
    lastMessage?: GroupTurnMessage
  ): TurnOrchestrationDecision {
    const { members, messages, budgetConfig, currentRound } = group

    if (members.length === 0) {
      return {
        nextMember: null,
        roundAdvanced: false,
        isSettled: true,
        loopDetected: false,
        reason: 'No members in group chat'
      }
    }

    // 1. Budget enforcement: token ceiling and round caps
    if (group.totalTokensUsed >= budgetConfig.maxTotalTokens) {
      return {
        nextMember: null,
        roundAdvanced: false,
        isSettled: true,
        loopDetected: false,
        reason: 'Token budget ceiling reached'
      }
    }

    if (currentRound > budgetConfig.maxRoundsPerSession) {
      return {
        nextMember: null,
        roundAdvanced: false,
        isSettled: true,
        loopDetected: false,
        reason: 'Maximum session rounds exceeded'
      }
    }

    // 2. Loop detection if a message was just provided
    if (lastMessage && !lastMessage.isPass) {
      const isLooping = TurnOrchestrator.detectRepetition(
        messages,
        lastMessage.authorId,
        lastMessage.content,
        budgetConfig.repetitionThreshold,
        lastMessage.id
      )

      if (isLooping) {
        return {
          nextMember: null,
          roundAdvanced: false,
          isSettled: false,
          loopDetected: true,
          reason: 'Anti-infinite loop barrier triggered: repetition detected'
        }
      }
    }

    // 3. If there are no messages, first member or leader leads
    if (messages.length === 0) {
      const leader = members.find(m => m.isLeader) ?? members[0]
      return {
        nextMember: leader,
        roundAdvanced: false,
        isSettled: false,
        loopDetected: false,
        reason: 'Initial turn to group leader'
      }
    }

    const activeLastMessage = lastMessage ?? messages[messages.length - 1]

    // 4. If the last message was from the user:
    if (activeLastMessage.authorRole === 'user') {
      const mentioned = TurnOrchestrator.parseMentions(activeLastMessage.content, members)
      const target = mentioned.length > 0 ? mentioned[0] : (members.find(m => m.isLeader) ?? members[0])

      return {
        nextMember: target,
        roundAdvanced: false,
        isSettled: false,
        loopDetected: false,
        reason: mentioned.length > 0 ? 'Addressed explicitly via mention' : 'Addressed to team leader'
      }
    }

    // 5. If the last message was from an agent:
    const lastSpeakerIndex = members.findIndex(m => m.id === activeLastMessage.authorId)
    const nextIndex = lastSpeakerIndex >= 0 ? (lastSpeakerIndex + 1) % members.length : 0
    const roundCompleted = nextIndex === 0

    // Check if every member passed in the current round
    const recentTurns = messages.slice(-members.length)
    const allPassed =
      recentTurns.length >= members.length &&
      recentTurns.every(m => m.authorRole === 'member' && m.isPass)

    if (allPassed) {
      return {
        nextMember: null,
        roundAdvanced: false,
        isSettled: true,
        loopDetected: false,
        reason: 'All members passed: conversation settled'
      }
    }

    return {
      nextMember: members[nextIndex],
      roundAdvanced: roundCompleted,
      isSettled: false,
      loopDetected: false,
      reason: roundCompleted ? 'Advanced to next round' : 'Round-robin sequence'
    }
  }

  /**
   * Applies a turn message immutably, returning the updated GroupChatAggregate.
   */
  public static applyTurnMessage(
    group: GroupChatAggregate,
    message: GroupTurnMessage
  ): GroupChatAggregate {
    const updatedMessages = [...group.messages, message]
    const tokenIncrement = message.tokenCount ?? Math.ceil(message.content.length / 4)
    const newTotalTokens = group.totalTokensUsed + tokenIncrement

    const decision = TurnOrchestrator.decideNextTurn(
      {
        ...group,
        messages: updatedMessages,
        totalTokensUsed: newTotalTokens
      },
      message
    )

    let nextStatus = group.status
    if (decision.loopDetected) {
      nextStatus = 'loop_aborted'
    } else if (decision.isSettled) {
      nextStatus = 'settled'
    } else {
      nextStatus = 'running'
    }

    const nextRound = decision.roundAdvanced ? group.currentRound + 1 : group.currentRound

    return {
      ...group,
      messages: updatedMessages,
      currentRound: nextRound,
      status: nextStatus,
      totalTokensUsed: newTotalTokens,
      lastSpeakerId: message.authorId
    }
  }
}
