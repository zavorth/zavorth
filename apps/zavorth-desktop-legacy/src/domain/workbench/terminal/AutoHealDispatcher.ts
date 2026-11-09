import type { AutoHealPromptPayload, TerminalFailure } from './TerminalFailureTypes'

export class AutoHealDispatcher {
  public createAutoHealPayload(failure: TerminalFailure): AutoHealPromptPayload {
    const targetFile = this.resolvePrimaryTargetFile(failure.relevantFiles)
    const boundedOutput = this.limitOutput(failure.rawOutput, 40)

    const lines: string[] = [
      'Zavorth Auto-Heal: Resolve the following terminal failure.',
      '',
      `Failing Command: \`${failure.command || 'terminal process'}\``,
      `Error Category: ${failure.kind}`,
      `Error Summary: ${failure.errorSummary}`,
      targetFile ? `Suspected File: \`${targetFile}\`` : '',
      '',
      'Diagnostic Output:',
      '```',
      boundedOutput,
      '```',
      '',
      'Instructions:',
      '1. Analyze the root cause of the failure above.',
      targetFile
        ? `2. Apply surgical corrections to \`${targetFile}\` to resolve the error.`
        : '2. Identify the failing module and apply surgical corrections.',
      '3. Ensure full type integrity and zero regressions.'
    ].filter(Boolean)

    return {
      prompt: lines.join('\n'),
      failure,
      targetFile
    }
  }

  public resolvePrimaryTargetFile(relevantFiles: readonly string[]): string | null {
    if (!relevantFiles || relevantFiles.length === 0) {
      return null
    }

    // Prefer source files over test files if both exist, or test files if test failed
    const srcFile = relevantFiles.find(f => f.startsWith('src/') || f.includes('/src/'))
    if (srcFile) {
      return srcFile
    }

    return relevantFiles[0] || null
  }

  private limitOutput(output: string, maxLines = 40): string {
    const lines = output.split(/\r?\n/)
    if (lines.length <= maxLines) {
      return output
    }

    const head = lines.slice(0, 15).join('\n')
    const tail = lines.slice(-25).join('\n')
    return `${head}\n\n[... truncated intermediate lines ...]\n\n${tail}`
  }
}
