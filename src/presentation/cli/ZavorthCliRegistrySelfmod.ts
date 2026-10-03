import path from 'path';
import type { ZavorthCliFlags, ZavorthCliRuntime, CliExecutionResult, CliWriter } from './ZavorthCliContract.js';
import { SelfModificationCommandService } from '../../services/SelfModificationCommandService.js';

type RegistryCommandParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  args: string;
  writer: CliWriter;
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
  'Notes: previews never write to the real workspace. Core paths (src/**) are fail-closed from the CLI — use an approved surface for core changes.',
].join('\n');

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

  const service = new SelfModificationCommandService({ projectRoot: process.cwd() });

  if (parsed.action === 'history') {
    return runHistory(service, parsed.last, effectiveFlags, writer);
  }

  if (parsed.action === 'preview') {
    const result = await service.createPreview(parsed.filePath, parsed.instruction, flagUser(effectiveFlags));
    return emit(writer, effectiveFlags, result, result.success);
  }

  if (parsed.action === 'goal') {
    const result = await service.createGoalPreview(parsed.goal, flagUser(effectiveFlags));
    return emit(writer, effectiveFlags, result, result.success);
  }

  if (parsed.action === 'apply') {
    if (!parsed.yes && !process.stdin.isTTY) {
      writer.line(`Refusing to apply ${parsed.previewId} without --yes in non-interactive mode.`);
      return { ok: false, handled: true, output: [], error: 'confirmation required' };
    }
    const result = await service.applyPreview(parsed.previewId, flagUser(effectiveFlags));
    return emit(writer, effectiveFlags, result, result.success);
  }

  if (!parsed.yes && !process.stdin.isTTY) {
    writer.line(`Refusing to rollback ${parsed.changeId} without --yes in non-interactive mode.`);
    return { ok: false, handled: true, output: [], error: 'confirmation required' };
  }
  const result = await service.rollbackChangeSet(parsed.changeId, flagUser(effectiveFlags));
  return emit(writer, effectiveFlags, result, result.success);
}

function flagUser(flags: ZavorthCliFlags): string {
  return flags.userId || `cli:${process.env.USERNAME || process.env.USER || 'local'}`;
}

async function runHistory(
  _service: SelfModificationCommandService,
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
