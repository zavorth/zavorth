import { redactSecretValue } from '../../../../domain/security/SecretRedactionService.js';
import { resolvePolicyBundle } from '../../../../domain/governance/policy/policyBundle.js';
import type { CondensedOutput, ExecutionOutput, OutputCondenserOptions } from '../../../../domain/domain/memory/context/outputCondenserTypes.js';

const ERROR_LINE_PATTERNS: RegExp[] = [
  /\berror\b/i,
  /\bfailed?\b/i,
  /\bexception\b/i,
  /\btraceback\b/i,
  /^\s*at\s+\S+ \(.+:\d+:\d+\)/,
  /^\s*\^+\s*$/,
  /^\s*File ".+", line \d+/,
  /\bpanic\b/i,
  /\bassertionerror\b/i,
  /^(FAIL|Error|E\s|✕|×|not ok\b)/,
  /\bTS\d{4}\b/,
  /error TS\d+/i,
];

const NOISE_LINE_PATTERNS: RegExp[] = [
  /deprecat/i,
  /^npm warn\b/i,
  /^yarn warn\b/i,
  /^\s*\(node:\d+\)\s+\[?[A-Z_]*WARN/,
  /warning: in the working copy of/i,
  /LF will be replaced by CRLF/i,
  /^\s*Download(ing|ed)?\b.*\d+(\.\d+)?\s*(kb|mb|b)\b/i,
  /^\s*progress:?\s*\d+%/i,
];

function splitLines(value: string): string[] {
  return String(value ?? '').split(/\r?\n/);
}

function isNoise(line: string): boolean {
  return NOISE_LINE_PATTERNS.some((pattern) => pattern.test(line));
}

function isErrorLine(line: string): boolean {
  return ERROR_LINE_PATTERNS.some((pattern) => pattern.test(line));
}

function formatDuration(durationMs: number): string {
  return `${(durationMs / 1000).toFixed(1)}s`;
}

/**
 * Execution-output condenser. Success collapses to one line; failures keep
 * the error blocks with surrounding context and drop dependency noise.
 * Secrets are redacted before any truncation, so redaction can never be cut off.
 */
export class OutputCondenser {
  private readonly maxErrorLines: number;
  private readonly maxDetailChars: number;
  private readonly errorContextLines: number;

  constructor(options: OutputCondenserOptions = {}) {
    const bundle = resolvePolicyBundle().condenser;
    const errorLines = Number(options.maxErrorLines ?? bundle.maxErrorLines);
    this.maxErrorLines = Number.isFinite(errorLines) && errorLines > 0 ? Math.min(120, Math.floor(errorLines)) : 40;
    const detailChars = Number(options.maxDetailChars ?? bundle.maxDetailChars);
    this.maxDetailChars = Number.isFinite(detailChars) && detailChars > 0 ? Math.min(60000, Math.floor(detailChars)) : 8000;
    const contextLines = Number(options.errorContextLines ?? bundle.errorContextLines);
    this.errorContextLines = Number.isFinite(contextLines) && contextLines >= 0 ? Math.min(10, Math.floor(contextLines)) : 2;
  }

  public condense(input: ExecutionOutput): CondensedOutput {
    const charsBefore = input.stdout.length + input.stderr.length;
    const redactedStdout = redactSecretValue(input.stdout);
    const redactedStderr = redactSecretValue(input.stderr);
    if (this.succeeded(input)) {
      const summary = `Success: ${this.commandName(input.command)} passed in ${formatDuration(input.durationMs)}.`;
      return { summary, detail: '', exitCode: input.exitCode, charsBefore, charsAfter: summary.length };
    }
    const detail = this.extractFailureDetail(redactedStdout, redactedStderr);
    const summary = this.buildFailureSummary(input, detail);
    return { summary, detail, exitCode: input.exitCode, charsBefore, charsAfter: summary.length + detail.length };
  }

  private succeeded(input: ExecutionOutput): boolean {
    return input.timedOut !== true && (input.exitCode === 0 || input.exitCode === null);
  }

  private commandName(command: string): string {
    const name = String(command || '').trim().split(/\s+/)[0] || 'command';
    return name.length > 120 ? `${name.slice(0, 120)}…` : name;
  }

  private buildFailureSummary(input: ExecutionOutput, detail: string): string {
    const firstError = splitLines(detail).find((line) => line.trim()) || 'no error block captured';
    const reason = input.timedOut === true ? 'timed out' : `failed with exit code ${String(input.exitCode)}`;
    return `Failure: ${this.commandName(input.command)} ${reason} in ${formatDuration(input.durationMs)}. First error: ${firstError.trim().slice(0, 300)}.`;
  }

  private extractFailureDetail(stdout: string, stderr: string): string {
    const lines = [...splitLines(stderr), ...splitLines(stdout)];
    const kept = new Set<number>();
    for (let index = 0; index < lines.length; index += 1) {
      if (!isErrorLine(lines[index]) || isNoise(lines[index])) continue;
      for (let offset = -this.errorContextLines; offset <= this.errorContextLines; offset += 1) {
        const at = index + offset;
        if (at >= 0 && at < lines.length && !isNoise(lines[at])) kept.add(at);
      }
      if (kept.size >= this.maxErrorLines) break;
    }
    const detail = Array.from(kept).sort((left, right) => left - right).map((index) => lines[index]).join('\n');
    const trimmed = detail || lines.filter((line) => line.trim() && !isNoise(line)).slice(-this.maxErrorLines).join('\n');
    return trimmed.length > this.maxDetailChars ? `${trimmed.slice(0, this.maxDetailChars)}\n…[truncated]` : trimmed;
  }
}
