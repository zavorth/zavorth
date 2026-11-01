/**
 * ExecRequest — one-shot command execution inside a container handle.
 */
export interface ExecRequest {
  readonly command: string;
  readonly args?: readonly string[];
  readonly env?: Record<string, string>;
  readonly timeoutMs?: number;
  readonly workingDir?: string;
  readonly language?: 'javascript' | 'python' | 'shell';
}
