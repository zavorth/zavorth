import { describe, expect, it, beforeEach } from 'vitest'
import {
  $ghostStreamer,
  appendGhostTokens,
  finishGhostStreaming,
  resetGhostStreamer,
  startGhostInspection,
  startGhostStreaming,
  updateGhostStreamer
} from './ghost-streamer'
import { GhostStreamerState } from '@/domain/workbench/streamer/GhostStreamerState'

describe('ghost-streamer store', () => {
  beforeEach(() => {
    resetGhostStreamer()
  })

  it('initializes with idle state', () => {
    const state = $ghostStreamer.get()
    expect(state.status).toBe('idle')
    expect(state.isActive).toBe(false)
  })

  it('updates state directly', () => {
    const custom = new GhostStreamerState({
      agentLabel: 'Custom Agent',
      status: 'inspecting'
    })
    updateGhostStreamer(custom)

    expect($ghostStreamer.get().agentLabel).toBe('Custom Agent')
    expect($ghostStreamer.get().status).toBe('inspecting')
  })

  it('starts inspection and tracks target file and line range', () => {
    startGhostInspection('src/index.ts', { startLine: 142, endLine: 145 })

    const state = $ghostStreamer.get()
    expect(state.status).toBe('inspecting')
    expect(state.isActive).toBe(true)
    expect(state.targetFilePath).toBe('src/index.ts')
    expect(state.range).toEqual({ startLine: 142, endLine: 145 })
    expect(state.actionText).toBe('Reading L142-L145')
  })

  it('streams tokens and marks completion', () => {
    startGhostStreaming('src/index.ts', { startLine: 10, endLine: 12 })
    appendGhostTokens('const x = 1;\n', { startLine: 10, endLine: 13 }, 50)

    let state = $ghostStreamer.get()
    expect(state.status).toBe('streaming')
    expect(state.streamedContent).toBe('const x = 1;\n')
    expect(state.progress).toBe(50)

    finishGhostStreaming()
    state = $ghostStreamer.get()
    expect(state.status).toBe('completed')
    expect(state.progress).toBe(100)
  })
})
