import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/chat-messages'
import { RENDER_WEIGHT_CHARS } from '@/lib/render-weight'

import {
  advanceSessionTranscriptWindow,
  advanceTranscriptWindow,
  alignToBranchGroup,
  MAX_SESSION_WINDOWS,
  selectTranscriptWindow,
  TRANSCRIPT_WINDOW_BUDGET,
  TRANSCRIPT_WINDOW_MIN_MESSAGES,
  TRANSCRIPT_WINDOW_SLACK,
  TranscriptWindowSegmentationEngine
} from './transcript-window'

const buildSampleChatMessage = (id: string, charCount: number, branchGroupId?: string): ChatMessage => ({
  id,
  parts: [{ text: 'x'.repeat(charCount), type: 'text' }],
  role: id.startsWith('u') ? 'user' : 'assistant',
  ...(branchGroupId ? { branchGroupId } : {})
})

const generateSyntheticTranscript = (messageCount: number, charSize: number): ChatMessage[] =>
  Array.from({ length: messageCount }, (_, idx) => buildSampleChatMessage(`m-${idx}`, charSize))

describe('TranscriptWindowSegmentationEngine: selectTranscriptWindow', () => {
  it('retains entire message history by reference when within budget allocation', () => {
    const messages = generateSyntheticTranscript(50, 100)
    const windowResult = selectTranscriptWindow(messages)

    expect(windowResult.windowed).toBe(false)
    expect(windowResult.messages).toBe(messages)
  })

  it('segments heavy transcripts even when raw turn count is small', () => {
    const messages = generateSyntheticTranscript(40, RENDER_WEIGHT_CHARS * 400)
    const windowResult = selectTranscriptWindow(messages)

    expect(windowResult.windowed).toBe(true)
    expect(windowResult.messages.length).toBeLessThan(messages.length)
    expect(windowResult.messages.at(-1)).toBe(messages.at(-1))
  })

  it('retains significantly larger quantity of lightweight messages under identical budget', () => {
    const lightweightWindow = selectTranscriptWindow(generateSyntheticTranscript(500, 20))
    const heavyweightWindow = selectTranscriptWindow(
      generateSyntheticTranscript(500, RENDER_WEIGHT_CHARS * 40)
    )

    expect(lightweightWindow.messages.length).toBeGreaterThan(heavyweightWindow.messages.length * 10)
  })

  it('keeps long conversation whole when aggregate render weight remains low', () => {
    const messages = generateSyntheticTranscript(600, 20)
    const windowResult = selectTranscriptWindow(messages)

    expect(windowResult.windowed).toBe(false)
    expect(windowResult.messages).toBe(messages)
  })

  it('enforces lower bound message count floor regardless of individual turn payload size', () => {
    const messages = generateSyntheticTranscript(80, RENDER_WEIGHT_CHARS * TRANSCRIPT_WINDOW_BUDGET)
    const windowResult = selectTranscriptWindow(messages)

    expect(windowResult.messages.length).toBeGreaterThanOrEqual(TRANSCRIPT_WINDOW_MIN_MESSAGES)
  })

  it('monotonically expands window bounds with additional budget pages until full retention', () => {
    const messages = generateSyntheticTranscript(400, RENDER_WEIGHT_CHARS * 40)

    const initialWindow = selectTranscriptWindow(messages, 1)
    const expandedWindow = selectTranscriptWindow(messages, 2)

    expect(initialWindow.windowed).toBe(true)
    expect(expandedWindow.messages.length).toBeGreaterThan(initialWindow.messages.length)

    let pageAllocation = 1
    let activeWindow = selectTranscriptWindow(messages, pageAllocation)

    while (activeWindow.windowed && pageAllocation < 100) {
      pageAllocation += 1
      activeWindow = selectTranscriptWindow(messages, pageAllocation)
    }

    expect(activeWindow.windowed).toBe(false)
    expect(activeWindow.messages).toHaveLength(messages.length)
  })

  it('aligns segmentation cuts to preserve branch group integrity', () => {
    const heavySize = RENDER_WEIGHT_CHARS * 200

    const messages: ChatMessage[] = [
      ...generateSyntheticTranscript(20, heavySize),
      buildSampleChatMessage('a-branch-1', heavySize, 'group-1'),
      buildSampleChatMessage('a-branch-2', heavySize, 'group-1'),
      buildSampleChatMessage('a-branch-3', heavySize, 'group-1'),
      ...generateSyntheticTranscript(20, heavySize).map(item => ({ ...item, id: `tail-${item.id}` }))
    ]

    for (let pageCount = 1; pageCount <= 6; pageCount += 1) {
      const activeSlice = selectTranscriptWindow(messages, pageCount).messages
      const groupElements = activeSlice.filter(msg => msg.branchGroupId === 'group-1')

      expect([0, 3]).toContain(groupElements.length)
    }
  })

  it('gracefully handles empty message collections', () => {
    const emptyCollection: ChatMessage[] = []
    expect(selectTranscriptWindow(emptyCollection)).toEqual({ messages: emptyCollection, windowed: false })
  })
})

