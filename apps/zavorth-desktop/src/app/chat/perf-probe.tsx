import { Profiler, type ProfilerOnRenderCallback, type ReactNode } from 'react'

import { $terminalTakeover, setTerminalTakeover } from '@/app/right-sidebar/store'
import { writeAgentTerminalChunk } from '@/app/right-sidebar/terminal/agent-terminal-stream'
import {
  $activeTerminalId,
  $terminals,
  createTerminal,
  ensureAgentTerminal,
  selectTerminal,
  type TerminalEntry
} from '@/app/right-sidebar/terminal/terminals'
import { $repoStatusByCwd } from '@/store/coding-status'
import { $gateway } from '@/store/gateway'
import { $currentCwd, $messages, setBusy, setCurrentCwdTransient, setMessages } from '@/store/session'

interface PerformanceSample {
  actualDuration: number
  baseDuration: number
  commitTime: number
  id: string
  phase: string
  startTime: number
}

interface SyntheticDriverHandle {
  stop: () => void
}

declare global {
  interface Window {
    __PERF_PROBE__?: {
      clear: () => void
      enabled: boolean
      samples: PerformanceSample[]
      summary: () => Record<string, { count: number; max: number; p50: number; p95: number; total: number }>
    }
    __PERF_DRIVE__?: {
      connected: () => boolean
      loadTranscript: (turns?: number) => Promise<number>
      reset: () => void
      rightPaneGit: (path: string, kind?: 'added' | 'conflicted' | 'modified') => void
      rightPaneReset: () => void
      rightPaneSelect: (id: string) => void
      rightPaneSetup: (opts: { cwd: string; terminals?: number }) => { procId: string; terminalIds: string[] }
      rightPaneWrite: (procId: string, chunk: string) => void
      snapshotMsgs: () => number
      stream: (opts?: {
        chunk?: string
        flushMinMs?: number
        intervalMs?: number
        totalTokens?: number
      }) => SyntheticDriverHandle
    }
  }
}

if (typeof window !== 'undefined' && !window.__PERF_PROBE__) {
  const recordedSamples: PerformanceSample[] = []
  window.__PERF_PROBE__ = {
    clear: () => {
      recordedSamples.length = 0
    },
    enabled: false,
    samples: recordedSamples,
    summary: () => {
      const durationGroups = new Map<string, number[]>()

      for (const sample of recordedSamples) {
        const sampleKey = `${sample.id}:${sample.phase}`
        const durations = durationGroups.get(sampleKey) ?? []
        durations.push(sample.actualDuration)
        durationGroups.set(sampleKey, durations)
      }

      const summaryOutput: Record<string, { count: number; max: number; p50: number; p95: number; total: number }> = {}

      for (const [key, durations] of durationGroups) {
        durations.sort((valA, valB) => valA - valB)
        const totalDuration = durations.reduce((acc, curr) => acc + curr, 0)
        summaryOutput[key] = {
          count: durations.length,
          max: Math.round(durations[durations.length - 1] * 100) / 100,
          p50: Math.round(durations[Math.floor(durations.length * 0.5)] * 100) / 100,
          p95: Math.round(durations[Math.floor(durations.length * 0.95)] * 100) / 100,
          total: Math.round(totalDuration * 100) / 100
        }
      }

      return summaryOutput
    }
  }
}

const handleProfilerRender: ProfilerOnRenderCallback = (
  id,
  phase,
  actualDuration,
  baseDuration,
  startTime,
  commitTime
) => {
  const activeProbe = typeof window !== 'undefined' ? window.__PERF_PROBE__ : undefined

  if (!activeProbe || !activeProbe.enabled) {
    return
  }

  activeProbe.samples.push({
    actualDuration,
    baseDuration,
    commitTime,
    id,
    phase,
    startTime
  })

  if (activeProbe.samples.length > 5000) {
    activeProbe.samples.splice(0, activeProbe.samples.length - 5000)
  }
}

