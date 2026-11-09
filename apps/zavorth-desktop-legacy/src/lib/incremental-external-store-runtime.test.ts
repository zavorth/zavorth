import { fromThreadMessageLike, getAutoStatus, MessageRepository } from '@assistant-ui/core/internal'
import type { ExportedMessageRepository, ThreadMessage } from '@assistant-ui/react'
import { describe, expect, it, vi } from 'vitest'
import { syncRepositoryIncrementally } from './incremental-external-store-runtime'

const DEFAULT_STATUS = getAutoStatus(false, false, false, false, undefined)

function buildTestMessage(id: string, text: string): ThreadMessage {
  return fromThreadMessageLike({ role: 'assistant', content: [{ type: 'text', text }] }, id, DEFAULT_STATUS)
}

function assembleRuntimeCore(items: { message: ThreadMessage; parentId: string | null }[]) {
  const repo = new MessageRepository()

  for (const { message, parentId } of items) {
    repo.addOrUpdateMessage(parentId, message)
  }

  if (items.length > 0) {
    repo.resetHead(items.at(-1)?.message.id ?? null)
  }

  return { repository: repo } as unknown as Parameters<typeof syncRepositoryIncrementally>[0]
}

function linkSequence(messages: ThreadMessage[]) {
  return messages.map((item, idx) => ({
    message: item,
    parentId: idx === 0 ? null : messages[idx - 1].id
  }))
}

function toExportedRepository(items: { message: ThreadMessage; parentId: string | null }[]): ExportedMessageRepository {
  return {
    headId: items.at(-1)?.message.id ?? null,
    messages: items
  }
}

describe('syncRepositoryIncrementally Optimization Engine', () => {
  it('updates only the modified tail node instead of reconstructing full transcript', () => {
    const historicalMessages = Array.from({ length: 200 }, (_, i) => buildTestMessage(`m-${i}`, `content ${i}`))
    const initialChain = linkSequence(historicalMessages)
    const runtime = assembleRuntimeCore(initialChain)
    const repo = (runtime as unknown as { repository: MessageRepository }).repository

    const updateSpy = vi.spyOn(repo, 'addOrUpdateMessage')
    const resetHeadSpy = vi.spyOn(repo, 'resetHead')

    const streamedTail = buildTestMessage('m-199', 'content 199 + delta chunk')
    const updatedChain = [...initialChain.slice(0, -1), { message: streamedTail, parentId: 'm-198' }]

    const result = syncRepositoryIncrementally(runtime, toExportedRepository(updatedChain))

    expect(updateSpy).toHaveBeenCalledTimes(1)
    expect(updateSpy).toHaveBeenCalledWith('m-198', streamedTail)
    expect(resetHeadSpy).not.toHaveBeenCalled()
    expect(result).toHaveLength(200)
    expect(result.at(-1)).toBe(streamedTail)
  })

  it('performs zero repository writes when transcript state is identical', () => {
    const staticChain = linkSequence([buildTestMessage('msg-1', 'hello'), buildTestMessage('msg-2', 'world')])
    const runtime = assembleRuntimeCore(staticChain)
    const repo = (runtime as unknown as { repository: MessageRepository }).repository

    const updateSpy = vi.spyOn(repo, 'addOrUpdateMessage')
    const deleteSpy = vi.spyOn(repo, 'deleteMessage')

    syncRepositoryIncrementally(runtime, toExportedRepository(staticChain))

    expect(updateSpy).not.toHaveBeenCalled()
    expect(deleteSpy).not.toHaveBeenCalled()
  })

  it('correctly appends new message entries onto the active repository chain', () => {
    const initial = buildTestMessage('step-1', 'start')
    const runtime = assembleRuntimeCore(linkSequence([initial]))

    const followup = buildTestMessage('step-2', 'finish')
    const outcome = syncRepositoryIncrementally(runtime, toExportedRepository(linkSequence([initial, followup])))

    expect(outcome.map(m => m.id)).toEqual(['step-1', 'step-2'])
  })

  it('correctly reflects message deletions from upstream store', () => {
    const a = buildTestMessage('a', 'one')
    const b = buildTestMessage('b', 'two')
    const c = buildTestMessage('c', 'three')
    const runtime = assembleRuntimeCore(linkSequence([a, b, c]))

    const outcome = syncRepositoryIncrementally(runtime, toExportedRepository(linkSequence([a, b])))

    expect(outcome.map(m => m.id)).toEqual(['a', 'b'])
  })

  it('performs complete tree rebuild when completely disjoint conversation transcript arrives', () => {
    const runtime = assembleRuntimeCore(linkSequence([buildTestMessage('old-1', 'x'), buildTestMessage('old-2', 'y')]))

    const freshChain = linkSequence([buildTestMessage('fresh-1', 'alpha'), buildTestMessage('fresh-2', 'beta')])
    const outcome = syncRepositoryIncrementally(runtime, toExportedRepository(freshChain))

    expect(outcome.map(m => m.id)).toEqual(['fresh-1', 'fresh-2'])
  })

  it('updates parent pointers when branch hierarchy shifts', () => {
    const origin = buildTestMessage('origin', 'start')
    const branchA = buildTestMessage('br-a', 'path A')
    const branchB = buildTestMessage('br-b', 'path B')

    const runtime = assembleRuntimeCore([
      { message: origin, parentId: null },
      { message: branchA, parentId: 'origin' },
      { message: branchB, parentId: 'br-a' }
    ])

    const reparented = syncRepositoryIncrementally(runtime, {
      headId: 'br-b',
      messages: [
        { message: origin, parentId: null },
        { message: branchA, parentId: 'origin' },
        { message: branchB, parentId: 'origin' }
      ]
    })

    expect(reparented.map(m => m.id)).toEqual(['origin', 'br-b'])
  })

  it('relocates active head pointer when explicit headId rewinds history branch', () => {
    const first = buildTestMessage('first', '1')
    const second = buildTestMessage('second', '2')
    const runtime = assembleRuntimeCore(linkSequence([first, second]))

    const rewound = syncRepositoryIncrementally(runtime, {
      headId: 'first',
      messages: linkSequence([first, second])
    })

    expect(rewound.map(m => m.id)).toEqual(['first'])
  })
})