describe('TranscriptWindowSegmentationEngine: advanceTranscriptWindow', () => {
  const sampleHeavyPayload = RENDER_WEIGHT_CHARS * 40

  it('mirrors initial computation on first invocation', () => {
    const messages = generateSyntheticTranscript(400, sampleHeavyPayload)
    const nextState = advanceTranscriptWindow(null, messages)

    expect(nextState.window).toEqual(selectTranscriptWindow(messages))
    expect(nextState.anchorId).toBe(nextState.window.messages[0]?.id)
  })

  it('preserves sticky cut anchor when streaming payload remains within slack tolerance', () => {
    const messages = generateSyntheticTranscript(400, sampleHeavyPayload)
    const currentState = advanceTranscriptWindow(null, messages)

    const extendedStreamingMessages = [
      ...messages.slice(0, -1),
      buildSampleChatMessage('m-399', sampleHeavyPayload * 2)
    ]
    const advancedState = advanceTranscriptWindow(currentState, extendedStreamingMessages)

    expect(advancedState.anchorId).toBe(currentState.anchorId)
    expect(advancedState.window.messages[0]?.id).toBe(currentState.window.messages[0]?.id)
    expect(advancedState.window.messages.length).toBe(currentState.window.messages.length)
  })

  it('triggers window re-segmentation once accumulated weight exceeds budget plus slack', () => {
    const messages = generateSyntheticTranscript(400, sampleHeavyPayload)
    let activeState = advanceTranscriptWindow(null, messages)

    const evolvingMessages = [...messages]
    let recomputationCount = 0

    for (let step = 0; step < TRANSCRIPT_WINDOW_SLACK + 1; step += 1) {
      evolvingMessages.push(buildSampleChatMessage(`new-turn-${step}`, RENDER_WEIGHT_CHARS))
      const priorState = activeState
      activeState = advanceTranscriptWindow(activeState, evolvingMessages)

      if (activeState.anchorId === priorState.anchorId) {
        expect(activeState.window.messages[0]?.id).toBe(priorState.window.messages[0]?.id)
      } else {
        recomputationCount += 1
        expect(activeState.window).toEqual(selectTranscriptWindow(evolvingMessages))
      }
    }

    expect(recomputationCount).toBeGreaterThanOrEqual(1)
    expect(recomputationCount).toBeLessThan(5)
  })

  it('re-executes fresh window calculation when initial anchor identifier is removed', () => {
    const initialMessages = generateSyntheticTranscript(400, sampleHeavyPayload)
    const initialWindowState = advanceTranscriptWindow(null, initialMessages)

    const replacedMessages = generateSyntheticTranscript(300, sampleHeavyPayload).map(item => ({
      ...item,
      id: `session-swap-${item.id}`
    }))
    const subsequentState = advanceTranscriptWindow(initialWindowState, replacedMessages)

    expect(subsequentState.window).toEqual(selectTranscriptWindow(replacedMessages))
  })

  it('triggers re-segmentation when requested page count is modified', () => {
    const messages = generateSyntheticTranscript(400, sampleHeavyPayload)
    const statePageOne = advanceTranscriptWindow(null, messages, 1)
    const statePageTwo = advanceTranscriptWindow(statePageOne, messages, 2)

    expect(statePageTwo.window.messages.length).toBeGreaterThan(statePageOne.window.messages.length)
  })

  it('preserves raw message array reference while aggregate size remains within budget', () => {
    const messages = generateSyntheticTranscript(50, 100)
    const state = advanceTranscriptWindow(null, messages)

    expect(state.anchorId).toBeNull()
    expect(state.window.messages).toBe(messages)

    const slightlyGrown = [...messages, buildSampleChatMessage('m-tail', 100)]
    const updatedState = advanceTranscriptWindow(state, slightlyGrown)

    expect(updatedState.window.messages).toBe(slightlyGrown)
    expect(updatedState.window.windowed).toBe(false)
  })
})