if (typeof window !== 'undefined' && !window.__PERF_DRIVE__) {
  let initialMessagesBaseline: ReturnType<typeof $messages.get> | null = null
  let runningDriverHandle: SyntheticDriverHandle | null = null

  let rightSidebarBaseline: {
    activeTerminalId: string | null
    cwd: string
    repoStatusByCwd: ReturnType<typeof $repoStatusByCwd.get>
    takeover: boolean
    terminals: readonly TerminalEntry[]
  } | null = null

  const restoreRightSidebarState = () => {
    if (!rightSidebarBaseline) {
      return
    }

    setTerminalTakeover(rightSidebarBaseline.takeover)
    $terminals.set(rightSidebarBaseline.terminals)
    $activeTerminalId.set(rightSidebarBaseline.activeTerminalId)
    $repoStatusByCwd.set(rightSidebarBaseline.repoStatusByCwd)
    setCurrentCwdTransient(rightSidebarBaseline.cwd)
    rightSidebarBaseline = null
  }

  const generateSyntheticConversationTurn = (turnIndex: number): ReturnType<typeof $messages.get> => {
    const userMessage = {
      id: `perf-u-${turnIndex}`,
      parts: [
        {
          text: `Question ${turnIndex}: how does the widget in module ${turnIndex} handle back-pressure?`,
          type: 'text' as const
        }
      ],
      role: 'user' as const,
      timestamp: Date.now()
    }

    const assistantMessage = {
      id: `perf-a-${turnIndex}`,
      parts: [
        {
          text: [
            `## Answer ${turnIndex}`,
            '',
            `The widget buffers writes and applies a bounded queue. Key points for module \`${turnIndex}\`:`,
            '',
            '- It coalesces bursts into a single flush.',
            '- Back-pressure propagates via a `Promise` that resolves on drain.',
            '- See [the design note](https://example.com/design) for the state machine.',
            '',
            '```ts',
            `function flush${turnIndex}(items: number[]) {`,
            '  return items.reduce((a, b) => a + b, 0)',
            '}',
            '```',
            '',
            '| stage | cost |',
            '|---|---|',
            '| enqueue | O(1) |',
            '| flush | O(n) |',
            ''
          ].join('\n'),
          type: 'text' as const
        }
      ],
      pending: false,
      role: 'assistant' as const,
      timestamp: Date.now()
    }

    return [userMessage, assistantMessage]
  }

  window.__PERF_DRIVE__ = {
    connected: () => {
      try {
        return $gateway.get()?.connectionState === 'open'
      } catch {
        return false
      }
    },
    loadTranscript: (turns = 200) => {
      if (!initialMessagesBaseline) {
        initialMessagesBaseline = $messages.get()
      }

      const generatedMessages: ReturnType<typeof $messages.get> = []
      for (let i = 0; i < turns; i += 1) {
        generatedMessages.push(...generateSyntheticConversationTurn(i))
      }

      const initialTimestamp = performance.now()
      setMessages(generatedMessages)

      return new Promise<number>(resolve => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve(performance.now() - initialTimestamp)
          })
        })
      })
    },
    reset: () => {
      runningDriverHandle?.stop()
      restoreRightSidebarState()

      if (initialMessagesBaseline) {
        setMessages(initialMessagesBaseline)
      }

      initialMessagesBaseline = null
      setBusy(false)
    },
    rightPaneGit: (filePath, statusKind = 'modified') => {
      const gitFileEntry = {
        conflicted: statusKind === 'conflicted',
        path: filePath,
        staged: false,
        unstaged: statusKind === 'modified',
        untracked: statusKind === 'added'
      }

      const activeCwd = $currentCwd.get().trim()
      $repoStatusByCwd.set({
        ...$repoStatusByCwd.get(),
        [activeCwd]: {
          added: 0,
          ahead: 0,
          behind: 0,
          branch: 'perf',
          changed: 1,
          conflicted: statusKind === 'conflicted' ? 1 : 0,
          defaultBranch: 'main',
          detached: false,
          files: [gitFileEntry],
          removed: 0,
          staged: 0,
          unstaged: statusKind === 'modified' ? 1 : 0,
          untracked: statusKind === 'added' ? 1 : 0
        }
      })
    },
    rightPaneReset: restoreRightSidebarState,
    rightPaneSelect: selectTerminal,
    rightPaneSetup: ({ cwd, terminals = 3 }) => {
      restoreRightSidebarState()
      rightSidebarBaseline = {
        activeTerminalId: $activeTerminalId.get(),
        cwd: $currentCwd.get(),
        repoStatusByCwd: $repoStatusByCwd.get(),
        takeover: $terminalTakeover.get(),
        terminals: $terminals.get()
      }

      setCurrentCwdTransient(cwd)
      const allocatedTerminalIds = [createTerminal(cwd)]
      let activeProcessId = ''

      for (let idx = 1; idx < Math.max(1, terminals); idx += 1) {
        activeProcessId = `right-pane-perf-${Date.now()}-${idx}`
        const terminalId = ensureAgentTerminal(activeProcessId, `perf output ${idx}`)
        if (terminalId) {
          allocatedTerminalIds.push(terminalId)
        }
      }

      if (activeProcessId) {
        selectTerminal(allocatedTerminalIds.at(-1) ?? allocatedTerminalIds[0])
      }

      setTerminalTakeover(true)
      return { procId: activeProcessId, terminalIds: allocatedTerminalIds }
    },
    rightPaneWrite: (procId, chunk) => writeAgentTerminalChunk(procId, chunk),
    snapshotMsgs: () => $messages.get().length,
    stream: ({
      chunk = 'word ',
      flushMinMs = 0,
      intervalMs = 16,
      totalTokens = 400
    } = {}) => {
      runningDriverHandle?.stop()
      const currentConversation = $messages.get()

      if (!initialMessagesBaseline) {
        initialMessagesBaseline = currentConversation
      }

      const targetMessageId = `synthetic-${Date.now()}`
      setMessages([
        ...currentConversation,
        {
          id: targetMessageId,
          parts: [{ text: '', type: 'text' }],
          pending: true,
          role: 'assistant',
          timestamp: Date.now()
        }
      ])
      setBusy(true)

      let tokensEmitted = 0
      let pendingTokenDelta = ''
      let lastFlushTimestamp = 0
      let tickTimeoutTimer: ReturnType<typeof setTimeout> | null = null
      let scheduledFlushHandle: number | null = null

      const appendMessageDelta = (deltaText: string) => {
        if (!deltaText) {
          return
        }

        setMessages(previousMessages =>
          previousMessages.map(message => {
            if (message.id !== targetMessageId) {
              return message
            }

            const messageLeadingParts = message.parts.slice(0, -1)
            const messageTrailingPart = message.parts.at(-1)
            const existingText =
              messageTrailingPart && messageTrailingPart.type === 'text'
                ? messageTrailingPart.text
                : ''

            return {
              ...message,
              parts: [...messageLeadingParts, { text: existingText + deltaText, type: 'text' }]
            }
          })
        )
      }

      const executeFlushImmediately = () => {
        scheduledFlushHandle = null
        lastFlushTimestamp = performance.now()
        const textToFlush = pendingTokenDelta
        pendingTokenDelta = ''
        appendMessageDelta(textToFlush)
      }

      const requestScheduledFlush = () => {
        if (scheduledFlushHandle !== null) {
          return
        }

        if (flushMinMs <= 0) {
          executeFlushImmediately()
          return
        }

        const elapsedSinceLastFlush = performance.now() - lastFlushTimestamp
        const requiredWaitMs = Math.max(0, flushMinMs - elapsedSinceLastFlush)
        scheduledFlushHandle =
          requiredWaitMs <= 0 && typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(executeFlushImmediately)
            : (setTimeout(executeFlushImmediately, requiredWaitMs) as unknown as number)
      }

      const syntheticHandle: SyntheticDriverHandle = {
        stop: () => {
          if (tickTimeoutTimer) {
            clearTimeout(tickTimeoutTimer)
          }
          tickTimeoutTimer = null

          if (scheduledFlushHandle !== null) {
            clearTimeout(scheduledFlushHandle)
            cancelAnimationFrame?.(scheduledFlushHandle)
          }
          scheduledFlushHandle = null

          if (pendingTokenDelta) {
            appendMessageDelta(pendingTokenDelta)
            pendingTokenDelta = ''
          }

          runningDriverHandle = null
          setMessages(previousMessages =>
            previousMessages.map(m => (m.id === targetMessageId ? { ...m, pending: false } : m))
          )
          setBusy(false)
        }
      }

      runningDriverHandle = syntheticHandle

      const handleStreamTick = () => {
        if (runningDriverHandle !== syntheticHandle) {
          return
        }

        if (tokensEmitted >= totalTokens) {
          if (pendingTokenDelta) {
            executeFlushImmediately()
          }
          syntheticHandle.stop()
          return
        }

        tokensEmitted += 1

        if (flushMinMs > 0) {
          pendingTokenDelta += chunk
          requestScheduledFlush()
        } else {
          appendMessageDelta(chunk)
        }

        tickTimeoutTimer = setTimeout(handleStreamTick, intervalMs)
      }

      tickTimeoutTimer = setTimeout(handleStreamTick, intervalMs)
      return syntheticHandle
    }
  }
}

export function PerfProbe({ children, id }: { children: ReactNode; id: string }) {
  return (
    <Profiler id={id} onRender={handleProfilerRender}>
      {children}
    </Profiler>
  )
}
