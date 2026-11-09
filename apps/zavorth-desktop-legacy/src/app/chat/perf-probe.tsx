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

type PerformanceSample = {
  id: string
  phase: string
  actualDuration: number
  baseDuration: number
  startTime: number
  commitTime: number
}

type SyntheticDriverHandle = { stop: () => void }

declare global {
  interface Window {
    __PERF_PROBE__?: {
      samples: PerformanceSample[]
      enabled: boolean
      clear: () => void
      summary: () => Record<string, { count: number; total: number; max: number; p50: number; p95: number }>
    }
    __PERF_DRIVE__?: {
      stream: (opts?: { chunk?: string; intervalMs?: number; totalTokens?: number }) => SyntheticDriverHandle
      loadTranscript: (turns?: number) => Promise<number>
      connected: () => boolean
      rightPaneSetup: (opts: { cwd: string; terminals?: number }) => { procId: string; terminalIds: string[] }
      rightPaneGit: (path: string, kind?: 'added' | 'conflicted' | 'modified') => void
      rightPaneReset: () => void
      rightPaneSelect: (id: string) => void
      rightPaneWrite: (procId: string, chunk: string) => void
      reset: () => void
      snapshotMsgs: () => number
    }
  }
}

if (typeof window !== 'undefined' && !window.__PERF_PROBE__) {
  const recordedSamples: PerformanceSample[] = []
  window.__PERF_PROBE__ = {
    samples: recordedSamples,
    enabled: false,
    clear: () => {
      recordedSamples.length = 0
    },
    summary: () => {
      const samplesByGroup = new Map<string, number[]>()

      for (const sample of recordedSamples) {
        const key = `${sample.id}:${sample.phase}`
        const durations = samplesByGroup.get(key) ?? []
        durations.push(sample.actualDuration)
        samplesByGroup.set(key, durations)
      }

      const summaryMap: Record<string, { count: number; total: number; max: number; p50: number; p95: number }> = {}

      for (const [key, durations] of samplesByGroup) {
        durations.sort((a, b) => a - b)
        const total = durations.reduce((acc, curr) => acc + curr, 0)
        summaryMap[key] = {
          count: durations.length,
          total: Math.round(total * 100) / 100,
          max: Math.round(durations[durations.length - 1] * 100) / 100,
          p50: Math.round(durations[Math.floor(durations.length * 0.5)] * 100) / 100,
          p95: Math.round(durations[Math.floor(durations.length * 0.95)] * 100) / 100
        }
      }

      return summaryMap
    }
  }
}

const handleProfileRender: ProfilerOnRenderCallback = (id, phase, actualDuration, baseDuration, startTime, commitTime) => {
  const probe = typeof window !== 'undefined' ? window.__PERF_PROBE__ : undefined
  if (!probe || !probe.enabled) {
    return
  }

  probe.samples.push({ id, phase, actualDuration, baseDuration, startTime, commitTime })

  if (probe.samples.length > 5000) {
    probe.samples.splice(0, probe.samples.length - 5000)
  }
}

