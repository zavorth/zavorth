import type { ToolResultMetadata } from '@/lib/tool-result-metadata'

export type ToolTone = 'agent' | 'browser' | 'default' | 'file' | 'image' | 'terminal' | 'web'
export type ToolStatus = 'error' | 'notice' | 'running' | 'success' | 'warning'

export interface ToolPart {
  toolResultMetadata?: ToolResultMetadata
  args?: unknown
  completedAt?: number
  isError?: boolean
  result?: unknown
  timestamp?: number
  toolCallId?: string
  toolName: string
  type: 'tool-call'
}

export interface SearchResultRow {
  snippet: string
  title: string
  url: string
}

export interface ToolTitleAction {
  prefix: string
  suffix: string
  text: string
}

export interface CountMetric {
  count: number
  noun: string
}

export interface ToolView {
  countLabel?: string
  detail: string
  detailLabel: string
  durationLabel?: string
  icon?: string
  imageUrl?: string
  inlineDiff: string
  previewTarget?: string
  rendersAnsi?: boolean
  searchQuery?: string
  searchHits?: SearchResultRow[]
  stderr?: string
  terminalCommand?: string
  terminalExitCode?: number
  stdout?: string
  status: ToolStatus
  subtitle: string
  title: string
  titleAction?: ToolTitleAction
  tone: ToolTone
}

export interface ToolMeta {
  done: string
  icon?: string
  pending: string
  pendingAction: string
  tone: ToolTone
}

export interface ToolMetaSpec {
  icon?: string
  tone: ToolTone
}

export interface MessageRunningStateSlice {
  message: {
    status?: {
      type?: string
    }
  }
  thread: {
    isRunning: boolean
  }
}
