import { atom, computed } from 'nanostores'
import { ReasoningTelemetryAggregate } from '@/domain/tokenomics/ReasoningTelemetryAggregate'
import type {
  ContextWindowProjections,
  ReasoningPhase,
  ReasoningTelemetry,
  TokenUsage,
  TurnTokenomics
} from '@/domain/tokenomics/TokenomicsModel'
import { openTokenomicsPreview } from './preview'

export const $activeReasoningTelemetry = atom<ReasoningTelemetry | null>(null)
export const $isReasoningExpanded = atom<boolean>(false)
export const $sessionTokenomicsHistory = atom<TurnTokenomics[]>([])
export const $sessionCumulativeSummary = atom<{
  sessionId: string
  totalInputTokens: number
  totalOutputTokens: number
  totalCacheReadTokens: number
  totalTokens: number
  totalCostUsd: number
  totalSavedTokens: number
  turnsCount: number
} | null>(null)

let currentAggregate: ReasoningTelemetryAggregate | null = null
let elapsedTimer: ReturnType<typeof setInterval> | null = null

export const $currentContextProjections = computed(
  $activeReasoningTelemetry,
  telemetry => {
    if (!telemetry || !currentAggregate) return null
    return currentAggregate.computeProjections()
  }
)

export const $contextExhaustionRisk = computed(
  $currentContextProjections,
  projections => projections?.exhaustionRisk ?? 'low'
)

export function startReasoningTurn(turnId: string, sessionId: string, model = 'default'): void {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }

  currentAggregate = new ReasoningTelemetryAggregate(turnId, sessionId, model)
  currentAggregate.start()
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())

  elapsedTimer = setInterval(() => {
    if (currentAggregate) {
      currentAggregate.updateElapsed()
      $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
    }
  }, 200)
}

export function updateReasoningPhase(phase: ReasoningPhase): void {
  if (!currentAggregate) return
  currentAggregate.setPhase(phase)
  currentAggregate.updateElapsed()
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
}

export function updateReasoningUsage(delta: Partial<TokenUsage>): void {
  if (!currentAggregate) return
  currentAggregate.updateUsage(delta)
  currentAggregate.updateElapsed()
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
}

export function recordCompactionSavings(
  originalTokens: number,
  compactedTokens: number,
  technique: 'intra_turn' | 'output_filter' | 'context_compaction'
): void {
  if (!currentAggregate) return
  currentAggregate.recordSavings(originalTokens, compactedTokens, technique)
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
}

export function setThinkingContent(content: string): void {
  if (!currentAggregate) return
  currentAggregate.setThinkingContent(content)
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
}

export async function finishReasoningTurn(): Promise<TurnTokenomics | null> {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }

  if (!currentAggregate) return null

  currentAggregate.setPhase('idle')
  currentAggregate.updateElapsed()
  const tokenomics = currentAggregate.toTurnTokenomics()
  $activeReasoningTelemetry.set(currentAggregate.toTelemetry())

  // Append to history
  $sessionTokenomicsHistory.set([...$sessionTokenomicsHistory.get(), tokenomics])

  // Record via Electron IPC if available
  if (typeof window !== 'undefined' && window.zavorthDesktop?.tokenomics?.recordTurn) {
    await window.zavorthDesktop.tokenomics.recordTurn({ turn: tokenomics })
  }

  return tokenomics
}

export async function loadSessionSummary(sessionId: string): Promise<void> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.tokenomics?.getSessionSummary) {
    // In-memory calculation fallback
    const history = $sessionTokenomicsHistory.get().filter(t => t.sessionId === sessionId)
    let totalInputTokens = 0
    let totalOutputTokens = 0
    let totalCacheReadTokens = 0
    let totalTokens = 0
    let totalCostUsd = 0
    let totalSavedTokens = 0

    for (const turn of history) {
      totalInputTokens += turn.usage.inputTokens
      totalOutputTokens += turn.usage.outputTokens
      totalCacheReadTokens += turn.usage.cacheReadTokens
      totalTokens += turn.usage.totalTokens
      totalCostUsd += turn.costUsd
      totalSavedTokens += turn.savings.savedTokens
    }

    $sessionCumulativeSummary.set({
      sessionId,
      totalInputTokens,
      totalOutputTokens,
      totalCacheReadTokens,
      totalTokens,
      totalCostUsd: Number(totalCostUsd.toFixed(6)),
      totalSavedTokens,
      turnsCount: history.length
    })
    return
  }

  try {
    const res = await window.zavorthDesktop.tokenomics.getSessionSummary({ sessionId })
    if (res.ok && res.summary) {
      $sessionCumulativeSummary.set(res.summary)
    }
  } catch {
    // Non-fatal
  }
}

export function toggleReasoningExpanded(): void {
  $isReasoningExpanded.set(!$isReasoningExpanded.get())
}

export function openTokenomicsInspector(sessionId: string): void {
  openTokenomicsPreview(sessionId)
}

export function refreshReasoningCost(): void {
  if (currentAggregate) {
    $activeReasoningTelemetry.set(currentAggregate.toTelemetry())
  }
}
