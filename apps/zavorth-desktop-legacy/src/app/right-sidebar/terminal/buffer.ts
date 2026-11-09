import type { Terminal } from '@xterm/xterm'

export interface TerminalReadResult {
  total_lines: number
  start: number
  end: number
  viewport_rows: number
  cursor_row: number
  text: string
}

export interface TerminalReadOptions {
  start?: number
  count?: number
}

export type TerminalBufferReader = (options: TerminalReadOptions) => TerminalReadResult

const activeTerminalReaders = new Map<string, TerminalBufferReader>()
let currentActiveTerminalId: string | null = null

export function registerTerminalReader(
  id: string,
  reader: TerminalBufferReader
): () => void {
  activeTerminalReaders.set(id, reader)

  return () => {
    if (activeTerminalReaders.get(id) === reader) {
      activeTerminalReaders.delete(id)
    }
  }
}

export function setActiveTerminalId(id: string | null): void {
  currentActiveTerminalId = id
}

export function readActiveTerminal(
  options: TerminalReadOptions = {}
): TerminalReadResult | null {
  if (currentActiveTerminalId === null) {
    return null
  }
  const reader = activeTerminalReaders.get(currentActiveTerminalId)
  return reader ? reader(options) : null
}

export function makeTerminalReader(term: Terminal): TerminalBufferReader {
  return ({ start, count }) => {
    const activeBuffer = term.buffer.active
    const totalLineCount = activeBuffer.length
    const terminalRowCount = term.rows

    const windowStart = Math.max(
      0,
      Math.min(start ?? activeBuffer.baseY, totalLineCount)
    )
    const windowEnd = Math.max(
      windowStart,
      Math.min(
        windowStart + Math.max(1, count ?? terminalRowCount),
        totalLineCount
      )
    )

    const renderedLines: string[] = []
    for (let lineIdx = windowStart; lineIdx < windowEnd; lineIdx++) {
      const bufferLine = activeBuffer.getLine(lineIdx)
      renderedLines.push(bufferLine?.translateToString(true) ?? '')
    }

    while (renderedLines.length > 0 && !renderedLines[renderedLines.length - 1].trim()) {
      renderedLines.pop()
    }

    return {
      total_lines: totalLineCount,
      start: windowStart,
      end: windowEnd,
      viewport_rows: terminalRowCount,
      cursor_row: activeBuffer.baseY + activeBuffer.cursorY,
      text: renderedLines.join('\n')
    }
  }
}
