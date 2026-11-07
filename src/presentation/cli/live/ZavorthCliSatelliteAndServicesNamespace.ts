import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ZavorthCapabilityAtlasService } from '../../../domain/ecosystem/application/ZavorthCapabilityAtlasService.js';
import { ZavorthDailyProductQuietAutonomyService } from '../../../domain/governance/application/ZavorthDailyProductQuietAutonomyService.js';
import { ZavorthOperationalReadinessService } from '../../../domain/governance/infrastructure/health/ZavorthOperationalReadinessService.js';
import type { ZavorthCapabilityAtlasCategory } from '../../../contracts/capability/ZavorthCapabilityAtlasContract.js';
import type {
  ZavorthAppsSatelliteAction,
  ZavorthAppsSatelliteNodeKind,
} from '../../../contracts/ZavorthAppsSatelliteNodesContract.js';
import { runMnemos } from './ZavorthCliStateAndMemoryNamespace.js';
import { runSkills as runSkillsNamespace } from '../skills/ZavorthCliSkillsNamespace.js';
import { runMcp } from '../ZavorthCliLiveNamespaceRoutes.js';
import { envString } from '@zavorth/config/runtimeEnv';
import {
  firstArg,
  readFlag,
  readNumberFlag,
  stateDir,
  readArray,
  writeJson,
  idWithTime,
  render,
} from '../ZavorthCliSharedHelpers.js';
import {
  createPairingDraft,
  postJson,
  redactPairingRecord,
  redactUrl,
  renderTerminalQr,
} from '../ZavorthCliCommunicationNamespace.js';

type JsonObject = Record<string, unknown>;

export async function runCapabilityAtlas(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const service = new ZavorthCapabilityAtlasService({
    projectRoot: root,
    providerActivationRoutes: await resolveProviderActivationRoutes(),
  });
  const snapshot = service.buildSnapshot({
    query: readFlag(args, 'query') || args.filter((arg) => !arg.startsWith('--')).join(' '),
    category: (readFlag(args, 'category') as ZavorthCapabilityAtlasCategory | null) || null,
    limit: Number(readFlag(args, 'limit') || 200),
  });
  return render(args, 'Zavorth Capability Atlas', service.renderText(snapshot).split('\n'), snapshot as unknown as JsonObject);
}

async function resolveProviderActivationRoutes() {
  try {
    const { ZavorthProviderActivationService } = await import('../../../domain/providers/application/services/ZavorthProviderActivationService.js');
    const snapshot = await new ZavorthProviderActivationService().buildSnapshot();
    return snapshot.routes;
  } catch {
    return null;
  }
}

export async function runDailyProduct(_root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const service = new ZavorthDailyProductQuietAutonomyService();
  const snapshot = service.buildSnapshot({
    profileId: readFlag(args, 'profile') || envString('ZAVORTH_PROFILE') || envString('ZAVORTH_EXPERIENCE_PROFILE') || null,
  });
  return render(args, 'Zavorth daily product', service.renderText(snapshot).split('\n'), snapshot as unknown as JsonObject);
}

