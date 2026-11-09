import type { TerminalFailure, TerminalFailureKind } from './TerminalFailureTypes'

const ANSI_REGEX = /\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g

const COMMON_FILE_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'json', 'py', 'rs', 'go', 'java', 'c', 'cpp', 'h', 'css', 'scss', 'html', 'md'
])

export class TerminalFailureInterceptor {
  public stripAnsi(input: string): string {
    return input.replace(ANSI_REGEX, '')
  }

  public inspectOutput(
    rawOutput: string,
    command = '',
    exitCode?: number
  ): TerminalFailure | null {
    const cleanOutput = this.stripAnsi(rawOutput).trim()
    if (!cleanOutput) {
      return null
    }

    const lines = cleanOutput.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    if (lines.length === 0) {
      return null
    }

    const isNonZero = exitCode !== undefined && exitCode !== 0
    const failureKind = this.detectFailureKind(lines, isNonZero)

    // If exit code is zero and no failure kind detected, ignore
    if (!isNonZero && failureKind === 'generic') {
      return null
    }

    const errorSummary = this.extractErrorSummary(lines, failureKind)
    const relevantFiles = this.extractRelevantFiles(lines)

    return {
      id: `tf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      command,
      exitCode,
      rawOutput: cleanOutput,
      errorSummary,
      relevantFiles,
      timestamp: Date.now(),
      kind: failureKind
    }
  }

  private detectFailureKind(lines: readonly string[], isNonZero: boolean): TerminalFailureKind {
    const joined = lines.join('\n').toLowerCase()

    if (joined.includes('syntaxerror') || joined.includes('expected token') || joined.includes('unexpected token')) {
      return 'syntax-error'
    }

    if (
      joined.includes('fail ') ||
      joined.includes('tests failed') ||
      joined.includes('assertionerror') ||
      joined.includes('expect(received)') ||
      joined.includes('failures:')
    ) {
      return 'test-failure'
    }

    if (
      joined.includes('build failed') ||
      joined.includes('compilation error') ||
      joined.includes('error ts') ||
      joined.includes('rollup failed')
    ) {
      return 'build-error'
    }

    if (joined.includes('command not found') || joined.includes('is not recognized as an internal or external')) {
      return 'command-not-found'
    }

    if (
      joined.includes('typeerror') ||
      joined.includes('referenceerror') ||
      joined.includes('uncaught exception') ||
      joined.includes('panic:') ||
      joined.includes('traceback (most recent call last)')
    ) {
      return 'runtime-exception'
    }

    return isNonZero ? 'generic' : 'generic'
  }

  private extractErrorSummary(lines: readonly string[], kind: TerminalFailureKind): string {
    // 1. Search for explicit Error: or FAIL lines from the end backwards
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i]
      if (!line) continue

      const lower = line.toLowerCase()
      if (
        lower.startsWith('error:') ||
        lower.startsWith('fail ') ||
        lower.includes('typeerror:') ||
        lower.includes('syntaxerror:') ||
        lower.includes('assertionerror:') ||
        lower.includes('referenceerror:') ||
        lower.includes('exception:')
      ) {
        return this.cleanSummaryLine(line)
      }
    }

    // 2. Fallback to the last non-empty line
    const lastLine = lines[lines.length - 1] || 'Command failed with unexpected output'
    return this.cleanSummaryLine(lastLine)
  }

  private extractRelevantFiles(lines: readonly string[]): readonly string[] {
    const files = new Set<string>()

    for (const line of lines) {
      const tokens = line.split(/[\s()[\],;:"']+/)
      for (const token of tokens) {
        if (!token.includes('.')) continue

        const cleanToken = token.replace(/^[./\\]+/, '').split(':')[0]
        if (!cleanToken) continue

        const ext = cleanToken.split('.').pop()?.toLowerCase()
        if (ext && COMMON_FILE_EXTENSIONS.has(ext)) {
          // Normalize separators
          const normalized = cleanToken.replace(/\\/g, '/')
          if (!normalized.includes('node_modules') && !normalized.includes('.git')) {
            files.add(normalized)
          }
        }
      }
    }

    return Array.from(files)
  }

  private cleanSummaryLine(line: string): string {
    const trimmed = line.trim()
    if (trimmed.length <= 120) {
      return trimmed
    }
    return `${trimmed.slice(0, 117)}...`
  }
}
