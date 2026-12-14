import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { IExecutionEnvironment } from '../../domain/ports/IExecutionEnvironment.js';
import { LocalExecutionEnvironment } from '../environment/LocalExecutionEnvironment.js';
import { truncateAndSpillToolOutput } from './ToolOutputSpillService.js';

export type ExecuteCodeLanguage = 'javascript' | 'python';

export interface SandboxedExecuteCodeDeps {
  readonly environment?: IExecutionEnvironment;
  readonly maxTimeoutMs?: number;
  readonly maxOutputBytes?: number;
  readonly spillDir?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ALLOWED_TIMEOUT_MS = 60_000;

/**
 * Sandboxed script execution tool (`execute_code`) routed strictly through
 * `IExecutionEnvironment.process.execArgv` (never `shell: true`, never host
 * `eval()`). Large outputs are sanitized and spilled via `ToolOutputSpillService`.
 */
export class SandboxedExecuteCodeTool extends BaseTool {
  public readonly name = 'execute_code';
  public readonly description =
    'Execute a short self-contained JavaScript (Node) or Python script inside the contained execution environment for deterministic data transformation or calculation.';
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      language: {
        type: 'string',
        enum: ['javascript', 'python'],
        description: 'Runtime language for the script.',
      },
      code: {
        type: 'string',
        description: 'Self-contained source code to execute.',
      },
      timeoutMs: {
        type: 'integer',
        description: 'Optional execution timeout in milliseconds (default 15000, max 60000).',
      },
    },
    required: ['language', 'code'],
  };

  private readonly environment: IExecutionEnvironment;
  private readonly maxTimeoutMs: number;
  private readonly maxOutputBytes: number;
  private readonly spillDir?: string;

  constructor(deps: SandboxedExecuteCodeDeps = {}) {
    super();
    this.environment = deps.environment ?? new LocalExecutionEnvironment(process.cwd());
    this.maxTimeoutMs = Math.min(deps.maxTimeoutMs ?? MAX_ALLOWED_TIMEOUT_MS, MAX_ALLOWED_TIMEOUT_MS);
    this.maxOutputBytes = deps.maxOutputBytes ?? 32_000;
    this.spillDir = deps.spillDir;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const language = args.language === 'javascript' || args.language === 'python' ? args.language : null;
    const code = typeof args.code === 'string' ? args.code : '';

    if (!language) {
      return JSON.stringify({
        ok: false,
        error: 'Unsupported language. Expected "javascript" or "python".',
      });
    }
    if (!code.trim()) {
      return JSON.stringify({
        ok: false,
        error: 'Code payload must be a non-empty string.',
      });
    }

    const requestedTimeout =
      typeof args.timeoutMs === 'number' && Number.isFinite(args.timeoutMs)
        ? Math.max(500, Math.min(args.timeoutMs, this.maxTimeoutMs))
        : Math.min(DEFAULT_TIMEOUT_MS, this.maxTimeoutMs);

    const ext = language === 'javascript' ? '.mjs' : '.py';
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-exec-'));
    const scriptPath = path.join(tempDir, `snippet-${randomUUID().slice(0, 8)}${ext}`);

    try {
      await fs.writeFile(scriptPath, code, { encoding: 'utf8', mode: 0o600 });

      const command = language === 'javascript' ? process.execPath : 'python';
      const result = await this.environment.process.execArgv({
        command,
        args: [scriptPath],
        timeoutMs: requestedTimeout,
      });

      const stdoutSpill = truncateAndSpillToolOutput(result.stdout, {
        maxBytes: this.maxOutputBytes,
        spillDir: this.spillDir,
      });
      const stderrSpill = truncateAndSpillToolOutput(result.stderr, {
        maxBytes: Math.min(this.maxOutputBytes, 8_000),
        spillDir: this.spillDir,
      });

      return JSON.stringify({
        ok: result.exitCode === 0,
        language,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
        stdout: stdoutSpill.content,
        stderr: stderrSpill.content,
        ...(stdoutSpill.spillPath ? { stdout_spill_path: stdoutSpill.spillPath } : {}),
        ...(stderrSpill.spillPath ? { stderr_spill_path: stderrSpill.spillPath } : {}),
      });
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {
        // Best-effort cleanup of ephemeral snippet directory.
      });
    }
  }
}
