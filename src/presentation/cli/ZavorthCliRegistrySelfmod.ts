import path from 'path';
import type { ZavorthCliFlags, ZavorthCliRuntime, CliExecutionResult, CliWriter } from './ZavorthCliContract.js';
import {
  SelfModificationCommandService,
  type SelfmodCentralApprovalPort,
} from '../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { PermissionService } from '../../../src/domain/security/application/services/PermissionService.js';
import { envString } from '@zavorth/config/runtimeEnv';

/** Command-surface slice the handler needs (structural, mock-friendly). */
type SelfmodCliCommandService = Pick<
  SelfModificationCommandService,
  'createPreview' | 'createGoalPreview' | 'applyPreview' | 'rollbackChangeSet'
>;

/** Composition seam for tests and harnesses; production callers omit it. */
export type ZavorthCliSelfmodOverrides = {
  /** Precomposed selfmod command service. When absent the handler composes the real one. */
  service?: SelfmodCliCommandService;
};

type RegistryCommandParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  args: string;
  writer: CliWriter;
  selfmodOverrides?: ZavorthCliSelfmodOverrides;
};

type ParsedSelfmodArgs =
  | { action: 'preview'; filePath: string; instruction: string }
  | { action: 'goal'; goal: string }
  | { action: 'apply'; previewId: string; yes: boolean }
  | { action: 'rollback'; changeId: string; yes: boolean }
  | { action: 'history'; last: number };

const USAGE = [
  'Usage:',
  '  zavorth selfmod preview --file <relativePath> --instruction "<text>"',
  '  zavorth selfmod preview --goal "<objective>"',
  '  zavorth selfmod apply <previewId> [--yes]',
  '  zavorth selfmod rollback <changeId> [--yes]',
  '  zavorth selfmod history [--last <n>]',
  '',
  'Notes: previews never write to the real workspace. Apply and rollback run only under an approved',
  'central permission: without --yes the command reports the pending permission_id (approve it via',
  '/approve <permission_id> on any surface, then run it again); with --yes the local operator approves',
  'it directly. Core paths (src/**) are fail-closed from the CLI — use an approved surface for core changes.',
].join('\n');

/**
 * Composes the central approval registry for the standalone CLI.
 *
 * The default PermissionRepository resolves to the shared product database
 * (config.dbPath under ZAVORTH_HOME), so this is the SAME registry the other
 * surfaces use: an approval collected anywhere releases the CLI mutation, and
 * a --yes decision taken here is visible everywhere. The registry only touches
 * the database lazily on the first request, so composing it stays cheap.
 *
 * `findLatestRequest` is bridged over the public list API because the real
 * PermissionService does not expose it yet: without the bridge, an approval
 * decided on another surface (/approve) would be invisible to the CLI gate,
 * which would then open a duplicate pending request instead of releasing the
 * mutation. Lookups run fail-closed inside the gate on any registry error.
 */
export function composeSelfmodCentralApprovalPort(): SelfmodCentralApprovalPort {
  const permissionService = new PermissionService();
  return {
    createRequest: (input) => permissionService.createRequest(input),
    getRequest: (permissionId) => permissionService.getRequest(permissionId),
    approveRequest: (permissionId, decidedBy, patch) =>
      permissionService.approveRequest(permissionId, decidedBy, patch),
    findLatestRequest: async (input) => {
      const recent = await permissionService.listRequests('all', 100);
      const latest = recent.find(
        (request) =>
          request.executor === input.executor &&
          request.kind === input.kind &&
          (request.requested_value || null) === (input.requested_value || null),
      );
      return latest ?? undefined;
    },
  };
}

export async function handleZavorthCliRegistrySelfmodCommand(
  params: RegistryCommandParams,
): Promise<CliExecutionResult | null> {
  const { effectiveFlags, commandName, args, writer } = params;
  if (commandName !== 'selfmod') {
    return null;
  }

  const parsed = parseSelfmodArgs(args);
  if (!parsed) {
    writer.line(USAGE);
    return { ok: false, handled: true, output: [USAGE], error: 'invalid usage' };
  }

  const service = params.selfmodOverrides?.service
    ?? new SelfModificationCommandService({
      projectRoot: process.cwd(),
      permissionService: composeSelfmodCentralApprovalPort(),
    });

  if (parsed.action === 'history') {
    return runHistory(service, parsed.last, effectiveFlags, writer);
  }

  if (parsed.action === 'preview') {
    // Fail-closed path policy: the CLI never asserts owner/build trust.
    const result = await service.createPreview(
      parsed.filePath,
      parsed.instruction,
      flagUser(effectiveFlags),
      {},
      { surface: 'cli' },
    );
    return emit(writer, effectiveFlags, result, result.success);
  }

  if (parsed.action === 'goal') {
    const result = await service.createGoalPreview(
      parsed.goal,
      flagUser(effectiveFlags),
      {},
      { surface: 'cli' },
    );
    return emit(writer, effectiveFlags, result, result.success);
  }

  if (parsed.action === 'apply') {
    const user = flagUser(effectiveFlags);
    // --yes is the local operator's explicit approve decision: the gate resolves
    // the central request before mutating and the journal records everything.
    // Without it the CLI never forces execution; the gate answers with the
    // pending permission_id so the operator can release it via /approve.
    const result = parsed.yes
      ? await service.applyPreview(parsed.previewId, user, { surface: 'cli' }, { approvedBy: user })
      : await service.applyPreview(parsed.previewId, user, { surface: 'cli' });
    return emit(writer, effectiveFlags, result, result.success);
  }

  const user = flagUser(effectiveFlags);
  const result = parsed.yes
    ? await service.rollbackChangeSet(parsed.changeId, user, {}, { surface: 'cli' }, { approvedBy: user })
    : await service.rollbackChangeSet(parsed.changeId, user, {}, { surface: 'cli' });
  return emit(writer, effectiveFlags, result, result.success);
}

