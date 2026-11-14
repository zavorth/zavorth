import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { PtcInterpreter } from '../../ptc/PtcInterpreter.js';
import { resolvePtcRuntimePorts } from '../../ptc/PtcRuntimePorts.js';
import type { PtcRunResult } from '../../ptc/PtcInterpreter.js';

export interface PtcRunCommandArgs {
  readonly script: string;
  readonly allowedTools?: readonly string[];
  readonly [key: string]: unknown;
}

export interface PtcRunCommandResultData {
  readonly run: PtcRunResult;
}

const interpreter = new PtcInterpreter();

/**
 * Tools that must never run inside a PTC batch: re-entering ptc.run would
 * create unbounded recursive batches under a single approval.
 */
const FORBIDDEN_INNER_TOOLS = new Set(['ptc_run', 'ptc.run']);

export function createPtcRunCommandDescriptor(): UniversalCommandDescriptor<PtcRunCommandArgs, PtcRunCommandResultData> {
  return {
    id: 'ptc.run',
    name: 'PTC Batch Execution',
    description:
      'Executes a declarative PTC (plan-then-call) script: one ordered batch of tool calls with optional references ' +
      'to earlier step results. Scripts are strict JSON ({ "version": "ptc.script/v1", "steps": [{ "id", "tool", "args" }] }); ' +
      'no code, loops or conditionals are interpreted.',
    toolName: 'ptc_run',
    slashAliases: ['/ptc'],
    group: 'general',
    riskLevel: 'sensitive_approval_required',
    requiresApproval: true,
    policyTags: ['ptc', 'batch-execution', 'meta-tool'],
    parameters: {
      type: 'object',
      properties: {
        script: {
          type: 'string',
          description:
            'The PTC script as JSON text: { "version": "ptc.script/v1", "steps": [{ "id": "s1", "tool": "tool_name", ' +
            '"args": { ... } }] }. Step args may embed { "$ref": "stepId" } to reuse a previous step result.',
        },
        allowedTools: {
          type: 'array',
          description: 'Optional allowlist of tool names this run may invoke; steps outside it fail fast.',
        },
      },
      required: ['script'],
    },
    async execute(
      args: PtcRunCommandArgs,
      context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<PtcRunCommandResultData>> {
      const scriptText = typeof args.script === 'string' ? args.script : '';
      if (!scriptText.trim()) {
        return {
          success: false,
          message: 'Missing PTC script. Provide the JSON script text in the "script" argument.',
          error: 'Missing PTC script argument.',
        };
      }

      let ports;
      try {
        ports = resolvePtcRuntimePorts();
      } catch (error) {
        return {
          success: false,
          message: 'PTC runtime is not available: the tool runtime has not booted in this process.',
          error: error instanceof Error ? error.message : String(error),
        };
      }
      const executor = async (toolName: string, toolArgs: Record<string, unknown>): Promise<string> => {
        if (FORBIDDEN_INNER_TOOLS.has(toolName)) {
          throw new Error('Nested ptc.run execution is not allowed.');
        }
        return ports.executor(toolName, toolArgs);
      };

      const run = await interpreter.run(scriptText, {
        executor,
        ...(Array.isArray(args.allowedTools) ? { allowedTools: args.allowedTools.map(String) } : {}),
        ...(ports.eventLog ? { eventLog: ports.eventLog } : {}),
        ...(context?.sessionId ? { sessionId: context.sessionId } : {}),
      });

      const firstError = run.steps.find((step) => !step.ok)?.error ?? run.error;
      return {
        success: run.ok,
        message: run.ok
          ? `PTC run ${run.runId} executed ${run.steps.length} step(s) successfully.`
          : `PTC run ${run.runId} stopped at step index ${run.stoppedAtStepIndex}: ${firstError ?? 'unknown failure'}`,
        data: { run },
        error: run.ok ? undefined : (firstError ?? 'PTC run failed.'),
      };
    },
  };
}
