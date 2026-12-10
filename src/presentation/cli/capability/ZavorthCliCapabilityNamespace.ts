import type {
  CliExecutionResult,
  CliWriter,
  ZavorthCliFlags,
  ZavorthCliRuntime,
} from '../ZavorthCliContract.js';
import {
  PantheonTelemetryAuditor,
  type WhyCapabilityExplanation,
  type CapabilityInstallResult,
  type CapabilityAuditEntry,
} from '../../../domain/ecosystem/catalog/PantheonTelemetryAuditor.js';
import type { FederationSourceType } from '../../../domain/ecosystem/catalog/PantheonFederationService.js';
import { logger } from '../../../logger.js';

export type CapabilityCliParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  args: string;
  writer: CliWriter;
  auditor?: PantheonTelemetryAuditor;
};

let defaultAuditorInstance: PantheonTelemetryAuditor | null = null;

export function getSharedTelemetryAuditor(): PantheonTelemetryAuditor {
  if (!defaultAuditorInstance) {
    defaultAuditorInstance = new PantheonTelemetryAuditor();
  }
  return defaultAuditorInstance;
}

export function resetSharedTelemetryAuditor(): void {
  defaultAuditorInstance = null;
}

const syncedFederations = new WeakSet<object>();

async function ensureFederationLoaded(auditor: PantheonTelemetryAuditor): Promise<void> {
  const federation = auditor.federation;
  if (syncedFederations.has(federation)) {
    return;
  }
  syncedFederations.add(federation);
  try {
    await federation.syncFederatedSources();
  } catch (error) { logger.debug('Sync failures are reported through getLastSyncWarnings()/failedSources.', error); }
}