if (typeof window !== 'undefined' && !window.__PERF_DRIVE__) {
  let baselineMessages: ReturnType<typeof $messages.get> | null = null
  let runningDriverHandle: SyntheticDriverHandle | null = null

  let rightPaneInitialState: null | {
    activeTerminalId: null | string
    cwd: string
    repoStatusByCwd: ReturnType<typeof $repoStatusByCwd.get>
    takeover: boolean
    terminals: readonly TerminalEntry[]
  } = null

  const restoreRightPaneState = () => {
    if (!rightPaneInitialState) {
      return
    }

    setTerminalTakeover(rightPaneInitialState.takeover)
    $terminals.set(rightPaneInitialState.terminals)
    $activeTerminalId.set(rightPaneInitialState.activeTerminalId)
    $repoStatusByCwd.set(rightPaneInitialState.repoStatusByCwd)
    setCurrentCwdTransient(rightPaneInitialState.cwd)
    rightPaneInitialState = null
  }

  const generateSyntheticTurn = (turnIndex: number): ReturnType<typeof $messages.get> => {
    const userMsg = {
      id: `perf-u-${turnIndex}`,
      role: 'user' as const,
      parts: [
        { type: 'text' as const, text: `Question ${turnIndex}: how does the widget in module ${turnIndex} handle back-pressure?` }
      ],
      timestamp: Date.now()
    }

    const assistantMsg = {
      id: `perf-a-${turnIndex}`,
      role: 'assistant' as const,
      parts: [
        {
          type: 'text' as const,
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
          ].join('\n')
        }
      ],
      timestamp: Date.now(),
      pending: false
    }

    return [userMsg, assistantMsg]
  }

  window.__PERF_DRIVE__ = {
    snapshotMsgs: () => $messages.get().length,
    connected: () => {
      try {
        return $gateway.get()?.connectionState === 'open'
      } catch {
        return false
      }
    },
    rightPaneGit: (filePath, changeKind = 'modified') => {
      const fileEntry = {
        conflicted: changeKind === 'conflicted',
        path: filePath,
        staged: false,
        unstaged: changeKind === 'modified',
        untracked: changeKind === 'added'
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
          conflicted: changeKind === 'conflicted' ? 1 : 0,
          defaultBranch: 'main',
          detached: false,
          files: [fileEntry],
          removed: 0,
          staged: 0,
          unstaged: changeKind === 'modified' ? 1 : 0,
          untracked: changeKind === 'added' ? 1 : 0
        }
      })
    },
    rightPaneReset: restoreRightPaneState,
    rightPaneSelect: selectTerminal,
    rightPaneSetup: ({ cwd, terminals = 3 }) => {
      restoreRightPaneState()
      rightPaneInitialState = {
        activeTerminalId: $activeTerminalId.get(),
        cwd: $currentCwd.get(),
        repoStatusByCwd: $repoStatusByCwd.get(),
        takeover: $terminalTakeover.get(),
        terminals: $terminals.get()
      }

      setCurrentCwdTransient(cwd)
      const allocatedIds = [createTerminal(cwd)]
      let currentProcId = ''

      for (let idx = 1; idx < Math.max(1, terminals); idx += 1) {
        currentProcId = `right-pane-perf-${Date.now()}-${idx}`
        const agentTermId = ensureAgentTerminal(currentProcId, `perf output ${idx}`)
        if (agentTermId) {
          allocatedIds.push(agentTermId)
        }
      }

      if (currentProcId) {
        selectTerminal(allocatedIds.at(-1) ?? allocatedIds[0])
      }

      setTerminalTakeover(true)
      return { procId: currentProcId, terminalIds: allocatedIds }
    },
    rightPaneWrite: (procId, chunk) => writeAgentTerminalChunk(procId, chunk),
    loadTranscript: (turnCount = 200) => {
      if (!baselineMessages) {
        baselineMessages = $messages.get()
      }

      const syntheticBatch: ReturnType<typeof $messages.get> = []
      for (let i = 0; i < turnCount; i += 1) {
        syntheticBatch.push(...generateSyntheticTurn(i))
      }

      const startTimestamp = performance.now()
      setMessages(syntheticBatch)

      return new Promise<number>(resolve => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve(performance.now() - startTimestamp)
          })
        })
      })
    },
    reset: () => {
      runningDriverHandle?.stop()
      restoreRightPaneState()

      if (baselineMessages) {
        setMessages(baselineMessages)
      }

      baselineMessages = null
      setBusy(false)
    },
    stream: ({
      chunk = 'word ',
      intervalMs = 16,
      totalTokens = 400,
      flushMinMs = 0
    }: { chunk?: string; intervalMs?: number; totalTokens?: number; flushMinMs?: number } = {}) => {
      runningDriverHandle?.stop()
      const existingMessages = $messages.get()

      if (!baselineMessages) {
        baselineMessages = existingMessages
      }

      const streamMessageId = `synthetic-${Date.now()}`
      setMessages([
        ...existingMessages,
        {
          id: streamMessageId,
          role: 'assistant',
          parts: [{ type: 'text', text: '' }],
          timestamp: Date.now(),
          pending: true
        }
      ])
      setBusy(true)

      let tokensEmitted = 0
      let queuedDelta = ''
      let lastFlushTimestamp = 0
      let timerHandle: ReturnType<typeof setTimeout> | null = null
      let animationOrTimeoutHandle: number | null = null

      const commitDeltaToState = (deltaText: string) => {
        if (!deltaText) {
          return
        }

        setMessages(prevList =>
          prevList.map(item => {
            if (item.id !== streamMessageId) {
              return item
            }

            const headParts = item.parts.slice(0, -1)
            const tailPart = item.parts.at(-1)
            const priorText = tailPart && tailPart.type === 'text' ? tailPart.text : ''

            return {
              ...item,
              parts: [...headParts, { type: 'text', text: priorText + deltaText }]
            }
          })
        )
      }

      const executeFlush = () => {
        animationOrTimeoutHandle = null
        lastFlushTimestamp = performance.now()
        const textToApply = queuedDelta
        queuedDelta = ''
        commitDeltaToState(textToApply)
      }

      const requestScheduledFlush = () => {
        if (animationOrTimeoutHandle !== null) {
          return
        }

        if (flushMinMs <= 0) {
          executeFlush()
          return
        }

        const elapsedSinceLast = performance.now() - lastFlushTimestamp
        const remainingDelay = Math.max(0, flushMinMs - elapsedSinceLast)
        animationOrTimeoutHandle =
          remainingDelay <= 0 && typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(executeFlush)
            : (setTimeout(executeFlush, remainingDelay) as unknown as number)
      }

      const streamController: SyntheticDriverHandle = {
        stop: () => {
          if (timerHandle) {
            clearTimeout(timerHandle)
          }
          timerHandle = null

          if (animationOrTimeoutHandle !== null) {
            clearTimeout(animationOrTimeoutHandle)
            cancelAnimationFrame?.(animationOrTimeoutHandle)
          }
          animationOrTimeoutHandle = null

          if (queuedDelta) {
            commitDeltaToState(queuedDelta)
            queuedDelta = ''
          }

          runningDriverHandle = null
          setMessages(prev => prev.map(m => (m.id === streamMessageId ? { ...m, pending: false } : m)))
          setBusy(false)
        }
      }

      runningDriverHandle = streamController

      const onStreamTick = () => {
        if (runningDriverHandle !== streamController) {
          return
        }

        if (tokensEmitted >= totalTokens) {
          if (queuedDelta) {
            executeFlush()
          }
          streamController.stop()
          return
        }

        tokensEmitted += 1

        if (flushMinMs > 0) {
          queuedDelta += chunk
          requestScheduledFlush()
        } else {
          commitDeltaToState(chunk)
        }

        timerHandle = setTimeout(onStreamTick, intervalMs)
      }

      timerHandle = setTimeout(onStreamTick, intervalMs)
      return streamController
    }
  }
}

export function PerfProbe({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Profiler id={id} onRender={handleProfileRender}>
      {children}
    </Profiler>
  )
}
