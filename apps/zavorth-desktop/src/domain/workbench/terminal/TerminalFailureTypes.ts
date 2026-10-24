export type TerminalFailureKind =
  | 'test-failure'
  | 'syntax-error'
  | 'runtime-exception'
  | 'build-error'
  | 'command-not-found'
  | 'generic'

export interface TerminalFailure {
  readonly id: string
  readonly command: string
  readonly exitCode?: number
  readonly rawOutput: string
  readonly errorSummary: string
  readonly relevantFiles: readonly string[]
  readonly timestamp: number
  readonly kind: TerminalFailureKind
}

export interface AutoHealPromptPayload {
  readonly prompt: string
  readonly failure: TerminalFailure
  readonly targetFile: string | null
}
