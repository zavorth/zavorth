import type { ChatMessage } from '@/lib/chat-messages'
import { messageStoreWeight } from '@/lib/render-weight'

export const TRANSCRIPT_WINDOW_BUDGET = 1200
export const TRANSCRIPT_WINDOW_MIN_MESSAGES = 30
export const TRANSCRIPT_WINDOW_SLACK = TRANSCRIPT_WINDOW_BUDGET / 2
export const MAX_SESSION_WINDOWS = 12

export interface TranscriptWindow {
  messages: ChatMessage[]
  windowed: boolean
}

export interface TranscriptWindowState {
  anchorId: string | null
  pages: number
  window: TranscriptWindow
}

export interface SessionWindowMemo {
  messages: readonly ChatMessage[]
  state: TranscriptWindowState
}

export class TranscriptWindowSegmentationEngine {
  public static snapIndexToBranchGroupBoundary(
    messageList: readonly ChatMessage[],
    initialStartIndex: number
  ): number {
    if (initialStartIndex <= 0 || initialStartIndex >= messageList.length) {
      return Math.max(0, Math.min(initialStartIndex, messageList.length))
    }

    const currentBranchGroup = messageList[initialStartIndex]?.branchGroupId
    if (!currentBranchGroup) {
      return initialStartIndex
    }

    let alignedCursor = initialStartIndex
    while (alignedCursor > 0 && messageList[alignedCursor - 1]?.branchGroupId === currentBranchGroup) {
      alignedCursor -= 1
    }

    return alignedCursor
  }

  public static computeWindow(
    messages: readonly ChatMessage[],
    allocatedPages = 1
  ): TranscriptWindow {
    const effectiveBudget = TRANSCRIPT_WINDOW_BUDGET * Math.max(1, Math.floor(allocatedPages))

    if (messages.length === 0) {
      return { messages: messages as ChatMessage[], windowed: false }
    }

    let calculatedStartIndex = messages.length
    let accumulatedWeight = 0

    for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
      const currentMessage = messages[idx]
      if (currentMessage) {
        accumulatedWeight += messageStoreWeight(currentMessage.parts)
      }
      calculatedStartIndex = idx

      const hasReachedWeightThreshold = accumulatedWeight >= effectiveBudget
      const hasSatisfiedMinimumMessageFloor = messages.length - idx >= TRANSCRIPT_WINDOW_MIN_MESSAGES

      if (hasReachedWeightThreshold && hasSatisfiedMinimumMessageFloor) {
        break
      }
    }

    calculatedStartIndex = this.snapIndexToBranchGroupBoundary(messages, calculatedStartIndex)

    if (calculatedStartIndex <= 0) {
      return { messages: messages as ChatMessage[], windowed: false }
    }

    return {
      messages: messages.slice(calculatedStartIndex),
      windowed: true
    }
  }

  public static advanceStickyWindow(
    previousState: TranscriptWindowState | null,
    messages: readonly ChatMessage[],
    requestedPages = 1
  ): TranscriptWindowState {
    const effectiveBudget = TRANSCRIPT_WINDOW_BUDGET * Math.max(1, Math.floor(requestedPages))

    if (previousState && previousState.pages === requestedPages && messages.length > 0) {
      const anchorPosition =
        previousState.anchorId === null
          ? 0
          : messages.findIndex(msg => msg.id === previousState.anchorId)

      if (anchorPosition !== -1) {
        let accumulatedWeight = 0
        for (let idx = messages.length - 1; idx >= anchorPosition; idx -= 1) {
          const item = messages[idx]
          if (item) {
            accumulatedWeight += messageStoreWeight(item.parts)
          }
        }

        if (accumulatedWeight <= effectiveBudget + TRANSCRIPT_WINDOW_SLACK) {
          const preservedWindow: TranscriptWindow =
            anchorPosition === 0
              ? { messages: messages as ChatMessage[], windowed: previousState.anchorId !== null }
              : { messages: messages.slice(anchorPosition), windowed: true }

          return {
            anchorId: previousState.anchorId,
            pages: requestedPages,
            window: preservedWindow
          }
        }
      }
    }

    const freshlyComputedWindow = this.computeWindow(messages, requestedPages)
    const activeFirstMessage = freshlyComputedWindow.messages[0]

    return {
      anchorId: freshlyComputedWindow.windowed && activeFirstMessage ? activeFirstMessage.id : null,
      pages: requestedPages,
      window: freshlyComputedWindow
    }
  }

  public static advanceSessionWindowWithCache(
    sessionMemoCache: Map<string, SessionWindowMemo>,
    sessionKey: string,
    messages: readonly ChatMessage[],
    pages = 1
  ): TranscriptWindowState {
    const cachedMemo = sessionMemoCache.get(sessionKey)

    if (cachedMemo && cachedMemo.messages === messages && cachedMemo.state.pages === pages) {
      return cachedMemo.state
    }

    const nextState = this.advanceStickyWindow(cachedMemo?.state ?? null, messages, pages)

    if (nextState.window.windowed) {
      sessionMemoCache.set(sessionKey, { messages, state: nextState })

      if (sessionMemoCache.size > MAX_SESSION_WINDOWS) {
        const oldestSessionKey = sessionMemoCache.keys().next().value
        if (oldestSessionKey) {
          sessionMemoCache.delete(oldestSessionKey)
        }
      }
    } else {
      sessionMemoCache.delete(sessionKey)
    }

    return nextState
  }
}

export const alignToBranchGroup = (messages: readonly ChatMessage[], start: number): number =>
  TranscriptWindowSegmentationEngine.snapIndexToBranchGroupBoundary(messages, start)

export const selectTranscriptWindow = (messages: readonly ChatMessage[], pages = 1): TranscriptWindow =>
  TranscriptWindowSegmentationEngine.computeWindow(messages, pages)

export const advanceTranscriptWindow = (
  prev: TranscriptWindowState | null,
  messages: readonly ChatMessage[],
  pages = 1
): TranscriptWindowState =>
  TranscriptWindowSegmentationEngine.advanceStickyWindow(prev, messages, pages)

export const advanceSessionTranscriptWindow = (
  memos: Map<string, SessionWindowMemo>,
  sessionKey: string,
  messages: readonly ChatMessage[],
  pages = 1
): TranscriptWindowState =>
  TranscriptWindowSegmentationEngine.advanceSessionWindowWithCache(memos, sessionKey, messages, pages)
