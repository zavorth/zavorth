import { describe, expect, it } from 'vitest'

import { activitySignature, toolNarratesWait } from './turn-activity'

const createTextPart = (val: string) => ({ text: val, type: 'text' })

const createToolPart = (name: string, isSettled: boolean) => ({
  toolName: name,
  type: 'tool-call',
  ...(isSettled ? { result: 'ok' } : {})
})

describe('Turn Activity Signature Tracking', () => {
  it('changes when a tool call lands its result', () => {
    expect(activitySignature([createTextPart('working'), createToolPart('terminal', false)])).not.toBe(
      activitySignature([createTextPart('working'), createToolPart('terminal', true)])
    )
  })

  it('changes when prose streams and when a part is appended', () => {
    const baseSignature = activitySignature([createTextPart('wor')])

    expect(activitySignature([createTextPart('working')])).not.toBe(baseSignature)
    expect(activitySignature([createTextPart('wor'), createToolPart('read_file', false)])).not.toBe(baseSignature)
  })

  it('is stable while nothing visible happens', () => {
    const partsList = [createTextPart('working'), createToolPart('terminal', true)]

    expect(activitySignature(partsList)).toBe(activitySignature([...partsList]))
  })
})

describe('Tool Wait Narration Deferral', () => {
  it('defers to a tool call in flight — it has its own row and timer', () => {
    expect(toolNarratesWait([createTextPart('working'), createToolPart('terminal', false)])).toBe(true)
  })

  it('does not defer to a settled call: the gap after it belongs to nobody', () => {
    expect(toolNarratesWait([createTextPart('working'), createToolPart('terminal', true)])).toBe(false)
  })

  it('does not defer to silent tools, which render nothing to narrate with', () => {
    expect(toolNarratesWait([createToolPart('todo', false)])).toBe(false)
    expect(toolNarratesWait([createToolPart('react_to_message', false)])).toBe(false)
  })

  it('does not defer to a call sealed without a result', () => {
    const sealedPart = { completedAt: 5, toolName: 'terminal', type: 'tool-call' }

    expect(toolNarratesWait([createTextPart('working'), sealedPart])).toBe(false)
    expect(activitySignature([createTextPart('working'), sealedPart])).not.toBe(
      activitySignature([createTextPart('working'), createToolPart('terminal', false)])
    )
  })

  it('defers to a call in flight even when a later part follows it', () => {
    expect(toolNarratesWait([createToolPart('terminal', false), createTextPart('meanwhile')])).toBe(true)
  })
})
