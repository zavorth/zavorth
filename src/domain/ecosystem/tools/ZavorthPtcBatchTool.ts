import { randomUUID } from 'node:crypto';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { PtcToolExecutor } from '../../../domain/execution/infrastructure/ptc/PtcContracts.js';
import { PtcV2Interpreter } from '../../../domain/execution/infrastructure/ptc/PtcV2Interpreter.js';
import {
  DEFAULT_PTC_V2_LIMITS,
  parsePtcV2Script,
} from '../../../domain/execution/infrastructure/ptc/PtcV2ScriptParser.js';
import { resolvePtcRuntimePorts } from '../../../domain/execution/infrastructure/ptc/PtcRuntimePorts.js';

/**
 * Governed agent tool that executes declarative PTC v2 multi-tool scripts
 * (`tool`, `set`, `repeat`, `map`, `$ref`, `$var`, data-only `when` guards)
 * in a single round-trip using Zavorth's bound `PtcV2Interpreter` runtime.
 */
export class ZavorthPtcBatchTool extends BaseTool {
  public readonly name = 'zavorth_ptc_run';

  public readonly description =
    'Executes a declarative PTC v2 multi-step tool batch (loops, variables, $ref chaining, and conditional guards) in a single sandboxed round-trip without extra LLM turns.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      script: {
        type: 'object',
        description: 'Declarative PTC v2 script payload matching ptc.script/v2.',
      },
      allowedTools: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional allowlist restricting which tools the script may invoke.',
      },
      runId: {
        type: 'string',
        description: 'Optional correlation run identifier.',
      },
    },
    required: ['script'],
  };

  private readonly executorOverride?: PtcToolExecutor;
  private readonly interpreter = new PtcV2Interpreter();

  constructor(executorOverride?: PtcToolExecutor) {
    super();
    this.executorOverride = executorOverride;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const scriptText =
      typeof args.script === 'string'
        ? args.script
        : args.script && typeof args.script === 'object'
          ? JSON.stringify(args.script)
          : '';
    const parsed = parsePtcV2Script(scriptText);
    if (!parsed.ok) {
      return JSON.stringify({
        ok: false,
        error: `Invalid PTC v2 script: ${parsed.error}`,
      });
    }

    const executor = this.executorOverride ?? resolvePtcRuntimePorts().executor;
    const allowedTools = Array.isArray(args.allowedTools)
      ? args.allowedTools
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
      : undefined;

    const runId =
      typeof args.runId === 'string' && args.runId.trim().length > 0
        ? args.runId.trim()
        : `ptc_${randomUUID()}`;

    const result = await this.interpreter.run(parsed.script, {
      executor,
      allowedTools,
      limits: DEFAULT_PTC_V2_LIMITS,
      runId,
    });

    return JSON.stringify(result);
  }
}
