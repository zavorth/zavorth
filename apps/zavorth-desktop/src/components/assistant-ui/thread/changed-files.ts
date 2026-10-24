import {
  countDiffLineStats,
  fileEditBasename,
  fileEditPath,
  inlineDiffFromResult,
  isFileEditTool,
  parseMaybeObject
} from '@/components/assistant-ui/tool/fallback-model'
import { type ToolResultMetadata, toolResultRecord } from '@/lib/tool-result-metadata'

export interface ChangedFile {
  added: number
  name: string
  path: string
  removed: number
}

interface ChangedFilePart {
  toolResultMetadata?: ToolResultMetadata
  args?: unknown
  result?: unknown
  toolName?: unknown
  type?: unknown
}

export function deriveChangedFiles(parts: readonly unknown[]): ChangedFile[] {
  const fileMap = new Map<string, ChangedFile>()

  for (const raw of parts) {
    const part = (raw ?? {}) as ChangedFilePart

    if (part.type !== 'tool-call' || typeof part.toolName !== 'string' || !isFileEditTool(part.toolName)) {
      continue
    }

    const result = toolResultRecord(part)
    const diff = inlineDiffFromResult(result)

    if (!diff) {
      continue
    }

    const resolvedPath = fileEditPath(parseMaybeObject(part.args), result)
    if (!resolvedPath) {
      continue
    }

    const stats = countDiffLineStats(diff)
    const existing = fileMap.get(resolvedPath)

    if (existing) {
      existing.added += stats.added
      existing.removed += stats.removed
    } else {
      fileMap.set(resolvedPath, {
        added: stats.added,
        name: fileEditBasename(resolvedPath),
        path: resolvedPath,
        removed: stats.removed
      })
    }
  }

  return [...fileMap.values()]
}
