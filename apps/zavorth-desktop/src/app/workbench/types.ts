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
}

export type WorkbenchLayoutMode = 'standard' | 'editor-only' | 'split-vertical'