export async function runDailySurface(
  root: string,
  args: string[],
  kind: 'connect' | 'learn' | 'tools',
): Promise<{ exitCode: number; output: string }> {
  if (kind === 'connect') {
    const readiness = new ZavorthOperationalReadinessService();
    const snapshot = readiness.buildSnapshot(root);
    const lines = [
      'Channel surface status (honest readiness).',
      `Operational readiness: ${String((snapshot as { status?: string }).status || 'attention')}`,
      'Live send stays blocked until credentials and proof pass.',
      'Use: zavorth message doctor',
      'Use: zavorth pairing create',
      'Use: zavorth open',
    ];
    return render(args, 'Zavorth connect', lines, {
      ok: true,
      kind,
      sideEffects: 'read-only',
      readiness: snapshot as unknown as JsonObject,
      nextCommands: ['zavorth message doctor', 'zavorth pairing create', 'zavorth open'],
    });
  }

  if (kind === 'learn') {
    const mnemos = await runMnemos(root, ['recall', '--query', 'recent preferences', ...args.filter((arg) => arg.startsWith('--'))]);
    const mnemosLines = String(mnemos.output || '')
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .slice(0, 24);
    return render(args, 'Zavorth learn', [
      'Learned memory review surface.',
      'Sensitive promotions stay approval-bound.',
      ...mnemosLines,
    ], {
      ok: mnemos.exitCode === 0,
      kind,
      sideEffects: 'read-only',
      mnemosExitCode: mnemos.exitCode,
      nextCommands: ['zavorth mnemos recall --query "recent preferences"', 'zavorth daily', 'zavorth open'],
    });
  }

  const skills = await runSkillsNamespace(root, ['list', ...args.filter((arg) => arg.startsWith('--'))]);
  const mcp = await runMcp(root, ['status', ...args.filter((arg) => arg.startsWith('--'))]);
  const skillLines = String(skills.output || '').split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean).slice(0, 16);
  const mcpLines = String(mcp.output || '').split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean).slice(0, 16);
  return render(args, 'Zavorth tools', [
    'Tools and skills catalog (live list + MCP status).',
    'Executable entries remain inactive until preview, smoke and approval when required.',
    '',
    '[skills]',
    ...skillLines,
    '',
    '[mcp]',
    ...mcpLines,
  ], {
    ok: skills.exitCode === 0 || mcp.exitCode === 0,
    kind,
    sideEffects: 'read-only',
    nextCommands: ['zavorth skills list', 'zavorth mcp status', 'zavorth open'],
  });
}

export async function runSatellite(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'status');
  if (action === 'approvals' || action === 'daily') {
    const { ZavorthSatelliteApprovalDailyService } = await import('../../../domain/security/application/ZavorthWebRemoteApprovalDailyService.js');
    const service = new ZavorthSatelliteApprovalDailyService({ projectRoot: root });
    const snapshot = service.buildSnapshot({ applyReceipt: args.includes('--apply-receipt') });
    return render(args, 'Zavorth Satellite approvals', [
      `Status: ${snapshot.status}`,
      `Route: ${snapshot.route}`,
      `Approval cards: ${snapshot.approvalCards}`,
      `Offline queue: ${snapshot.offlineQueueSupported ? 'ready' : 'needs configuration'}`,
      `Push plan: ${snapshot.pushPlanReady ? 'ready' : 'not ready'}`,
      `Execution authority: ${snapshot.executionAuthority ? 'yes' : 'no'}`,
    ], snapshot as unknown as JsonObject);
  }
  if (action === 'foundation' || action === 'device-foundation' || action === 'devices-foundation') {
    const { ZavorthPairedDeviceFoundationService } = await import('../../../application/services/ZavorthPairedDeviceFoundationService.js');
    const snapshot = new ZavorthPairedDeviceFoundationService().buildSnapshot();
    return render(args, 'Zavorth Satellite foundation', [
      `status: ${snapshot.status}`,
      `native mobile app required now: ${snapshot.summary.nativeMobileAppRequiredNow ? 'yes' : 'no'}`,
      `future native targets: ${snapshot.summary.futureNativeTargets.join(', ')}`,
      `canonical capabilities: ${snapshot.summary.canonicalCapabilities}`,
      `sensitive capabilities: ${snapshot.summary.sensitiveCapabilities}`,
      `pairing: ${snapshot.pairing.draftCommand}`,
      `heartbeat: ${snapshot.heartbeat.endpoint}`,
      `invocation: ${snapshot.invocation.queueMode}`,
    ], snapshot as unknown as JsonObject);
  }
  const { ZavorthAppsSatelliteNodesService } = await import('../../../application/services/ZavorthAppsWebRemoteNodesService.js');
  const service = new ZavorthAppsSatelliteNodesService({ cwd: root });
  const satelliteAction = action === 'pair' || action === 'pairing'
    ? 'pairing.qr'
    : action === 'push-plan' || action === 'push'
      ? 'push.plan'
      : 'status';
  const snapshot = service.execute({
    action: satelliteAction as ZavorthAppsSatelliteAction,
    nodeKind: (readFlag(args, 'kind') || readFlag(args, 'node-kind') || 'mobile') as ZavorthAppsSatelliteNodeKind,
    label: readFlag(args, 'label') || null,
    actorId: readFlag(args, 'actor') || 'operator',
    workspace: root,
    materialize: args.includes('--apply') || args.includes('--materialize'),
    approvalId: readFlag(args, 'approval-id') || null,
    ttlSeconds: readNumberFlag(args, 'ttl-seconds') || undefined,
  });
  return render(args, 'Zavorth Satellite', service.formatSnapshotText(snapshot).split('\n'), snapshot);
}

