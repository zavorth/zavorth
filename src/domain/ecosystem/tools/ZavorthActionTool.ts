import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  type ZavorthActionOperation,
  ZavorthActionGateway,
} from '../../execution/infrastructure/actions/ZavorthActionGateway.js';
import type { GoalLoopLlmRuntime } from '../../../../src/domain/execution/application/services/GoalLoopService.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

const OPERATIONS: ZavorthActionOperation[] = [
  'action.schema.lookup',
  'action.status',
  'action.preview',
  'action.apply',
  'action.receipts',
];

function parseArgsJson(value: unknown): Record<string, unknown> {
  if (!value) {
    return {};
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  const text = String(value || '').trim();
  if (!text) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch (error: unknown) {
    throw new Error('argsJson must be a valid JSON object string, e.g. {"key": "value"} or "{}".');
  }
}

function normalizeOperation(value: unknown): ZavorthActionOperation {
  const operation = String(value || '').trim() as ZavorthActionOperation;
  if (OPERATIONS.includes(operation)) {
    return operation;
  }
  // Structural self-correction payload: name the received value, the exact
  // enum of valid operations and the required re-issue shape.
  throw new Error(
    `Unknown Zavorth action operation: ${JSON.stringify(String(value ?? '<missing>'))}. ` +
    `Valid operations (enum): ${OPERATIONS.map((op) => JSON.stringify(op)).join(', ')}. ` +
    'Re-issue the tool call with "operation" set to exactly one of these enum values.',
  );
}

export class ZavorthActionTool extends BaseTool {
  constructor(private readonly runtime: { llmRuntime?: GoalLoopLlmRuntime | null } = {}) {
    super();
  }

  public readonly name = 'zavorth_action';
  public readonly description = [
    'Lookup, preview, apply, status and receipts for first-class Zavorth operational actions.',
    'Use action.schema.lookup first for natural requests. Use action.preview before mutation.',
    'Use action.apply only when the operator provided approval; otherwise the gateway returns approval_required.',
    'Do not invent slash commands or shell commands when a Zavorth action exists.',
  ].join(' ');

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'action-harness',
      // Read-only at the EXPOSURE level: lookup/status/preview/receipts are
      // reads, and the canonical gateway itself gates every apply behind
      // approval + the mutation plane. The perennial arsenal order forbids
      // any heuristic hiding this gateway from the model, so the trust
      // declaration must not exceed the honest read_only floor.
      requiredTrustLevel: 'read_only',
      tags: ['action', 'harness', 'gateway'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      operation: {
        type: 'string',
        enum: OPERATIONS,
        description: 'Action gateway operation to run.',
      },
      actionId: {
        type: 'string',
        description: 'Known action id, for example skills.governance.set. Optional for lookup.',
      },
      query: {
        type: 'string',
        description: 'Natural language user intent or legacy command text used for lookup/inference.',
      },
      domain: {
        type: 'string',
        description: 'Optional domain hint, for example skills, providers, home, memory, channels, sandbox or resident.',
      },
      argsJson: {
        type: 'string',
        description: 'JSON object string with action arguments. Secrets are redacted in receipts.',
      },
      approvalId: {
        type: 'string',
        description: 'Approval id supplied by the operator when applying a mutation.',
      },
      root: {
        type: 'string',
        description: 'Optional Zavorth project root. Defaults to current runtime root.',
      },
    },
    required: ['operation'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const operation = normalizeOperation(args.operation);
    const gateway = new ZavorthActionGateway({
      root: String(args.root || process.cwd()),
      llmRuntime: this.runtime.llmRuntime || null,
    });
    const result = await gateway.run({
      operation,
      actionId: String(args.actionId || '').trim() || null,
      query: String(args.query || '').trim() || null,
      domain: String(args.domain || '').trim() || null,
      args: parseArgsJson(args.argsJson),
      approvalId: String(args.approvalId || '').trim() || null,
      actorId: 'llm',
      sourceSurface: 'llm-tool',
      trustedOperatorConfirmation: false,
    });
    return JSON.stringify(result, null, 2);
  }
}
