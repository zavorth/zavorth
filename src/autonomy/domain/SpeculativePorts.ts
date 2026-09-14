export type SpeculativeValidationPolicy = {
  customValidator?: (command: string) => boolean;
  allowedPrefixes?: readonly string[];
  forbiddenShellChars?: readonly string[];
};

export type SpeculativeDryRunResult = {
  passed: boolean;
  error?: string;
};

/** Isolated command execution contract. Implementations own sandboxing and timeouts. */
export type SpeculativeSandboxRunnerPort = {
  runValidation(
    workspaceRoot: string,
    commands: readonly string[],
    timeoutMs: number,
    policy?: SpeculativeValidationPolicy,
  ): Promise<SpeculativeDryRunResult> | SpeculativeDryRunResult;
};

/** Single-occurrence patch application contract with line-ending normalization. */
export type SpeculativePatchRendererPort = {
  applyHunk(content: string, search: string, replace: string): string;
};