export async function handleZavorthCliCapabilityCommand(
  params: CapabilityCliParams,
): Promise<CliExecutionResult | null> {
  const { commandName, args, effectiveFlags, writer } = params;

  if (commandName !== 'capability' && commandName !== 'capabilities' && commandName !== 'why') {
    return null;
  }

  const auditor = params.auditor ?? getSharedTelemetryAuditor();
  await ensureFederationLoaded(auditor);
  const tokens = String(args || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let subcommand: string;
  let subArgs: string[];

  if (commandName === 'why') {
    subcommand = 'why';
    subArgs = tokens;
  } else {
    subcommand = String(tokens[0] || '').toLowerCase() || 'list';
    subArgs = tokens.slice(1);
  }

  if (subcommand === 'connect') {
    return handleConnect(subArgs, auditor, effectiveFlags, writer);
  }

  if (subcommand === 'install') {
    return handleInstall(subArgs, auditor, effectiveFlags, writer);
  }

  if (subcommand === 'why') {
    return handleWhy(subArgs, auditor, effectiveFlags, writer);
  }

  if (subcommand === 'audit') {
    return handleAudit(auditor, effectiveFlags, writer);
  }

  if (subcommand === 'list' || subcommand === 'status') {
    return handleList(auditor, effectiveFlags, writer);
  }

  const error = `Unknown capability subcommand: "${subcommand}". Usage: zavorth capability [connect|install|why|audit|list]`;
  writer.error(error);
  return { ok: false, handled: true, output: [error], error };
}

function handleConnect(
  subArgs: string[],
  auditor: PantheonTelemetryAuditor,
  effectiveFlags: ZavorthCliFlags,
  writer: CliWriter,
): CliExecutionResult {
  const locationToken = subArgs.find((a) => !a.startsWith('--'));
  if (!locationToken) {
    const error = 'Usage: zavorth capability connect <location> [--trust <0-1>] [--id <sourceId>] [--type <type>]';
    writer.error(error);
    return { ok: false, handled: true, output: [error], error };
  }

  let id: string | undefined;
  let trust: number | undefined;
  let type: FederationSourceType | undefined;

  for (let i = 0; i < subArgs.length; i++) {
    const arg = subArgs[i];
    if (arg === '--id' && subArgs[i + 1]) {
      id = subArgs[i + 1];
    } else if (arg === '--trust' && subArgs[i + 1]) {
      const parsed = parseFloat(subArgs[i + 1]);
      if (!Number.isNaN(parsed)) trust = parsed;
    } else if (arg === '--type' && subArgs[i + 1]) {
      type = subArgs[i + 1] as FederationSourceType;
    }
  }

  const result = auditor.connect(locationToken, { id, trust, type });
  if (effectiveFlags.json) {
    const body = JSON.stringify(result, null, 2);
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const body = `Connected catalog source "${result.sourceId}" at "${result.location}" (trust: ${result.defaultTrust}).`;
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

async function handleInstall(
  subArgs: string[],
  auditor: PantheonTelemetryAuditor,
  effectiveFlags: ZavorthCliFlags,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const consent =
    subArgs.includes('--consent') ||
    subArgs.includes('-y') ||
    subArgs.includes('--yes');

  const autoSynthesizeDelta =
    subArgs.includes('--auto-synthesize') ||
    subArgs.includes('--synth') ||
    subArgs.includes('--synthesize');

  const nonFlagTokens = subArgs.filter(
    (tok) =>
      tok !== '--consent' &&
      tok !== '-y' &&
      tok !== '--yes' &&
      tok !== '--auto-synthesize' &&
      tok !== '--synth' &&
      tok !== '--synthesize',
  );

  const rawTarget = nonFlagTokens.join(' ').replace(/^['"]|['"]$/g, '').trim();
  if (!rawTarget) {
    const error = 'Usage: zavorth capability install <intent|id> [--consent] [--auto-synthesize]';
    writer.error(error);
    return { ok: false, handled: true, output: [error], error };
  }

  const result: CapabilityInstallResult = await auditor.install(rawTarget, {
    consent,
    autoSynthesizeDelta,
  });

  if (effectiveFlags.json) {
    const body = JSON.stringify(result, null, 2);
    writer.line(body);
    return { ok: result.status !== 'rejected', handled: true, output: [body], error: result.status === 'rejected' ? result.message : null };
  }

  if (result.status === 'preview_only') {
    const lines = [
      `[STAGING PREVIEW] Capability: ${result.capabilityId ?? 'Delta Synthesis Required'}`,
      result.previewPlan ? `Staging Path: ${result.previewPlan.stagingDirectory}` : '',
      result.previewPlan ? `Declared Blast Radius: [${result.previewPlan.declaredBlastRadius.join(', ')}]` : '',
      result.message,
      'To confirm installation and activate probation, re-run with --consent',
    ].filter(Boolean);
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: lines, error: null };
  }

  if (result.status === 'installed_probation' || result.status === 'synthesized_and_installed') {
    const lines = [
      `[INSTALLED] ${result.capabilityId}`,
      result.message,
      'Status: Active in tier "probation" with shadow containment.',
    ];
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: lines, error: null };
  }

  writer.error(`Installation rejected: ${result.message}`);
  return { ok: false, handled: true, output: [result.message], error: result.message };
}

function handleWhy(
  subArgs: string[],
  auditor: PantheonTelemetryAuditor,
  effectiveFlags: ZavorthCliFlags,
  writer: CliWriter,
): CliExecutionResult {
  const target = subArgs.join(' ').replace(/^['"]|['"]$/g, '').trim();
  if (!target) {
    const error = 'Usage: zavorth capability why <capabilityId> or zavorth why <capabilityId>';
    writer.error(error);
    return { ok: false, handled: true, output: [error], error };
  }

  try {
    const explanation: WhyCapabilityExplanation = auditor.why(target);
    if (effectiveFlags.json) {
      const body = JSON.stringify(explanation, null, 2);
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    writer.line(explanation.explanationText);
    return { ok: true, handled: true, output: [explanation.explanationText], error: null };
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    writer.error(error);
    return { ok: false, handled: true, output: [error], error };
  }
}

function handleAudit(
  auditor: PantheonTelemetryAuditor,
  effectiveFlags: ZavorthCliFlags,
  writer: CliWriter,
): CliExecutionResult {
  const entries: readonly CapabilityAuditEntry[] = auditor.audit();
  if (effectiveFlags.json) {
    const body = JSON.stringify(entries, null, 2);
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (entries.length === 0) {
    const body = 'No capabilities currently pinned in identity profile.';
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const lines = entries.map(
    (e) =>
      `• ${e.capabilityId.padEnd(28)} tier: ${e.tier.padEnd(12)} quarantined: ${e.quarantined ? 'YES' : 'NO'} receipts: ${e.receiptsCount}`,
  );
  const body = `Capability Telemetry Audit (${entries.length} tracked):\n` + lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

function handleList(
  auditor: PantheonTelemetryAuditor,
  effectiveFlags: ZavorthCliFlags,
  writer: CliWriter,
): CliExecutionResult {
  const capabilities = auditor.federation.listCapabilities();
  const sources = auditor.federation.listSources();
  const syncWarnings = auditor.federation.getLastSyncWarnings();

  if (effectiveFlags.json) {
    const body = JSON.stringify({ sources, capabilities, syncWarnings }, null, 2);
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const sourceLines = sources.map((s) => `  - [${s.type}] ${s.id} -> ${s.location} (trust: ${s.defaultTrust})`);
  const capLines = capabilities.map(
    (c) => `  - ${c.id.padEnd(24)} ${c.name.padEnd(24)} [tier: ${c.tier ?? 'probation'}, lane: ${c.lane ?? 'experimental'}]`,
  );
  const warningLines = syncWarnings.map((w) => `  ! ${w}`);

  const body = [
    `Federation Sources (${sources.length}):`,
    ...sourceLines,
    '',
    `Discovered Capabilities (${capabilities.length}):`,
    ...(capLines.length > 0 ? capLines : ['  (none discovered yet)']),
    ...(syncWarnings.length > 0 ? ['', `Sync Warnings (${syncWarnings.length}):`, ...warningLines] : []),
  ].join('\n');

  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}
