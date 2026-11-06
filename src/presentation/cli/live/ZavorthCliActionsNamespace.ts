import { ZavorthActionGateway } from '../../../domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import type { ZavorthActionOperation } from '../../../domain/execution/infrastructure/actions/ZavorthActionContracts.js';
import { ZavorthCapabilityLifecycleService } from '../../../domain/ecosystem/application/ZavorthCapabilityLifecycleService.js';
import { ZavorthCapabilityUsageSignalsService } from '../../../domain/ecosystem/application/ZavorthCapabilityUsageSignalsService.js';
import type {
  ZavorthCapabilityUsageEventKind,
  ZavorthCapabilityUsageSurface,
} from '../../../contracts/capability/ZavorthCapabilityUsageSignalsContract.js';
import {
  firstArg,
  readFlag,
  readFlags,
  readNumberFlag,
  render,
} from '../ZavorthCliSharedHelpers.js';
import { firstUsageActionPosition } from '../ZavorthCliHostNamespace.js';
import { logger } from '../../../logger.js';

type JsonObject = Record<string, unknown>;

export function resolveCliActionOperation(value: string): ZavorthActionOperation {
  switch (value) {
    case 'lookup':
    case 'search':
      return 'action.schema.lookup';
    case 'status':
      return 'action.status';
    case 'preview':
      return 'action.preview';
    case 'apply':
      return 'action.apply';
    case 'receipts':
      return 'action.receipts';
    default:
      return 'action.schema.lookup';
  }
}

export function parseCliActionArgs(value: string): Record<string, unknown> {
  const textValue = String(value || '').trim();
  if (!textValue) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(textValue);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch (error: unknown) {
    logger.warn('[Zavorth Cli Live Namespaces] JSON parse failed', error);
    return { query: textValue };
  }
}

export async function runActions(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const gateway = new ZavorthActionGateway({ root });
  const subcommand = firstArg(args, 'lookup');
  if (['lifecycle', 'promote', 'archive'].includes(subcommand)) {
    const service = new ZavorthCapabilityLifecycleService({
      projectRoot: root,
      env: process.env,
    });
    const input = {
      actionIds: readFlags(args, 'action').concat(readFlags(args, 'action-id')),
      apply: args.includes('--apply'),
      actor: readFlag(args, 'actor') || 'operator',
      approvalId: readFlag(args, 'approval-id') || null,
    };
    const snapshot = input.apply ? service.apply(input) : service.snapshot(input);
    return render(args, 'Zavorth capability lifecycle', service.renderText(snapshot).split('\n'), snapshot as unknown as JsonObject);
  }
  if (['usage', 'signals', 'adoption', 'performance'].includes(subcommand)) {
    const service = new ZavorthCapabilityUsageSignalsService({
      projectRoot: root,
      env: process.env,
    });
    const snapshot = args.includes('--record')
      ? service.record({
        actionId: readFlag(args, 'action') || readFlag(args, 'action-id') || firstUsageActionPosition(args),
        capabilityId: readFlag(args, 'capability') || undefined,
        title: readFlag(args, 'title') || undefined,
        kind: (readFlag(args, 'event') || readFlag(args, 'kind') || 'shown') as ZavorthCapabilityUsageEventKind,
        surface: (readFlag(args, 'surface') || 'cli') as ZavorthCapabilityUsageSurface,
        actor: readFlag(args, 'actor') || 'operator',
        status: (readFlag(args, 'status') || 'ok') as 'ok' | 'attention' | 'blocked',
        durationMs: readNumberFlag(args, 'duration-ms'),
        receiptId: readFlag(args, 'receipt') || undefined,
        metadata: readFlag(args, 'title') ? { title: readFlag(args, 'title') } : {},
      })
      : service.snapshot();
    return render(args, 'Zavorth capability usage', service.renderText(snapshot).split('\n'), snapshot as unknown as JsonObject);
  }
  if (subcommand === 'list') {
    const actions = gateway.listActions().map((action) => ({
      id: action.id,
      title: action.title,
      risk: action.risk,
      requiresPreview: action.requiresPreview,
      requiresApproval: action.requiresApproval,
      domains: action.domains,
    }));
    return render(args, 'Zavorth actions', actions.map((action) => `${action.id} | ${action.risk} | ${action.title}`), { actions });
  }

  if (subcommand === 'receipts') {
    const result = await gateway.run({
      operation: 'action.receipts',
      actionId: readFlag(args, 'id') || args[1] || null,
      sourceSurface: 'cli:actions',
      actorId: 'operator',
    });
    return render(args, 'Zavorth action receipts', result.lines, result);
  }

  const operation = resolveCliActionOperation(subcommand);
  const actionId = readFlag(args, 'id') || readFlag(args, 'action') || (operation === 'action.schema.lookup' ? '' : args[1] || '');
  const query = readFlag(args, 'query') || (operation === 'action.schema.lookup' ? args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') : '');
  const argsJson = readFlag(args, 'args-json') || readFlag(args, 'args') || '{}';
  const actionArgs = parseCliActionArgs(argsJson);
  const result = await gateway.run({
    operation,
    actionId: actionId || null,
    query: query || null,
    domain: readFlag(args, 'domain') || null,
    args: actionArgs,
    approvalId: readFlag(args, 'approval-id') || null,
    trustedOperatorConfirmation: args.includes('--apply') || args.includes('--yes'),
    sourceSurface: 'cli:actions',
    actorId: 'operator',
  });
  return render(args, 'Zavorth actions', result.lines, result);
}
