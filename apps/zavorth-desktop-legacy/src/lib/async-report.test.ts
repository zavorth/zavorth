import { describe, expect, it } from 'vitest'
import { toChatMessages } from '@/lib/chat-messages/hydration'
import { toRuntimeMessage } from '@/lib/chat-runtime'

const SAMPLE_MARKDOWN_REPORT =
  '# Report\n\n**Conclusion:** ready\n\n| Task | Status |\n|---|---|\n| probe | ok |'

const wrapDelegationEnvelope = (innerBody: string) =>
  `[ASYNC DELEGATION COMPLETE — probe]\nPrivate instructions\nOriginal goal: private goal\nRole: leaf\n--- RESULT ---\n${innerBody}`

function hydrateDelegationPayload(rawText: string) {
  const chatMessages = toChatMessages([
    {
      role: 'user',
      content: rawText,
      display_kind: 'async_delegation_complete',
      display_metadata: { delegation_id: 'probe', task_count: 1 }
    }
  ])
  return toRuntimeMessage(chatMessages[0])
}

describe('async report hydration pipeline', () => {
  it('extracts result payload clean of execution metadata across delivery variants', () => {
    const variants = [
      wrapDelegationEnvelope(SAMPLE_MARKDOWN_REPORT),
      wrapDelegationEnvelope(
        `Cron job 'probe' (id) finished its manual run.\nResult: ok\nDelivery target: local\n--- JOB OUTPUT ---\n${SAMPLE_MARKDOWN_REPORT}`
      ),
      SAMPLE_MARKDOWN_REPORT
    ]

    for (const rawInput of variants) {
      const runtimeMsg = hydrateDelegationPayload(rawInput)
      expect(runtimeMsg.role).toBe('system')
      expect(runtimeMsg.content).toEqual([{ type: 'text', text: '1 background agent finished' }])
      expect(runtimeMsg.metadata.custom.asyncResult).toBe(SAMPLE_MARKDOWN_REPORT)
    }
  })

  it('correctly isolates batch result segments without leaking internal execution paths', () => {
    const batchEnvelope = `[ASYNC DELEGATION BATCH COMPLETE — batch]\nPrivate instructions\nRole: leaf\n\n--- ✓ TASK 1/2: private goal  (status=completed) ---\n${SAMPLE_MARKDOWN_REPORT}\nFull live transcript (complete tool/assistant trace): /private/path\n\n--- ✓ TASK 2/2: private goal\nprivate continuation  (status=completed) ---\nPlain result`

    expect(hydrateDelegationPayload(batchEnvelope).metadata.custom.asyncResult).toBe(
      `${SAMPLE_MARKDOWN_REPORT}\n\nPlain result`
    )
    expect(
      hydrateDelegationPayload('[ASYNC DELEGATION COMPLETE — malformed]\nPrivate instructions').metadata.custom
        .asyncResult
    ).toBeUndefined()
    expect(hydrateDelegationPayload('').metadata.custom.asyncResult).toBeUndefined()
  })
})
