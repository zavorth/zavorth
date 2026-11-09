import { describe, expect, it } from 'vitest'
import { GhostStreamerState } from './GhostStreamerState'

describe('GhostStreamerState', () => {
  it('initializes in idle state by default', () => {
    const state = new GhostStreamerState()
    expect(state.status).toBe('idle')
    expect(state.isActive).toBe(false)
    expect(state.agentLabel).toBe('Zavorth Pair-Pilot')
    expect(state.range).toBeNull()
    expect(state.progress).toBe(0)
  })

  it('transitions cleanly to inspection mode with normalized range', () => {
    const state = new GhostStreamerState()
    const inspecting = state.startInspection('/src/service.ts', { startLine: 145, endLine: 142 })

    expect(inspecting.status).toBe('inspecting')
    expect(inspecting.isActive).toBe(true)
    expect(inspecting.targetFilePath).toBe('/src/service.ts')
    expect(inspecting.range).toEqual({ startLine: 142, endLine: 145 })
    expect(inspecting.actionText).toBe('Reading L142-L145')
  })

  it('progresses through streaming and token accumulation', () => {
    const state = new GhostStreamerState()
    const streaming = state.startStreaming('/src/service.ts', { startLine: 10, endLine: 15 })
    expect(streaming.status).toBe('streaming')
    expect(streaming.actionText).toContain('Writing L10-L15...')

    const withTokens = streaming.appendTokens('const a = 1;\n', { startLine: 10, endLine: 16 }, 50)
    expect(withTokens.streamedContent).toBe('const a = 1;\n')
    expect(withTokens.progress).toBe(50)
    expect(withTokens.range).toEqual({ startLine: 10, endLine: 16 })

    const completed = withTokens.finishStreaming()
    expect(completed.status).toBe('completed')
    expect(completed.progress).toBe(100)
    expect(completed.actionText).toBe('Edits ready for review')
  })

  it('handles pause, resume, and reset transitions', () => {
    const state = new GhostStreamerState().startStreaming('/src/file.ts', { startLine: 1, endLine: 5 })
    const paused = state.pause()
    expect(paused.status).toBe('paused')
    expect(paused.actionText).toBe('Paused')

    const resumed = paused.resume()
    expect(resumed.status).toBe('streaming')

    const reset = resumed.reset()
    expect(reset.status).toBe('idle')
  })
})