function flagUser(flags: ZavorthCliFlags): string {
  return flags.userId || `cli:${process.env.USERNAME || process.env.USER || 'local'}`;
}

async function runHistory(
  _service: SelfmodCliCommandService,
  last: number,
  flags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const fs = await import('fs');
  const historyDir = path.join(process.cwd(), 'data', 'runtime', 'selfmod-history');
  const files = fs.existsSync(historyDir)
    ? fs.readdirSync(historyDir).filter((name) => name.endsWith('.json')).sort().slice(-last)
    : [];
  const receipts = files.map((name) => {
    const raw = fs.readFileSync(path.join(historyDir, name), 'utf8');
    return JSON.parse(raw) as Record<string, unknown>;
  });
  const body = flags.json
    ? JSON.stringify({ count: receipts.length, receipts }, null, 2)
    : formatHistory(receipts);
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

function formatHistory(receipts: Array<Record<string, unknown>>): string {
  if (!receipts.length) {
    return 'No selfmod changes recorded yet.';
  }
  const lines = receipts.map((receipt) => {
    const ts = receipt.appliedAt || receipt.createdAt || 'unknown-time';
    const changeId = receipt.changeId || receipt.id || 'unknown-id';
    const summary = receipt.summary || receipt.objective || '';
    return `- ${ts} ${changeId} ${summary}`;
  });
  return ['Selfmod history:', ...lines].join('\n');
}

function emit(
  writer: CliWriter,
  flags: ZavorthCliFlags,
  result: { success?: boolean } & Record<string, unknown>,
  success: boolean,
): CliExecutionResult {
  const body = flags.json
    ? JSON.stringify(result, null, 2)
    : formatSelfmodResult(result);
  writer.line(body);
  return { ok: success, handled: true, output: [body], error: success ? null : String(result.summary || 'selfmod failed') };
}

function formatSelfmodResult(result: Record<string, unknown>): string {
  const lines: string[] = [];
  lines.push(result.success ? 'selfmod: ok' : 'selfmod: failed');
  if (result.previewId) lines.push(`previewId: ${result.previewId}`);
  if (result.changeId) lines.push(`changeId: ${result.changeId}`);
  if (result.approvalId) lines.push(`approvalId: ${result.approvalId}`);
  if (result.relativePath) lines.push(`file: ${result.relativePath}`);
  if (Array.isArray(result.relativePaths) && result.relativePaths.length) {
    lines.push(`files: ${(result.relativePaths as string[]).join(', ')}`);
  }
  if (result.summary) lines.push(String(result.summary));
  if (result.diffSummary) lines.push(String(result.diffSummary));
  if (Array.isArray(result.validationPlan) && result.validationPlan.length) {
    lines.push('validation plan:');
    for (const step of result.validationPlan as string[]) {
      lines.push(`  - ${step}`);
    }
  }
  if (
    !result.success &&
    result.approvalId &&
    String(result.summary || '').includes('requires central approval')
  ) {
    lines.push(`approve via /approve ${result.approvalId} to release this mutation, then run this command again`);
  }
  return lines.join('\n');
}

export function parseSelfmodArgs(args: string): ParsedSelfmodArgs | null {
  const trimmed = String(args || '').trim();
  if (!trimmed) {
    return null;
  }

  const applyMatch = trimmed.match(/^apply\s+(\S+)(?:\s+--yes)?$/i);
  if (applyMatch) {
    return { action: 'apply', previewId: applyMatch[1], yes: /\s--yes\s*$/i.test(trimmed) };
  }
  const rollbackMatch = trimmed.match(/^rollback\s+(\S+)(?:\s+--yes)?$/i);
  if (rollbackMatch) {
    return { action: 'rollback', changeId: rollbackMatch[1], yes: /\s--yes\s*$/i.test(trimmed) };
  }
  const historyMatch = trimmed.match(/^history(?:\s+--last(?:=|\s+)(\d+))?$/i);
  if (historyMatch) {
    return { action: 'history', last: Math.max(1, Number(historyMatch[1] || 20)) };
  }

  const goalMatch = trimmed.match(/^preview\s+--goal(?:=|\s+)([\s\S]+)$/i) || trimmed.match(/^goal\s+--?\s*([\s\S]+)$/i);
  if (goalMatch) {
    const goal = stripQuotes(goalMatch[1]);
    return goal ? { action: 'goal', goal } : null;
  }

  const previewMatch = trimmed.match(/^preview\s+([\s\S]+)$/i) || trimmed.match(/^([\s\S]+)$/);
  if (previewMatch) {
    const body = previewMatch[1];
    const fileMatch = body.match(/(?:--file(?:=|\s+))([^\s]+)/i);
    const instructionMatch = body.match(/(?:--instruction(?:=|\s+))([\s\S]+)/i);
    if (fileMatch && instructionMatch) {
      const instruction = stripQuotes(instructionMatch[1]);
      if (instruction) {
        return { action: 'preview', filePath: fileMatch[1], instruction };
      }
    }
    const separatorIndex = body.indexOf('--');
    if (separatorIndex > 0) {
      const filePath = body.slice(0, separatorIndex).trim();
      const instruction = stripQuotes(body.slice(separatorIndex + 2).trim());
      if (filePath && instruction) {
        return { action: 'preview', filePath, instruction };
      }
    }
  }

  return null;
}

function stripQuotes(value: string): string {
  const trimmed = String(value || '').trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
