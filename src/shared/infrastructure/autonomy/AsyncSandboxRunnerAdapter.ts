import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  SpeculativeDryRunResult,
  SpeculativeSandboxRunnerPort,
  SpeculativeValidationPolicy,
} from '../../../domain/execution/autonomy/domain/SpeculativePorts.js';
import { isCommandAllowedByPolicy } from '../../../domain/execution/autonomy/domain/commandPolicy.js';
import { asErrorLike } from '../../../utils/errorLike.js';

const execFileAsync = promisify(execFile);

const DEFAULT_MAX_BUFFER_BYTES = 1024 * 1024;

function stripSurroundingQuotes(token: string): string {
  if (token.length >= 2) {
    const first = token[0];
    const last = token[token.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return token.substring(1, token.length - 1);
    }
  }
  return token;
}

function firstToken(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) return '';
  const quote = trimmed[0];
  if (quote === '"' || quote === "'") {
    const closing = trimmed.indexOf(quote, 1);
    if (closing === -1) return trimmed;
    return trimmed.substring(0, closing + 1);
  }
  const space = trimmed.indexOf(' ');
  return space === -1 ? trimmed : trimmed.substring(0, space);
}

function splitArguments(command: string): string[] {
  const trimmed = command.trim();
  const rest = trimmed.substring(firstToken(trimmed).length).trim();
  const args: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (let i = 0; i < rest.length; i++) {
    const char = rest[i];
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ' ' || char === '\t') {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }
  if (current) {
    args.push(current);
  }
  return args;
}

/**
 * Async validation runner behind the domain sandbox port.
 * Never uses a shell. Rejects policy violations without spawning a process.
 */
export class AsyncSandboxRunnerAdapter implements SpeculativeSandboxRunnerPort {
  public isAllowed(command: string, policy?: SpeculativeValidationPolicy): boolean {
    return isCommandAllowedByPolicy(command, {
      customValidator: policy?.customValidator,
      allowedPrefixes: policy?.allowedPrefixes ?? [],
      forbiddenShellChars: policy?.forbiddenShellChars ?? ['&', ';', '|', '>', '<', '`', '$'],
    });
  }

  public async runValidation(
    workspaceRoot: string,
    commands: readonly string[],
    timeoutMs: number,
    policy?: SpeculativeValidationPolicy,
  ): Promise<SpeculativeDryRunResult> {
    for (const command of commands) {
      if (!this.isAllowed(command, policy)) {
        return {
          passed: false,
          error: `Validation command '${command}' rejected: command does not conform to safe validation allowlist or contains shell metacharacters.`,
        };
      }
      const head = stripSurroundingQuotes(firstToken(command));
      const args = splitArguments(command);
      try {
        await execFileAsync(head, args, {
          cwd: workspaceRoot,
          timeout: timeoutMs,
          windowsHide: true,
          maxBuffer: DEFAULT_MAX_BUFFER_BYTES,
        });
      } catch (err: unknown) {
        return { passed: false, error: `Validation command '${command}' failed: ${asErrorLike(err).message}` };
      }
    }
    return { passed: true };
  }
}
