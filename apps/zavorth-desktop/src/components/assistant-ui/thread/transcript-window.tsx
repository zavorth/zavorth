import { createContext, type ReactNode, useContext, useMemo } from 'react'

import type { ChatMessage } from '@/lib/chat-messages'

export interface TranscriptWindowValue {
  olderAvailable: boolean
  revealRow?: (rowId: number, signal: AbortSignal) => Promise<string | null>
  returnToLatest?: () => void
  isHistorical?: boolean
  newerAvailable?: boolean
  currentMessages?: readonly ChatMessage[]
  expandWindow: (beforePrepend?: () => void) => void | Promise<boolean>
}

const DEFAULT_TRANSCRIPT_WINDOW: Required<TranscriptWindowValue> = {
  olderAvailable: false,
  expandWindow: () => {},
  revealRow: async () => null,
  returnToLatest: () => {},
  isHistorical: false,
  newerAvailable: false,
  currentMessages: []
}

const TranscriptWindowContext = createContext<Required<TranscriptWindowValue>>(DEFAULT_TRANSCRIPT_WINDOW)

export function TranscriptWindowProvider({
  children,
  value
}: {
  children: ReactNode
  value: Pick<TranscriptWindowValue, 'olderAvailable' | 'expandWindow'> & Partial<TranscriptWindowValue>
}) {
  const complete = useMemo(() => ({ ...DEFAULT_TRANSCRIPT_WINDOW, ...value }), [value])
  return <TranscriptWindowContext.Provider value={complete}>{children}</TranscriptWindowContext.Provider>
}

export function useTranscriptWindow(): Required<TranscriptWindowValue> {
  return useContext(TranscriptWindowContext)
}

export function resolveShowEarlierAction(hiddenCount: number, olderAvailable: boolean): 'dom' | 'window' | null {
  if (hiddenCount > 0) {
    return 'dom'
  }
  return olderAvailable ? 'window' : null
}

export const TOP_EDGE_PX = 48

export interface ShouldAutoShowEarlierInput {
  action: 'dom' | 'window' | null
  isAtBottom: boolean
  loadSettled: boolean
  restorePending: boolean
  scrollTop: number
  wheelDeltaY?: number
}

export function shouldAutoShowEarlier({
  action,
  isAtBottom,
  loadSettled,
  restorePending,
  scrollTop,
  wheelDeltaY
}: ShouldAutoShowEarlierInput): boolean {
  if (action == null || !loadSettled || restorePending || isAtBottom || scrollTop > TOP_EDGE_PX) {
    return false
  }
  return wheelDeltaY === undefined || wheelDeltaY < 0
}
