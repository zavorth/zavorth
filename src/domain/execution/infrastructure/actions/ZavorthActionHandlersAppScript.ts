import { AppScriptExecutionService } from '../../../../domain/execution/execution/AppScriptExecutionService.js';
import { DEFAULT_POSTURES, type RiskPolicyCategoryId } from '../../../../domain/security/RiskPolicyEngine.js';
import { PlaywrightActionTool } from '../../../../domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

function riskCategory(value: unknown): RiskPolicyCategoryId | null {
  if (typeof value !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(DEFAULT_POSTURES, value)
    ? value as RiskPolicyCategoryId
    : null;
}

/**
 * Generic app-script action. The adapter id is explicit: the model/user
 * selects the capability instead of Zavorth guessing an application.
 */
export async function appScriptExecutionHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const executable = String(input.args.executable || '').trim();
  const requestedAdapterId = String(input.args.adapterId || '').trim();
  const script = String(input.args.script || '').trim();
  if ((!requestedAdapterId && !executable) || !script) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: 'App script requires an explicit adapterId and script.',
      lines: ['Choose a registered capability adapter and provide its script payload.'],
    });
  }

  const service = new AppScriptExecutionService(undefined, { projectRoot: input.root });
  const browserTool = new PlaywrightActionTool();
  service.registerBrowserAdapter({
    execute: (args, context) => browserTool.execute(args as never, context as never),
  });
  const adapterId = executable
    ? service.registerCommandAdapter({ executable, language: String(input.args.language || 'shell') }).id
    : requestedAdapterId;
  const request = {
    adapterId,
    script,
    args: Array.isArray(input.args.args) ? input.args.args.map(String) : [],
    cwd: input.args.cwd ? String(input.args.cwd) : null,
    target: input.args.target ? String(input.args.target) : null,
    dryRun: input.operation !== 'action.apply',
    approved: input.trustedOperatorConfirmation === true || Boolean(input.approvalId),
    timeoutMs: Number(input.args.timeoutMs) || 60_000,
    sourceSurface: input.sourceSurface || null,
    actorId: input.actorId || null,
    riskCategory: riskCategory(input.args.riskCategory),
    approvalId: input.approvalId || null,
    authorizationDigest: typeof input.args.authorizationDigest === 'string' ? input.args.authorizationDigest : null,
  };
  const execution = await service.run(request);
  return result({
    ok: execution.ok,
    actionId: input.actionId,
    operation: input.operation,
    status: execution.status === 'executed'
      ? 'applied'
      : execution.status === 'failed'
        ? 'blocked'
        : execution.status,
    summary: execution.summary,
    lines: [
      `Adapter: ${execution.adapterId}`,
      `Execution: ${execution.executionId}`,
      `Live execution: ${execution.receipt.liveExecution ? 'yes' : 'no'}`,
      execution.stdout ? `stdout: ${execution.stdout}` : '',
      execution.stderr ? `stderr: ${execution.stderr}` : '',
    ].filter(Boolean),
    data: { execution },
    receipt: {
      id: execution.receipt.id,
      actionId: input.actionId,
      operation: input.operation,
      status: execution.status === 'executed' ? 'applied' : execution.status === 'approval_required' ? 'approval_required' : execution.status === 'blocked' ? 'blocked' : 'previewed',
      createdAt: execution.receipt.createdAt,
      sourceSurface: execution.receipt.sourceSurface,
      actorId: execution.receipt.actorId,
      summary: execution.summary,
      data: { executionId: execution.executionId, liveExecution: execution.receipt.liveExecution },
    },
  });
}
