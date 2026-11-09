import type { GhostStreamerSnapshot } from '@/domain/workbench/streamer/GhostStreamerTypes'

export type DiffDisplayMode = 'inline' | 'split'

export interface WorkbenchTab {
  id: string
  path: string
  name: string
  content: string
  originalContent: string
  isDirty: boolean
  language: string
  byteSize?: number
  lineCount?: number
  dataUrl?: string
  isDiffActive?: boolean
  diffDisplayMode?: DiffDisplayMode
  ghostStreamer?: GhostStreamerSnapshot
}

export type WorkbenchLayoutMode = 'standard' | 'editor-only' | 'split-vertical'
