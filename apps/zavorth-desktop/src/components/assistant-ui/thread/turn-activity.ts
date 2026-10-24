import { isSilentTool } from '@/lib/tool-render-class'

export const TURN_QUIET_S = 2

export interface ActivityPart {
  completedAt?: number
  result?: unknown
  text?: unknown
  toolName?: string
  type: string
}

const isPartSettled = (part: ActivityPart): boolean => part.result !== undefined || part.completedAt !== undefined

export function activitySignature(content: readonly ActivityPart[]): string {
  let textLength = 0
  let settledTools = 0

  for (const part of content) {
    if (typeof part.text === 'string') {
      textLength += part.text.length
    }

    if (part.type === 'tool-call' && isPartSettled(part)) {
      settledTools += 1
    }
  }

  return `${content.length}:${textLength}:${settledTools}`
}

export function toolNarratesWait(content: readonly ActivityPart[]): boolean {
  return content.some(part => part.type === 'tool-call' && !isPartSettled(part) && !isSilentTool(part.toolName ?? ''))
}
