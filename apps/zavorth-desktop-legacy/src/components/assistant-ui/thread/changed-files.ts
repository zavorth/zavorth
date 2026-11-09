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

interface ToolCallPartDescriptor {
  args?: unknown
  result?: unknown
  toolName?: unknown
  toolResultMetadata?: ToolResultMetadata
  type?: unknown
}

export class ChangedFilesAggregationService {
  public static aggregateFromToolParts(parts: readonly unknown[]): ChangedFile[] {
    const filesByPathMap = new Map<string, ChangedFile>()

    for (const rawEntry of parts) {
      const partItem = (rawEntry ?? {}) as ToolCallPartDescriptor

      const isToolInvocation =
        partItem.type === 'tool-call' &&
        typeof partItem.toolName === 'string' &&
        isFileEditTool(partItem.toolName)

      if (!isToolInvocation) {
        continue
      }

      const executionRecord = toolResultRecord(partItem)
      const diffPayload = inlineDiffFromResult(executionRecord)

      if (!diffPayload) {
        continue
      }

      const parsedArguments = parseMaybeObject(partItem.args)
      const targetFilePath = fileEditPath(parsedArguments, executionRecord)

      if (!targetFilePath) {
        continue
      }

      const lineDifferential = countDiffLineStats(diffPayload)
      const recordedFile = filesByPathMap.get(targetFilePath)

      if (recordedFile) {
        recordedFile.added += lineDifferential.added
        recordedFile.removed += lineDifferential.removed
      } else {
        filesByPathMap.set(targetFilePath, {
          added: lineDifferential.added,
          name: fileEditBasename(targetFilePath),
          path: targetFilePath,
          removed: lineDifferential.removed
        })
      }
    }

    return Array.from(filesByPathMap.values())
  }
}

export const deriveChangedFiles = (parts: readonly unknown[]): ChangedFile[] =>
  ChangedFilesAggregationService.aggregateFromToolParts(parts)
