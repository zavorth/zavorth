import { describe, expect, it } from 'vitest'

import {
  DEFAULT_TOKEN_BUDGET,
  type AgentMemberEntity,
  type GroupChatAggregate,
  type GroupTurnMessage
} from './models'
import { TurnOrchestrator } from './TurnOrchestrator'

describe('TurnOrchestrator Domain Service', () => {
  const members: AgentMemberEntity[] = [
    { id: 'agent-1', name: 'Architect', handle: 'architect', status: 'idle', isLeader: true },
    { id: 'agent-2', name: 'Engineer', handle: 'engineer', status: 'idle' },
    { id: 'agent-3', name: 'Tester', handle: 'tester', status: 'idle' }
  ]

  const createInitialGroup = (): GroupChatAggregate => ({
    id: 'grp-test-1',
    title: 'Core Dev Team',
    members,
    messages: [],
    currentRound: 1,
    status: 'idle',
    budgetConfig: DEFAULT_TOKEN_BUDGET,
    totalTokensUsed: 0
  })

  it('parses @mentions with exact handle and case-insensitive matching', () => {
    const text = 'Hey @architect, please review what @Engineer did'
    const matched = TurnOrchestrator.parseMentions(text, members)
    expect(matched.map(m => m.id)).toEqual(['agent-1', 'agent-2'])
  })

  it('parses @everyone and @all to target all members', () => {
    const text = 'Standup time @everyone, status reports please'
    const matched = TurnOrchestrator.parseMentions(text, members)
    expect(matched).toHaveLength(3)
  })

  it('selects leader for initial message from user without explicit mentions', () => {
    const group = createInitialGroup()
    const userMsg: GroupTurnMessage = {
      id: 'msg-1',
      authorId: 'user-0',
      authorName: 'Ermys',
      authorRole: 'user',
      content: 'Let us build Phase 3',
      timestampMs: Date.now(),
      isPass: false
    }

    const decision = TurnOrchestrator.decideNextTurn(group, userMsg)
    expect(decision.nextMember?.id).toBe('agent-1')
    expect(decision.isSettled).toBe(false)
    expect(decision.loopDetected).toBe(false)
  })

  it('advances sequentially in round-robin order through agents', () => {
    const group = createInitialGroup()
    const msg1: GroupTurnMessage = {
      id: 'msg-1',
      authorId: 'agent-1',
      authorName: 'Architect',
      authorRole: 'member',
      content: 'I have designed the domain models.',
      timestampMs: Date.now(),
      isPass: false
    }

    const decision = TurnOrchestrator.decideNextTurn({ ...group, messages: [msg1] }, msg1)
    expect(decision.nextMember?.id).toBe('agent-2')
  })

  it('triggers anti-loop barrier when an agent repeats identical responses', () => {
    const group = createInitialGroup()
    const history: GroupTurnMessage[] = [
      {
        id: 'msg-1',
        authorId: 'agent-2',
        authorName: 'Engineer',
        authorRole: 'member',
        content: 'I am compiling the code right now.',
        timestampMs: 1000,
        isPass: false
      },
      {
        id: 'msg-2',
        authorId: 'agent-3',
        authorName: 'Tester',
        authorRole: 'member',
        content: 'Running tests.',
        timestampMs: 2000,
        isPass: false
      }
    ]

    const repeatingMsg: GroupTurnMessage = {
      id: 'msg-3',
      authorId: 'agent-2',
      authorName: 'Engineer',
      authorRole: 'member',
      content: 'I am compiling the code right now.',
      timestampMs: 3000,
      isPass: false
    }

    const decision = TurnOrchestrator.decideNextTurn(
      { ...group, messages: history, budgetConfig: { ...DEFAULT_TOKEN_BUDGET, repetitionThreshold: 2 } },
      repeatingMsg
    )

    expect(decision.loopDetected).toBe(true)
    expect(decision.nextMember).toBe(null)
  })

  it('settles conversation when all members pass in the round', () => {
    const group = createInitialGroup()
    const passMessages: GroupTurnMessage[] = [
      { id: 'p1', authorId: 'agent-1', authorName: 'Architect', authorRole: 'member', content: '(pass)', timestampMs: 1000, isPass: true },
      { id: 'p2', authorId: 'agent-2', authorName: 'Engineer', authorRole: 'member', content: 'pass', timestampMs: 2000, isPass: true },
      { id: 'p3', authorId: 'agent-3', authorName: 'Tester', authorRole: 'member', content: '(pass)', timestampMs: 3000, isPass: true }
    ]

    const decision = TurnOrchestrator.decideNextTurn(
      { ...group, messages: passMessages },
      passMessages[2]
    )

    expect(decision.isSettled).toBe(true)
    expect(decision.nextMember).toBe(null)
  })

  it('halts when token ceiling is exceeded', () => {
    const group = {
      ...createInitialGroup(),
      totalTokensUsed: 70000,
      budgetConfig: { ...DEFAULT_TOKEN_BUDGET, maxTotalTokens: 65536 }
    }

    const decision = TurnOrchestrator.decideNextTurn(group)
    expect(decision.isSettled).toBe(true)
    expect(decision.reason).toContain('Token budget ceiling')
  })
})
