import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import { PtcInterpreter } from '../../ptc/PtcInterpreter.js';
import {
  resolveEffectivePtcAllowedTools,
  resolvePtcRuntimePorts,
  type PtcExecutionContext,
} from '../../ptc/PtcRuntimePorts.js';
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
      'Executes a strict declarative PTC (plan-then-call) script. Version 1 is an ordered tool batch with ' +
      '"$ref" result passing; version 2 adds "set", bounded "repeat", "map" and data-only "when" conditions. ' +
      'Both versions are strict JSON with no eval, free-form expressions or arithmetic.',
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
            'The PTC script as strict JSON text. Use { "version": "ptc.script/v1", "steps": [{ "id", "tool", "args" }] } ' +
            'or { "version": "ptc.script/v2", "steps": [...] }. V2 operations are tool, set, repeat and map; values may ' +
            'use explicit { "$ref": "nodeId" } or { "$var": "name" } markers, and conditions use only eq/ne/contains/in/and/or/not.',
        },
        allowedTools: {
          type: 'array',
          description: 'Optional allowlist of tool names this run may invoke; every expanded attempt outside it fails fast.',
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
      const rawMeta = (context?.metadata ?? {}) as Record<string, unknown>;
      const personaAllowedTools = Array.isArray(rawMeta.personaAllowedTools)
        ? rawMeta.personaAllowedTools.map(String)
        : undefined;
      const ptcContext: PtcExecutionContext = {
        sessionId: context?.sessionId ?? null,
        actorId: context?.userId ?? null,
        workspace: typeof rawMeta.workspace === 'string' ? rawMeta.workspace : null,
        sourceTrust: rawMeta.sourceTrust === 'untrusted-content' ? 'untrusted-content' : 'trusted-user',
        executionMode: typeof rawMeta.executionMode === 'string' ? rawMeta.executionMode : null,
        personaAllowedTools,
      };
      const effectiveAllowedTools = resolveEffectivePtcAllowedTools(
        Array.isArray(args.allowedTools) ? args.allowedTools.map(String) : undefined,
        personaAllowedTools,
      );

      const executor = async (toolName: string, toolArgs: Record<string, unknown>): Promise<string> => {
        if (FORBIDDEN_INNER_TOOLS.has(toolName)) {
          throw new Error('Nested ptc.run execution is not allowed.');
        }
        return ports.executor(toolName, toolArgs, ptcContext);
      };

      const run = await interpreter.run(scriptText, {
        executor,
        ...(effectiveAllowedTools ? { allowedTools: effectiveAllowedTools } : {}),
        ...(ports.eventLog ? { eventLog: ports.eventLog } : {}),
        ...(context?.sessionId ? { sessionId: context.sessionId } : {}),
      });

      const firstError = run.steps.find((step) => !step.ok)?.error ?? run.error;
      return {
        success: run.ok,
        message: run.ok
          ? `PTC run ${run.runId} executed ${run.steps.length} tool attempt(s) successfully.`
          : `PTC run ${run.runId} stopped at position ${run.stoppedAtStepIndex}: ${firstError ?? 'unknown failure'}`,
        data: { run },
        error: run.ok ? undefined : (firstError ?? 'PTC run failed.'),
      };
    },
  };
}
