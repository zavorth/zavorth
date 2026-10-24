import { atom } from 'nanostores'
import { GhostStreamerState } from '../domain/workbench/streamer/GhostStreamerState'
import type { LineRange } from '../domain/workbench/streamer/GhostStreamerTypes'

export const $ghostStreamer = atom<GhostStreamerState>(new GhostStreamerState())

export function updateGhostStreamer(state: GhostStreamerState): void {
  $ghostStreamer.set(state)
}

export function startGhostInspection(filePath: string, range: LineRange, customLabel?: string): void {
  const current = $ghostStreamer.get()
  $ghostStreamer.set(current.startInspection(filePath, range, customLabel))
}

export function startGhostStreaming(filePath: string, range: LineRange, initialContent = ''): void {
  const current = $ghostStreamer.get()
  $ghostStreamer.set(current.startStreaming(filePath, range, initialContent))
}

export function appendGhostTokens(tokens: string, updatedRange?: LineRange, progress = 0): void {
  const current = $ghostStreamer.get()
  $ghostStreamer.set(current.appendTokens(tokens, updatedRange, progress))
}

export function finishGhostStreaming(): void {
  const current = $ghostStreamer.get()
  $ghostStreamer.set(current.finishStreaming())
}

export function resetGhostStreamer(): void {
  $ghostStreamer.set(new GhostStreamerState())
}
