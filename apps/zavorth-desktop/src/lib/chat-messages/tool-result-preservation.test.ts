import { fromThreadMessageLike, getAutoStatus } from '@assistant-ui/core/internal'
import { describe, expect, it } from 'vitest'

import { buildToolView } from '@/components/assistant-ui/tool/fallback-model'
import { toRuntimeMessage } from '@/lib/chat-runtime'

import { upsertToolPart } from './tool-parts'
import type { ChatMessagePart } from './types'

describe('Tool Result Evidence Preservation', () => {
  it('preserves all JSON primitives, objects and arrays across runtime message adapters', () => {
    const testValues = [
      'plain text\n',
      '',
      '{"answer":1}',
      '[1,false]',
      0,
      false,
      null,
      [],
      [1, false],
      { output: 'ok', summary: 'original' }
    ]

    for (const [index, testResult] of testValues.entries()) {
      const toolCallId = `call-${index}`

      const parts = upsertToolPart(
        [],
        { duration_s: 0, name: 'terminal', result: testResult, summary: 'abbreviated', tool_id: toolCallId },
        'complete',
        2
      )

      const [part] = parts
      expect(part.type).toBe('tool-call')

      if (part.type !== 'tool-call') {
        throw new Error('Tool call part expected')
      }

      expect(part.result).toBe(testResult)
      expect(part.toolResultMetadata).toMatchObject({ duration_s: 0, summary: 'abbreviated' })

      const replayedParts = upsertToolPart(
        parts,
        { message: 'completed', name: 'terminal', tool_id: toolCallId },
        'complete',
        3
      )
      expect((replayedParts[0] as typeof part).result).toBe(testResult)

      const runtimeMessage = fromThreadMessageLike(
        toRuntimeMessage({ id: toolCallId, parts: replayedParts, role: 'assistant' }),
        toolCallId,
        getAutoStatus(false, false, false, false, undefined)
      )

      const decodedPart = runtimeMessage.content[0] as typeof part
      expect(decodedPart.result).toEqual(testResult)
      expect(decodedPart.toolResultMetadata).toMatchObject({ message: 'completed', summary: 'abbreviated' })

      if (typeof testResult === 'object' && testResult && 'summary' in testResult) {
        expect((decodedPart.result as typeof testResult).summary).toBe(testResult.summary)
      }
    }
  })

  it('differentiates omitted results from empty string results across parallel invocations', () => {
    let accumulatedParts: ChatMessagePart[] = []

    for (const [toolCallId, shellCommand] of [
      ['call-a', 'echo alpha'],
      ['call-b', 'echo beta']
    ]) {
      accumulatedParts = upsertToolPart(
        accumulatedParts,
        { args: { command: shellCommand }, name: 'terminal', tool_id: toolCallId },
        'running',
        1
      )
    }

    accumulatedParts = upsertToolPart(accumulatedParts, { name: 'terminal', result: '', tool_id: 'call-b' }, 'complete', 2)
    accumulatedParts = upsertToolPart(accumulatedParts, { name: 'terminal', summary: 'done', tool_id: 'call-a' }, 'complete', 3)

    expect(accumulatedParts).toHaveLength(2)
    const [missingPart, emptyResultPart] = accumulatedParts

    if (missingPart.type !== 'tool-call' || emptyResultPart.type !== 'tool-call') {
      throw new Error('Tool call parts expected')
    }

    expect(missingPart.result).toBeUndefined()
    expect(missingPart.completedAt).toBe(3)
    expect(buildToolView(missingPart, '').status).toBe('warning')

    expect(emptyResultPart.result).toBe('')
    expect(buildToolView(emptyResultPart, '').status).toBe('success')
  })
})
