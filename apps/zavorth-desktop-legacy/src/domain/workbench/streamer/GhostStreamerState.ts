import type { GhostStreamerSnapshot, GhostStreamerStatus, LineRange } from './GhostStreamerTypes'

const DEFAULT_AGENT_LABEL = 'Zavorth Pair-Pilot'

export class GhostStreamerState {
  public readonly status: GhostStreamerStatus
  public readonly agentLabel: string
  public readonly targetFilePath: string | null
  public readonly range: LineRange | null
  public readonly actionText: string
  public readonly streamedContent: string
  public readonly progress: number

  constructor(snapshot?: Partial<GhostStreamerSnapshot>) {
    this.status = snapshot?.status ?? 'idle'
    this.agentLabel = snapshot?.agentLabel ?? DEFAULT_AGENT_LABEL
    this.targetFilePath = snapshot?.targetFilePath ?? null
    this.range = snapshot?.range ? this.normalizeRange(snapshot.range) : null
    this.actionText = snapshot?.actionText ?? ''
    this.streamedContent = snapshot?.streamedContent ?? ''
    this.progress = Math.max(0, Math.min(100, snapshot?.progress ?? 0))
  }

  public get isActive(): boolean {
    return this.status === 'inspecting' || this.status === 'streaming' || this.status === 'applying'
  }

  public get isStreaming(): boolean {
    return this.status === 'streaming'
  }

  public startInspection(filePath: string, range: LineRange, customActionText?: string): GhostStreamerState {
    const norm = this.normalizeRange(range)
    const label = customActionText || `Reading L${norm.startLine}-L${norm.endLine}`

    return new GhostStreamerState({
      status: 'inspecting',
      agentLabel: this.agentLabel,
      targetFilePath: filePath,
      range: norm,
      actionText: label,
      streamedContent: '',
      progress: 0
    })
  }

  public startStreaming(filePath: string, range: LineRange, initialContent = ''): GhostStreamerState {
    const norm = this.normalizeRange(range)
    const label = `Writing L${norm.startLine}-L${norm.endLine}...`

    return new GhostStreamerState({
      status: 'streaming',
      agentLabel: this.agentLabel,
      targetFilePath: filePath,
      range: norm,
      actionText: label,
      streamedContent: initialContent,
      progress: 0
    })
  }

  public appendTokens(tokens: string, updatedRange?: LineRange, progress = 0): GhostStreamerState {
    if (this.status !== 'streaming' && this.status !== 'applying') {
      return this
    }

    const nextContent = this.streamedContent + tokens
    const currentRange = updatedRange ? this.normalizeRange(updatedRange) : this.range
    const label = currentRange
      ? `Streaming L${currentRange.startLine}-L${currentRange.endLine}...`
      : 'Streaming edits...'

    return new GhostStreamerState({
      status: 'streaming',
      agentLabel: this.agentLabel,
      targetFilePath: this.targetFilePath,
      range: currentRange,
      actionText: label,
      streamedContent: nextContent,
      progress: Math.max(this.progress, Math.min(100, progress))
    })
  }

  public finishStreaming(): GhostStreamerState {
    return new GhostStreamerState({
      status: 'completed',
      agentLabel: this.agentLabel,
      targetFilePath: this.targetFilePath,
      range: this.range,
      actionText: 'Edits ready for review',
      streamedContent: this.streamedContent,
      progress: 100
    })
  }

  public pause(): GhostStreamerState {
    if (!this.isActive) return this
    return new GhostStreamerState({
      ...this.toSnapshot(),
      status: 'paused',
      actionText: 'Paused'
    })
  }

  public resume(): GhostStreamerState {
    if (this.status !== 'paused') return this
    return new GhostStreamerState({
      ...this.toSnapshot(),
      status: 'streaming',
      actionText: this.range ? `Streaming L${this.range.startLine}-L${this.range.endLine}...` : 'Streaming...'
    })
  }

  public reset(): GhostStreamerState {
    return new GhostStreamerState()
  }

  public toSnapshot(): GhostStreamerSnapshot {
    return {
      status: this.status,
      agentLabel: this.agentLabel,
      targetFilePath: this.targetFilePath,
      range: this.range,
      actionText: this.actionText,
      streamedContent: this.streamedContent,
      progress: this.progress
    }
  }

  private normalizeRange(range: LineRange): LineRange {
    const start = Math.max(1, Math.min(range.startLine, range.endLine))
    const end = Math.max(1, Math.max(range.startLine, range.endLine))
    return { startLine: start, endLine: end }
  }
}