export async function runWebhooks(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const file = path.join(stateDir(root), 'webhooks.json');
  const action = firstArg(args, 'list');
  const items = await readArray(file);
  if (action === 'add') {
    const id = args[1] || idWithTime('webhook');
    const url = readFlag(args, 'url') || args[2] || '';
    if (!url) return render(args, 'Zavorth webhooks', ['Usage: zavorth webhooks add <id> --url <url>'], { ok: false });
    const item = { id, url, status: 'configured', createdAt: new Date().toISOString() };
    items.push(item);
    await writeJson(file, items);
    return render(args, 'Zavorth webhooks', [`Added webhook: ${id}`], { item: { ...item, url: redactUrl(url) } });
  }
  if (action === 'test') {
    const id = args[1];
    const item = items.find((entry) => String((entry as JsonObject).id) === id) as JsonObject | undefined;
    if (!item) return render(args, 'Zavorth webhooks', [`No webhook found for id: ${id || '<missing>'}`], { ok: false });
    if (!args.includes('--yes')) return render(args, 'Zavorth webhooks', [`Test preview: ${redactUrl(String(item.url || ''))}`, 'Add --yes to POST a test event.'], { dryRun: true });
    const response = await postJson(String(item.url), { source: 'zavorth-cli', event: 'test', at: new Date().toISOString() });
    item.lastTest = response;
    item.updatedAt = new Date().toISOString();
    await writeJson(file, items);
    return render(args, 'Zavorth webhooks', [`Test ${response.ok ? 'passed' : 'failed'}: ${id}`], { response: { ...response, url: redactUrl(String(item.url)) } });
  }
  return render(args, 'Zavorth webhooks', items.length ? items.map((item) => `- ${String((item as JsonObject).id)} | ${redactUrl(String((item as JsonObject).url || ''))}`) : ['No webhooks configured yet.'], { webhooks: items.map((item) => ({ ...(item as JsonObject), url: redactUrl(String((item as JsonObject).url || '')) })) });
}

export async function runQr(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const action = firstArg(args, 'pairing');
  if (action === 'status') {
    const pairings = await readArray(path.join(stateDir(root), 'pairings.json'));
    const active = pairings.filter((item) => String((item as JsonObject).status) === 'pending');
    return render(args, 'Zavorth qr', [
      `pending pairing QR payloads: ${active.length}`,
      'Run: zavorth qr pairing --channel <channel>',
    ], { pending: active.length, pairings: active.map(redactPairingRecord) });
  }
  const channel = readFlag(args, 'channel') || 'device';
  const draft = await createPairingDraft(root, {
    channel,
    target: readFlag(args, 'target') || '',
    label: args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ') || `${channel} pairing`,
    ttlMinutes: readNumberFlag(args, 'ttl-minutes') || 15,
  });
  const qr = await renderTerminalQr(String(draft.uri));
  return render(args, 'Zavorth qr', [
    `Pairing id: ${draft.id}`,
    `Pairing code: ${draft.code}`,
    `Expires: ${draft.expiresAt}`,
    `URI: ${draft.uri}`,
    qr || 'QR rendering is unavailable; use the URI above.',
    'Share only with the operator/device you are pairing.',
  ], { record: redactPairingRecord(draft), qrRendered: Boolean(qr) });
}

export async function runReset(root: string, args: string[]): Promise<{ exitCode: number; output: string }> {
  const targets = ['cli-config.json', 'mcp.json', 'messages.json', 'tasks.json'].map((file) => path.join(stateDir(root), file));
  if (!args.includes('--yes')) {
    return render(args, 'Zavorth reset', ['Preview only. Add --yes to remove local non-secret CLI state.', ...targets.map((file) => `- ${file}`)], { dryRun: true, targets });
  }
  for (const target of targets) {
    if (existsSync(target)) await fs.rm(target, { force: true });
  }
  return render(args, 'Zavorth reset', ['Removed local non-secret CLI state files.'], { removed: targets });
}