describe('TranscriptWindowSegmentationEngine: advanceSessionTranscriptWindow', () => {
  const heavyTurnWeight = RENDER_WEIGHT_CHARS * 40

  it('establishes correct window configuration upon initial session registration', () => {
    const cacheMap = new Map()
    const messages = generateSyntheticTranscript(400, heavyTurnWeight)

    const resultState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', messages)

    expect(resultState.window).toEqual(selectTranscriptWindow(messages))
    expect(resultState.anchorId).toBe(resultState.window.messages[0]?.id)
  })

  it('reuses identical windowed message array reference during warm session re-visitation', () => {
    const cacheMap = new Map()
    const transcriptAlpha = generateSyntheticTranscript(400, heavyTurnWeight)
    const transcriptBeta = generateSyntheticTranscript(300, heavyTurnWeight).map(item => ({
      ...item,
      id: `b-${item.id}`
    }))

    const initialBetaState = advanceSessionTranscriptWindow(cacheMap, 'session-beta', transcriptBeta)
    advanceSessionTranscriptWindow(cacheMap, 'session-alpha', transcriptAlpha)
    const reenteredBetaState = advanceSessionTranscriptWindow(cacheMap, 'session-beta', transcriptBeta)

    expect(reenteredBetaState.window.windowed).toBe(true)
    expect(reenteredBetaState.window.messages).toBe(initialBetaState.window.messages)
    expect(reenteredBetaState.anchorId).toBe(initialBetaState.anchorId)
  })

  it('preserves sticky cut anchor when re-entering a session that accumulated light turns', () => {
    const cacheMap = new Map()
    const baseMessages = generateSyntheticTranscript(400, heavyTurnWeight)
    const baselineState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', baseMessages)

    const lightlyExtendedMessages = [...baseMessages, ...generateSyntheticTranscript(10, 100)]
    const evolvedState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', lightlyExtendedMessages)

    expect(evolvedState.anchorId).toBe(baselineState.anchorId)
    expect(evolvedState.window.messages[0]?.id).toBe(baselineState.window.messages[0]?.id)
    expect(evolvedState.window.messages.length).toBe(baselineState.window.messages.length + 10)
  })

  it('recalculates bounds when prior anchor identifier is missing upon re-visitation', () => {
    const cacheMap = new Map()
    const messages = generateSyntheticTranscript(400, heavyTurnWeight)
    advanceSessionTranscriptWindow(cacheMap, 'session-alpha', messages)

    const compactedMessages = generateSyntheticTranscript(300, heavyTurnWeight).map(item => ({
      ...item,
      id: `compacted-${item.id}`
    }))
    const refreshedState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', compactedMessages)

    expect(refreshedState.window).toEqual(selectTranscriptWindow(compactedMessages))
  })

  it('expands window bounds when page requirement increases upon session re-entry', () => {
    const cacheMap = new Map()
    const messages = generateSyntheticTranscript(400, heavyTurnWeight)

    const singlePageState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', messages, 1)
    const doublePageState = advanceSessionTranscriptWindow(cacheMap, 'session-alpha', messages, 2)

    expect(doublePageState.window.messages.length).toBeGreaterThan(singlePageState.window.messages.length)
  })

  it('maintains memo cache bounds and evicts oldest entries past capacity limit', () => {
    const cacheMap = new Map()

    for (let sessionIdx = 0; sessionIdx < MAX_SESSION_WINDOWS + 5; sessionIdx += 1) {
      advanceSessionTranscriptWindow(
        cacheMap,
        `session-${sessionIdx}`,
        generateSyntheticTranscript(400, heavyTurnWeight)
      )
    }

    expect(cacheMap.size).toBeLessThanOrEqual(MAX_SESSION_WINDOWS)
    expect(cacheMap.has('session-0')).toBe(false)
    expect(cacheMap.has(`session-${MAX_SESSION_WINDOWS + 4}`)).toBe(true)
  })
})

describe('TranscriptWindowSegmentationEngine: alignToBranchGroup', () => {
  const sampleBranchChain = [
    buildSampleChatMessage('u-1', 10),
    buildSampleChatMessage('a-1', 10, 'g'),
    buildSampleChatMessage('a-2', 10, 'g'),
    buildSampleChatMessage('u-2', 10)
  ]

  it('extends mid-group cut positions backward to the initial branch node', () => {
    expect(alignToBranchGroup(sampleBranchChain, 2)).toBe(1)
  })

  it('preserves boundary index for non-branching messages', () => {
    expect(alignToBranchGroup(sampleBranchChain, 3)).toBe(3)
  })

  it('clamps out-of-range index values safely', () => {
    expect(alignToBranchGroup(sampleBranchChain, -5)).toBe(0)
    expect(alignToBranchGroup(sampleBranchChain, 99)).toBe(sampleBranchChain.length)
  })
})
