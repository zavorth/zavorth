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

type TerminalReaderFunction = (options: TerminalReadOptions) => TerminalReadResult

const activeTerminalReaders = new Map<string, TerminalReaderFunction>()
let currentActiveTerminalId: string | null = null

export function registerTerminalReader(
  terminalId: string,
  readerFn: TerminalReaderFunction
): () => void {
  activeTerminalReaders.set(terminalId, readerFn)

  return () => {
    if (activeTerminalReaders.get(terminalId) === readerFn) {
      activeTerminalReaders.delete(terminalId)
    }
  }
}

export function setActiveTerminalId(terminalId: string | null): void {
  currentActiveTerminalId = terminalId
}

export function readActiveTerminal(options: TerminalReadOptions = {}): TerminalReadResult | null {
  const activeReader =
    currentActiveTerminalId === null ? null : activeTerminalReaders.get(currentActiveTerminalId)
  return activeReader ? activeReader(options) : null
}

export function makeTerminalReader(terminalInstance: Terminal): TerminalReaderFunction {
  return ({ start, count }) => {
    const activeBuffer = terminalInstance.buffer.active
    const bufferTotalLines = activeBuffer.length
    const viewportRows = terminalInstance.rows

    const windowStart = Math.max(0, Math.min(start ?? activeBuffer.baseY, bufferTotalLines))
    const windowEnd = Math.max(
      windowStart,
      Math.min(windowStart + Math.max(1, count ?? viewportRows), bufferTotalLines)
    )

    const renderedLines: string[] = []

    for (let lineIndex = windowStart; lineIndex < windowEnd; lineIndex += 1) {
      renderedLines.push(activeBuffer.getLine(lineIndex)?.translateToString(true) ?? '')
    }

    while (renderedLines.length > 0 && !renderedLines[renderedLines.length - 1].trim()) {
      renderedLines.pop()
    }

    return {
      cursor_row: activeBuffer.baseY + activeBuffer.cursorY,
      end: windowEnd,
      start: windowStart,
      text: renderedLines.join('\n'),
      total_lines: bufferTotalLines,
      viewport_rows: viewportRows
    }
  }
}
