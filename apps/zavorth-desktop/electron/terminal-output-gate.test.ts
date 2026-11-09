import { describe, it, expect } from 'vitest'
import { createTerminalOutputGate } from './terminal-output-gate'

describe('Terminal Output Gate & Renderer Synchronization', () => {
  it('buffers initial shell terminal output until renderer consumer completes attachment', () => {
    const journal: string[] = []

    const outputGate = createTerminalOutputGate({
      onExitFlushed: () => journal.push('disposed'),
      sendData: chunk => journal.push(`chunk:${chunk}`),
      sendExit: status => journal.push(`exit_code:${status.code}`)
    })

    outputGate.data('$ ')
    expect(journal).toEqual([])

    outputGate.attach()
    expect(journal).toEqual(['chunk:$ '])

    outputGate.data('ls -la\r\n')
    expect(journal).toEqual(['chunk:$ ', 'chunk:ls -la\r\n'])
  })

  it('flushes queued standard output preceding early shell termination notice', () => {
    const journal: string[] = []

    const gate = createTerminalOutputGate({
      onExitFlushed: () => journal.push('on_exit_flushed'),
      sendData: chunk => journal.push(`data:${chunk}`),
      sendExit: status => journal.push(`exit:${status.code}:${status.signal}`)
    })

    gate.data('fatal configuration missing\r\n')
    gate.exit({ code: 1, signal: null })
    expect(journal).toEqual([])

    gate.attach()
    expect(journal).toEqual([
      'data:fatal configuration missing\r\n',
      'exit:1:null',
      'on_exit_flushed'
    ])
  })

  it('guarantees idempotency on repeated attachment invocations', () => {
    const journal: string[] = []

    const gate = createTerminalOutputGate({
      onExitFlushed: () => journal.push('flush_done'),
      sendData: chunk => journal.push(`data:${chunk}`),
      sendExit: status => journal.push(`exit:${status.code}`)
    })

    gate.data('zavorth-cli ready> ')
    gate.attach()
    gate.attach()

    expect(journal).toEqual(['data:zavorth-cli ready> '])
  })
})
