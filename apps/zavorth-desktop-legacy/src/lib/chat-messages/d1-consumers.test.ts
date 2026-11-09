import { fromThreadMessageLike, getAutoStatus } from '@assistant-ui/core/internal'
import { describe, expect, it } from 'vitest'

import { deriveChangedFiles } from '@/components/assistant-ui/thread/changed-files'
import { buildToolView } from '@/components/assistant-ui/tool/fallback-model'
import { sealOpenToolParts, upsertToolPart } from '@/lib/chat-messages'
import { toRuntimeMessage } from '@/lib/chat-runtime'
import { todosFromMessageContent } from '@/lib/todos'

const normalizeParts = (parts: ReturnType<typeof upsertToolPart>) =>
  fromThreadMessageLike(
    toRuntimeMessage({ id: 'd1', parts, role: 'assistant' }),
    'd1',
    getAutoStatus(false, false, false, false, undefined)
  ).content

describe('D1 Settlement and Presentation Consumers', () => {
  it('seals unresolved tool calls without fabricating false success', () => {
    const rawMessages = [
      {
        id: 'd1',
        parts: upsertToolPart([], { name: 'terminal', tool_id: 'missing' }, 'running', 1),
        role: 'assistant' as const
      }
    ]

    const sealedMessages = sealOpenToolParts(rawMessages)
    const targetPart = sealedMessages[0].parts[0]

    expect('result' in targetPart ? targetPart.result : undefined).toBeUndefined()
    expect(targetPart.completedAt).toBeDefined()
    expect(buildToolView(targetPart as never, '').status).toBe('warning')
    expect(sealOpenToolParts(sealedMessages)).toBe(sealedMessages)
  })

  it('preserves patch diff payloads inside changed-files consumer', () => {
    const parts = upsertToolPart(
      [],
      {
        args: { path: '/tmp/a.ts' },
        inline_diff: '--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new',
        name: 'patch',
        result: 'ok',
        tool_id: 'patch'
      },
      'complete',
      2
    )

    expect(deriveChangedFiles(normalizeParts(parts))).toEqual([
      { added: 1, name: 'a.ts', path: '/tmp/a.ts', removed: 1 }
    ])
  })

  it('preserves envelope todo items and explicit clear commands after normalization', () => {
    const todoList = [{ content: 'Complete task', id: 'a', status: 'completed' as const }]
    const partsWithTodos = upsertToolPart(
      [],
      { name: 'todo_list', result: 'ok', todos: todoList, tool_id: 'todos' },
      'complete',
      2
    )
    expect(todosFromMessageContent(normalizeParts(partsWithTodos))).toEqual(todoList)

    const clearedParts = upsertToolPart(
      partsWithTodos,
      { name: 'todo_list', todos: [], tool_id: 'todos' },
      'complete',
      3
    )
    expect(todosFromMessageContent(normalizeParts(clearedParts))).toEqual([])
  })
})
