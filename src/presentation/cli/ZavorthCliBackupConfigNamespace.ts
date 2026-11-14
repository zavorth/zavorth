import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import { gzip, gunzip } from 'zlib';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'crypto';
import {
  firstArg,
  readFlag,
  readFlags,
  stateDir,
  ensureDir,
  readJson,
  writeJson,
  appendJsonArray,
  idWithTime,
  render,
  listAnyFiles,
  walkFiles,
  isInside,
  sha256,
  safeString,
  getEnv,
} from './ZavorthCliSharedHelpers.js';
import {
  getPath,
  idFromSpec,
  redactUrl,
  setPath,
  unsetPath,
} from './ZavorthCliCommunicationNamespace.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { logger } from '../../logger.js';
import { ConfigSensitivityGate } from '../../shared/config/configSensitivity.js';
import { ConfigAutonomyStore } from '../../shared/config/configApplyAutonomy.js';
import { ConfigApprovalTokenStore } from '../../shared/config/configApprovalTokens.js';
import { ConfigAuditLedger } from '../../shared/config/configAuditLedger.js';
import { ConfigWatchService } from '../../shared/config/configWatch.js';
import { findConfigSetting, writeConfigSetting } from '../../shared/config/configSettings.js';
import { envEntry } from '@zavorth/config/processEnvironment.js';
import { envString } from '@zavorth/config/runtimeEnv';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

const CONFIG_UNLOCK_TTL_MS: Record<string, number> = {
  '5m': 5 * 60_000,
  '10m': 10 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
};

function parseUnlockTtl(raw: string | undefined): number | null {
  const text = String(raw || '10m').trim().toLowerCase();
  if (CONFIG_UNLOCK_TTL_MS[text]) {
    return CONFIG_UNLOCK_TTL_MS[text];
  }
  const match = text.match(/^(\d+)(m|h)$/);
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  const ms = match[2] === 'h' ? value * 60 * 60_000 : value * 60_000;
  return Number.isFinite(value) && value > 0 ? ms : null;
}

function runConfigAllowAgentApply(root: string, args: string[]): Record<string, unknown> & { lines: string[] } {
  const ttl = parseUnlockTtl(readFlag(args, 'ttl')) || 30 * 60_000;
  const autonomy = new ConfigAutonomyStore({ projectRoot: root });
  const grant = autonomy.grant(ttl, 'cli:allow-agent-apply');
  const lines = [
    `Agent-apply autonomy granted until ${grant.expiresAt} (${Math.round(ttl / 60000)} minute(s)).`,
    'While active, the agent may apply SENSITIVE config changes from conversation without an out-of-band token.',
    'Critical fields (governance, secrets) are never covered by autonomy.',
    'Run zavorth config revoke-agent-apply to end it sooner.',
  ];
  render(args, 'Zavorth config allow-agent-apply', lines, { ok: true, expiresAt: grant.expiresAt });
  return { ok: true, expiresAt: grant.expiresAt, lines };
}

function runConfigLock(root: string, args: string[]): Record<string, unknown> & { lines: string[] } {
  const field = readFlag(args, 'field') || args[1] || '';
  const gate = new ConfigSensitivityGate({ projectRoot: root });
  if (!field) {
    const active = gate.listActiveGrants();
    const lines = active.length > 0
      ? ['Active concessions:', ...active.map((grant) => `- ${grant.field} until ${grant.grantedUntil} (by ${grant.grantedBy})`), 'Revoke one with: zavorth config lock --field <field>']
      : ['No active concessions.'];
    render(args, 'Zavorth config lock', lines, { ok: true, active });
    return { ok: true, active, lines };
  }
  const revoked = gate.revokeConcession(field);
  const lines = revoked
    ? [`Concession for ${field} revoked. The field is protected again.`]
    : [`No active concession found for ${field}.`];
  render(args, 'Zavorth config lock', lines, { ok: revoked, field });
  return { ok: revoked, field, lines };
}

function runConfigUnlock(root: string, args: string[]): Record<string, unknown> & { lines: string[] } {
  const field = readFlag(args, 'field') || args[1] || '';
  const ttl = parseUnlockTtl(readFlag(args, 'ttl'));
  if (!field || !ttl) {
    const lines = [
      'Usage: zavorth config unlock --field <config.field> --ttl <5m|10m|30m|1h|4h>',
      'Creates a temporary operator concession so the field can be written once unlocked.',
      'Critical fields can never be written from the conversational channel — only via CLI or dashboard while the concession is active.',
    ];
    render(args, 'Zavorth config unlock', lines, { ok: false });
    return { ok: false, lines };
  }
  const gate = new ConfigSensitivityGate({ projectRoot: root });
  const sensitivity = gate.resolveSensitivity(field);
  const grant = gate.grantConcession({ field, ttlMs: ttl, grantedBy: 'cli:config-unlock' });
  const lines = [
    `Field: ${field} (sensitivity: ${sensitivity}).`,
    `Unlocked until ${grant.grantedUntil} (${Math.round(ttl / 60000)} minute(s)).`,
    'Writes to this field are now accepted from any channel while the concession is active.',
    'Run zavorth config lock --field to revoke immediately.',
  ];
  render(args, 'Zavorth config unlock', lines, { ok: true, field, sensitivity, grantedUntil: grant.grantedUntil });
  return { ok: true, field, sensitivity, grantedUntil: grant.grantedUntil, lines };
}

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

type JsonObject = Record<string, unknown>;

export async function runBackup(root: string, args: string[]) {
  const action = firstArg(args, 'list');
  const dir = path.join(stateDir(root), 'backups');
  await ensureDir(dir);
  if (action === 'create') {
    const id = idWithTime('backup');
    const archiveFiles = await collectBackupFiles(root, args);
    const manifest: JsonObject = {
      id,
      version: 2,
      createdAt: new Date().toISOString(),
      root,
      format: 'zavorth-backup/v2',
      scope: args.includes('--full') ? 'full-state' : 'core-state',
      files: archiveFiles,
    };
    const payload = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
    const encrypted = args.includes('--encrypt');
    const archive = path.join(dir, `${id}.${encrypted ? 'zavbak.enc' : 'zavbak.gz'}`);
    const archiveBytes = encrypted ? encryptBackupPayload(payload, readBackupPassphrase(args)) : await gzipAsync(payload);
    await fs.writeFile(archive, archiveBytes);
    const sidecar = backupSidecar(manifest, archive, encrypted);
    await writeJson(path.join(dir, `${id}.json`), sidecar);
    return render(args, 'Zavorth backup', [
      `Created archive: ${archive}`,
      `Tracked files: ${archiveFiles.filter((file) => file.exists).length}`,
      `Mode: ${encrypted ? 'encrypted' : 'compressed'}`,
      `Scope: ${String(manifest.scope)}`,
    ], sidecar);
  }
  const files = (await listAnyFiles(dir)).filter((file) => file.endsWith('.zavbak.gz') || file.endsWith('.zavbak.enc') || file.endsWith('.json')).map((file) => path.basename(file)).sort();
  if (action === 'verify') {
    const target = args.find((arg) => arg.endsWith('.zavbak.gz') || arg.endsWith('.zavbak.enc') || arg.endsWith('.json')) || files.find((file) => file.endsWith('.zavbak.gz') || file.endsWith('.zavbak.enc')) || files.at(-1);
    if (!target) return render(args, 'Zavorth backup', ['No backup manifest found. Run: zavorth backup create'], { ok: false });
    const targetPath = path.isAbsolute(target) ? target : path.join(dir, target);
    const manifest = await loadBackupArchive(targetPath, args);
    const verification = verifyBackupManifest(manifest);
    return render(args, 'Zavorth backup', [
      `Verified manifest: ${String((manifest as JsonObject).id || target)}`,
      `Format: ${String((manifest as JsonObject).format || 'unknown')}`,
      `Files: ${String(verification.files)}`,
      `Checksums: ${verification.ok ? 'valid' : 'invalid'}`,
      ...verification.errors,
    ], { ok: verification.ok, manifest: backupSidecar(manifest as JsonObject, targetPath, targetPath.endsWith('.enc')), verification });
  }
  if (action === 'restore') {
    const target = args.find((arg) => arg.endsWith('.zavbak.gz') || arg.endsWith('.zavbak.enc')) || files.find((file) => file.endsWith('.zavbak.gz') || file.endsWith('.zavbak.enc')) || '';
    if (!target) return render(args, 'Zavorth backup', ['No backup archive found. Run: zavorth backup create'], { ok: false });
    const targetPath = path.isAbsolute(target) ? target : path.join(dir, target);
    const manifest = await loadBackupArchive(targetPath, args) as { files?: Array<JsonObject> };
    const restorable = selectBackupFiles((manifest.files || []).filter((file) => Boolean(file.exists && file.contentBase64)), args);
    const safeRestorable = args.includes('--include-secrets')
      ? restorable
      : restorable.filter((file) => !String(file.file).includes('.env'));
    if (!args.includes('--yes')) {
      return render(args, 'Zavorth backup', [
        'Restore preview only. Add --yes to write files.',
        'Secrets are excluded unless --include-secrets is provided.',
        ...safeRestorable.map((file) => `- ${String(file.file)} (${String(file.bytes || 0)} bytes)`),
      ], { dryRun: true, files: safeRestorable.map(({ contentBase64: _contentBase64, ...file }) => file) });
    }
    for (const file of safeRestorable) {
      const relative = String(file.file);
      const destination = path.resolve(root, relative);
      if (!isInside(root, destination)) continue;
      await ensureDir(path.dirname(destination));
      await fs.writeFile(destination, Buffer.from(String(file.contentBase64), 'base64'));
    }
    return render(args, 'Zavorth backup', [`Restored files: ${safeRestorable.length}`], { restored: safeRestorable.map((file) => file.file) });
  }
  if (action === 'migrate') {
    const target = args.find((arg) => arg.endsWith('.zavbak.gz') || arg.endsWith('.zavbak.enc')) || files.find((file) => file.endsWith('.zavbak.gz') || file.endsWith('.zavbak.enc')) || '';
    if (!target) return render(args, 'Zavorth backup migrate', ['No backup archive found.'], { ok: false });
    const targetPath = path.isAbsolute(target) ? target : path.join(dir, target);
    const manifest = await loadBackupArchive(targetPath, args) as JsonObject;
    const migrated = migrateBackupManifest(manifest, Number(readFlag(args, 'to-version') || 2));
    if (!args.includes('--yes')) return render(args, 'Zavorth backup migrate', ['Migration preview only. Add --yes to write a migrated archive.', `From: ${String(manifest.version || 1)}`, `To: ${String(migrated.version)}`], { dryRun: true, migrated: backupSidecar(migrated, '', false) });
    const id = idWithTime('backup-migrated');
    const archive = path.join(dir, `${id}.zavbak.gz`);
    await fs.writeFile(archive, await gzipAsync(Buffer.from(JSON.stringify(migrated, null, 2), 'utf8')));
    await writeJson(path.join(dir, `${id}.json`), backupSidecar(migrated, archive, false));
    return render(args, 'Zavorth backup migrate', [`Migrated archive: ${archive}`], backupSidecar(migrated, archive, false));
  }
  if (action === 'import') {
    const source = readFlag(args, 'source') || args[1] || '';
    if (!source || !existsSync(source)) return render(args, 'Zavorth backup import', [`Import source not found: ${source || '<missing>'}`], { ok: false });
    const imported = await importAgentState(root, source, args);
    if (!args.includes('--yes')) return render(args, 'Zavorth backup import', ['Import preview only. Add --yes to write mapped state.', ...imported.lines], { dryRun: true, mapped: imported.mapped });
    for (const file of imported.files) {
      await ensureDir(path.dirname(file.destination));
      await fs.writeFile(file.destination, file.content);
    }
    await appendJsonArray(path.join(stateDir(root), 'receipts', 'backup-imports.json'), { id: idWithTime('backup-import'), source, agent: readFlag(args, 'agent') || 'generic', createdAt: new Date().toISOString(), files: imported.files.map((file) => path.relative(root, file.destination)) });
    return render(args, 'Zavorth backup import', ['Imported mapped agent state.', ...imported.lines], { imported: imported.files.map((file) => path.relative(root, file.destination)) });
  }
  return render(args, 'Zavorth backup', files.length ? files.map((file) => `- ${file}`) : ['No backups yet. Run: zavorth backup create'], { backups: files });
}

export async function collectBackupFiles(root: string, args: string[]): Promise<JsonObject[]> {
  const defaults = ['package.json', 'package-lock.json', '.env', '.env.local', '.zavorth/cli-config.json', '.zavorth/mcp.json', '.zavorth/plugins.json', '.zavorth/tasks.json', '.zavorth/sessions.json'];
  const stateFiles = args.includes('--full')
    ? (await walkFiles(stateDir(root), 2000)).filter((file) => !file.includes(`${path.sep}backups${path.sep}`)).map((file) => path.relative(root, file))
    : [];
  const requested = readFlags(args, 'include').concat(readFlags(args, 'file'));
  const files = Array.from(new Set([...defaults, ...stateFiles, ...requested])).filter(Boolean);
  return Promise.all(files.map(async (file) => {
    const absolute = path.resolve(root, file);
    if (!isInside(root, absolute) || !existsSync(absolute)) return { file, exists: false };
    const stat = await fs.stat(absolute);
    if (!stat.isFile()) return { file, exists: false };
    const raw = await fs.readFile(absolute);
    return { file: path.relative(root, absolute), exists: true, bytes: raw.byteLength, sha256: sha256(raw), contentBase64: raw.toString('base64') };
  }));
}

export function backupSidecar(manifest: JsonObject, archive: string, encrypted: boolean): JsonObject {
  const files = Array.isArray(manifest.files) ? manifest.files as JsonObject[] : [];
  return {
    ...manifest,
    encrypted,
    archive,
    files: files.map(({ contentBase64: _contentBase64, ...file }) => file),
  };
}

export async function loadBackupArchive(targetPath: string, args: string[]): Promise<JsonObject> {
  if (targetPath.endsWith('.json')) return readJson(targetPath, {}) as Promise<JsonObject>;
  const raw = await fs.readFile(targetPath);
  const payload = targetPath.endsWith('.enc') ? decryptBackupPayload(raw, readBackupPassphrase(args)) : await gunzipAsync(raw);
  return JSON.parse(payload.toString('utf8')) as JsonObject;
}

export function verifyBackupManifest(manifest: unknown): { ok: boolean; files: number; errors: string[] } {
  const item = manifest as JsonObject;
  const files = Array.isArray(item.files) ? item.files as JsonObject[] : [];
  const errors: string[] = [];
  if (!String(item.format || '').startsWith('zavorth-backup/')) errors.push('Unsupported backup format.');
  for (const file of files) {
    if (!file.exists) continue;
    const content = String(file.contentBase64 || '');
    if (!content) {
      errors.push(`Missing content for ${String(file.file)}`);
      continue;
    }
    const raw = Buffer.from(content, 'base64');
    if (Number(file.bytes || 0) !== raw.byteLength) errors.push(`Size mismatch for ${String(file.file)}`);
    if (String(file.sha256 || '') !== sha256(raw)) errors.push(`Checksum mismatch for ${String(file.file)}`);
  }
  return { ok: errors.length === 0, files: files.filter((file) => file.exists).length, errors };
}

export function selectBackupFiles(files: JsonObject[], args: string[]): JsonObject[] {
  const includes = readFlags(args, 'file').concat(readFlags(args, 'include'));
  const excludes = readFlags(args, 'exclude');
  return files.filter((file) => {
    const name = String(file.file || '');
    if (includes.length && !includes.some((pattern) => backupPatternMatches(name, pattern))) return false;
    if (excludes.some((pattern) => backupPatternMatches(name, pattern))) return false;
    return true;
  });
}

export function backupPatternMatches(file: string, pattern: string): boolean {
  const normalized = file.replace(/\\/gu, '/');
  const wanted = pattern.replace(/\\/gu, '/');
  if (wanted.includes('*')) {
    const regex = new RegExp(`^${wanted.split('*').map(escapeRegex).join('.*')}$`, 'u');
    return regex.test(normalized);
  }
  return normalized === wanted || normalized.endsWith(`/${wanted}`);
}

export function migrateBackupManifest(manifest: JsonObject, toVersion: number): JsonObject {
  const files = Array.isArray(manifest.files) ? manifest.files as JsonObject[] : [];
  return {
    ...manifest,
    id: idWithTime('backup-migrated'),
    version: toVersion,
    format: `zavorth-backup/v${toVersion}`,
    migratedAt: new Date().toISOString(),
    files: files.map((file) => ({ ...file, file: String(file.file || '').replace(/\\/gu, '/') })),
  };
}

export async function importAgentState(root: string, source: string, args: string[]): Promise<{ lines: string[]; mapped: JsonObject; files: Array<{ destination: string; content: string }> }> {
  const stat = await fs.stat(source);
  const rawFiles = stat.isDirectory()
    ? await Promise.all((await walkFiles(source, 200)).map(async (file) => ({ file, content: await fs.readFile(file, 'utf8').catch(() => '') })))
    : [{ file: source, content: await fs.readFile(source, 'utf8') }];
  const agent = idFromSpec(readFlag(args, 'agent') || 'generic-agent');
  const mapped: JsonObject = {
    version: 1,
    sourceAgent: agent,
    importedAt: new Date().toISOString(),
    source: path.resolve(source),
    files: rawFiles.map((file) => ({ file: path.basename(file.file), sha256: sha256(Buffer.from(file.content, 'utf8')) })),
  };
  const destination = path.join(stateDir(root), 'imports', `${agent}.json`);
  return {
    lines: [`Source agent: ${agent}`, `Mapped files: ${rawFiles.length}`, `Destination: ${path.relative(root, destination)}`],
    mapped,
    files: [{ destination, content: JSON.stringify(mapped, null, 2) }],
  };
}

export function readBackupPassphrase(args: string[]): string {
  const envName = readFlag(args, 'passphrase-env');
  const value = readFlag(args, 'passphrase') || (envName ? envEntry(envName) : undefined) || envString('ZAVORTH_BACKUP_PASSPHRASE') || '';
  if (!value) throw new Error('Encrypted backup requires --passphrase, --passphrase-env or ZAVORTH_BACKUP_PASSPHRASE.');
  return value;
}

export function encryptBackupPayload(payload: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const envelope = {
    format: 'zavorth-backup-encrypted/v1',
    kdf: 'scrypt',
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: encrypted.toString('base64'),
  };
  return Buffer.from(JSON.stringify(envelope), 'utf8');
}

export function decryptBackupPayload(payload: Buffer, passphrase: string): Buffer {
  const envelope = JSON.parse(payload.toString('utf8')) as JsonObject;
  const salt = Buffer.from(String(envelope.salt || ''), 'base64');
  const iv = Buffer.from(String(envelope.iv || ''), 'base64');
  const tag = Buffer.from(String(envelope.tag || ''), 'base64');
  const encrypted = Buffer.from(String(envelope.data || ''), 'base64');
  const key = scryptSync(passphrase, salt, 32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+...^${}()|[\]\\]/gu, '\\$&');
}

export async function runConfig(root: string, args: string[]) {
  const action = firstArg(args, 'validate');
  if (action === 'unlock') {
    return runConfigUnlock(root, args);
  }
  if (action === 'lock') {
    return runConfigLock(root, args);
  }
  if (action === 'allow-agent-apply') {
    return runConfigAllowAgentApply(root, args);
  }
  if (action === 'revoke-agent-apply') {
    const autonomy = new ConfigAutonomyStore({ projectRoot: root });
    const revoked = autonomy.revoke();
    const lines = [revoked
      ? 'Agent-apply autonomy revoked. Sensitive config changes require out-of-band tokens again.'
      : 'No active agent-apply autonomy.'];
    render(args, 'Zavorth config revoke-agent-apply', lines, { ok: revoked });
    return { ok: revoked, lines };
  }
  if (action === 'pending-approvals') {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: root });
    const pending = tokens.listPending();
    const lines = pending.length > 0
      ? ['Pending config approval tickets:', ...pending.map((ticket) => `- ${ticket.ticketId}: ${ticket.actionId} ${ticket.scope}=${ticket.mode} until ${ticket.expiresAt}`)]
      : ['No pending config approval tickets.'];
    render(args, 'Zavorth config pending-approvals', lines, { ok: true, pending });
    return { ok: true, pending, lines };
  }
  const profile = readFlag(args, 'profile') || envString('ZAVORTH_PROFILE') || 'default';
  const file = configFileForProfile(root, profile);
  await ensureDir(path.dirname(file));
  const cfg = await readJson(file, defaultConfig(profile));
  if (action === 'file') return render(args, 'Zavorth config', [file], { file });
  if (action === 'profile' || action === 'profiles') {
    return runConfigProfiles(root, args);
  }
  if (action === 'export') {
    const output = readFlag(args, 'output') || path.join(stateDir(root), `config-export-${profile}.json`);
    const payload = { profile, exportedAt: new Date().toISOString(), config: redactConfigSecrets(cfg as JsonObject) };
    await writeJson(output, payload);
    return render(args, 'Zavorth config', [`Exported config: ${output}`], { output, payload });
  }
  if (action === 'import') {
    const input = args[1] || readFlag(args, 'file') || '';
    if (!input || !existsSync(input)) return render(args, 'Zavorth config', [`Import file not found: ${input || '<missing>'}`], { ok: false });
    const imported = await readJson(input, {}) as JsonObject;
    const next = normalizeConfig((imported.config || imported) as JsonObject, profile);
    const preview = previewConfigPolicy(cfg as JsonObject, next);
    if (!args.includes('--yes')) return render(args, 'Zavorth config import', ['Import preview only. Add --yes to apply.', ...preview.lines], { dryRun: true, preview });
    await writeJson(file, next);
    return render(args, 'Zavorth config import', ['Imported config.', ...preview.lines], { config: redactConfigSecrets(next), preview });
  }
  if (action === 'show') {
    const normalized = normalizeConfig(cfg as JsonObject, profile);
    const validation = validateConfigSchema(normalized);
    const requirements = enforceRequirements(normalizeRequirements((normalized.requirements || []) as unknown[]));

    const trust = (normalized.trust || {}) as Record<string, unknown>;
    const provider = (normalized.provider || {}) as Record<string, unknown>;
    const profileMeta = (normalized.profile || {}) as Record<string, unknown>;

    const lines = [
      `=== Scoped Configuration: Profile '${profile}' ===`,
      `File: ${file}`,
      `Profile ID: ${profileMeta.id || profile}`,
      `Profile Mode: ${profileMeta.mode || 'balanced'}`,
      `Provider: ${provider.name || 'default'} (${provider.model || 'auto'})`,
      `Approval Mode: ${trust.approvalMode || 'balanced'}`,
      `Sandbox Default: ${trust.sandboxDefault || 'local'}`,
      `Redact Secrets: ${trust.redactSecrets !== false ? 'true' : 'false'}`,
      `Tool Exposure: mode=${trust.toolExposureMode || 'governed'}, tier=${trust.capabilityTier || 'core'}`,
      `Schema: ${validation.ok ? 'valid' : 'invalid'}`,
      `Requirements: ${requirements.ok ? 'satisfied' : 'missing'} (${requirements.lines.length} evaluated)`,
    ];

    const scopedView = {
      profile,
      file,
      exists: existsSync(file),
      schemaValid: validation.ok,
      requirementsSatisfied: requirements.ok,
      config: redactConfigSecrets(normalized),
    };

    const rendered = render(args, `Zavorth config show [${profile}]`, lines, scopedView);
    return {
      ...rendered,
      ok: true,
      ...scopedView,
      lines,
    };
  }
  if (action === 'requirements') {
    const requirements = normalizeRequirements(((cfg as JsonObject).requirements || []) as unknown[]);
    const result = enforceRequirements(requirements);
    return render(args, 'Zavorth config requirements', result.lines, result);
  }
  if (action === 'managed') {
    return runManagedConfig(root, profile, cfg as JsonObject, args);
  }
  if (action === 'get') {
    const key = args[1] || '';
    const value = key ? getPath(cfg, key) : cfg;
    return render(args, 'Zavorth config', [`${key || 'config'}: ${safeString(redactConfigSecrets(value as JsonObject))}`], { key, value: redactConfigSecrets(value as JsonObject) });
  }
  if (action === 'set') {
    const key = args[1];
    const value = args.slice(2).filter((arg, index, list) => {
      if (arg.startsWith('--')) return false;
      return index === 0 || list[index - 1] !== '--profile';
    }).join(' ');
    if (!key || !value) return render(args, 'Zavorth config', ['Usage: zavorth config set <key> <value>'], { ok: false });
    const registered = findConfigSetting(key);
    if (registered) {
      const outcome = writeConfigSetting({
        root,
        settingId: registered.id,
        value,
        channel: 'cli',
        origin: 'operator',
        actorId: 'cli:config-set',
        sourceSurface: 'cli:config',
      });
      return render(args, 'Zavorth config', outcome.reasons, {
        ok: outcome.ok,
        status: outcome.status,
        rule: outcome.rule,
        settingId: outcome.settingId,
        previousValue: outcome.previousValue,
        newValue: outcome.newValue,
      });
    }
    const previousValue = getPath(cfg, key);
    setPath(cfg as JsonObject, key, value);
    const next = normalizeConfig(cfg as JsonObject, profile);
    const validation = validateConfigSchema(next);
    if (!validation.ok) return render(args, 'Zavorth config', ['Config schema validation failed.', ...validation.errors], { ok: false, errors: validation.errors });
    await writeJson(file, next);
    new ConfigWatchService({ projectRoot: root }).markWritten();
    new ConfigAuditLedger({ projectRoot: root }).append({
      eventType: 'config.set',
      field: key,
      previousValue: previousValue == null ? null : String(previousValue),
      newValue: value,
      channel: 'cli',
      origin: 'operator',
      actorId: 'cli:config-set',
      sourceSurface: 'cli:config',
      reason: 'Unregistered legacy config key written through the CLI.',
    });
    return render(args, 'Zavorth config', [`Set ${key}`, `Profile: ${profile}`], { ok: true, file, config: redactConfigSecrets(next) });
  }
  if (action === 'unset') {
    const key = args[1];
    if (!key) return render(args, 'Zavorth config', ['Usage: zavorth config unset <key>'], { ok: false });
    const registered = findConfigSetting(key);
    if (registered) {
      const outcome = writeConfigSetting({
        root,
        settingId: registered.id,
        value: registered.defaultValue,
        channel: 'cli',
        origin: 'operator',
        actorId: 'cli:config-unset',
        sourceSurface: 'cli:config',
      });
      return render(args, 'Zavorth config', outcome.reasons, {
        ok: outcome.ok,
        status: outcome.status,
        rule: outcome.rule,
        settingId: outcome.settingId,
        newValue: outcome.newValue,
      });
    }
    const previousValue = getPath(cfg, key);
    unsetPath(cfg as JsonObject, key);
    await writeJson(file, cfg);
    new ConfigWatchService({ projectRoot: root }).markWritten();
    new ConfigAuditLedger({ projectRoot: root }).append({
      eventType: 'config.set',
      field: key,
      previousValue: previousValue == null ? null : String(previousValue),
      newValue: null,
      channel: 'cli',
      origin: 'operator',
      actorId: 'cli:config-unset',
      sourceSurface: 'cli:config',
      reason: 'Unregistered legacy config key removed through the CLI.',
    });
    return render(args, 'Zavorth config', [`Unset ${key}`], { ok: true, file });
  }
  const normalized = normalizeConfig(cfg as JsonObject, profile);
  const validation = validateConfigSchema(normalized);
  const requirements = enforceRequirements(normalizeRequirements((normalized.requirements || []) as unknown[]));
  return render(args, 'Zavorth config', [
    existsSync(file) ? 'Config file exists.' : 'No config file yet.',
    `Profile: ${profile}`,
    `Schema: ${validation.ok ? 'valid' : 'invalid'}`,
    `Requirements: ${requirements.ok ? 'satisfied' : 'missing'}`,
    ...validation.errors,
    ...requirements.lines,
  ], { ok: validation.ok && requirements.ok, file, exists: existsSync(file), validation, requirements, config: redactConfigSecrets(normalized) });
}

export function configFileForProfile(root: string, profile: string): string {
  const safe = profile.replace(/[^a-z0-9._-]+/giu, '-').toLowerCase() || 'default';
  return safe === 'default'
    ? path.join(stateDir(root), 'cli-config.json')
    : path.join(stateDir(root), 'profiles', safe, 'cli-config.json');
}

export function defaultConfig(profile: string): JsonObject {
  return {
    version: 2,
    profile: { id: profile, mode: 'balanced' },
    provider: { name: '', model: '' },
    trust: { approvalMode: 'balanced', sandboxDefault: 'local', redactSecrets: true },
    requirements: [],
    managed: { enabled: false },
  };
}

export function normalizeConfig(value: JsonObject, profile: string): JsonObject {
  return {
    ...defaultConfig(profile),
    ...value,
    version: Number(value.version || 2),
    profile: { ...(defaultConfig(profile).profile as JsonObject), ...((value.profile || {}) as JsonObject), id: String(((value.profile || {}) as JsonObject).id || profile) },
    provider: { ...(defaultConfig(profile).provider as JsonObject), ...((value.provider || {}) as JsonObject) },
    trust: { ...(defaultConfig(profile).trust as JsonObject), ...((value.trust || {}) as JsonObject) },
    requirements: normalizeRequirements((value.requirements || []) as unknown[]),
    managed: { ...(defaultConfig(profile).managed as JsonObject), ...((value.managed || {}) as JsonObject) },
  };
}

export function validateConfigSchema(config: JsonObject): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (Number(config.version || 0) < 1) errors.push('version must be >= 1.');
  if (!config.profile || typeof config.profile !== 'object') errors.push('profile object is required.');
  if (!config.trust || typeof config.trust !== 'object') errors.push('trust object is required.');
  const trust = (config.trust || {}) as JsonObject;
  const approvalMode = String(trust.approvalMode || '');
  if (approvalMode && !['ask-every-time', 'balanced', 'trusted-local', 'manual', 'governed', 'speculative'].includes(approvalMode)) errors.push(`unknown trust.approvalMode: ${approvalMode}`);
  return { ok: errors.length === 0, errors };
}

export async function runConfigProfiles(root: string, args: string[]) {
  const action = args[1] || 'list';
  const dir = path.join(stateDir(root), 'profiles');
  await ensureDir(dir);
  if (action === 'create') {
    const profile = args[2] || readFlag(args, 'profile') || '';
    if (!profile) return render(args, 'Zavorth config profiles', ['Usage: zavorth config profile create <name>'], { ok: false });
    const file = configFileForProfile(root, profile);
    if (!existsSync(file)) await writeJson(file, defaultConfig(profile));
    return render(args, 'Zavorth config profiles', [`Created profile: ${profile}`, `File: ${file}`], { profile, file });
  }
  if (action === 'use') {
    const profile = args[2] || readFlag(args, 'profile') || '';
    if (!profile) return render(args, 'Zavorth config profiles', ['Usage: zavorth config profile use <name>'], { ok: false });
    await writeJson(path.join(stateDir(root), 'active-profile.json'), { profile, updatedAt: new Date().toISOString() });
    return render(args, 'Zavorth config profiles', [`Active profile: ${profile}`], { profile });
  }
  const profiles = ['default']
    .concat((await listAnyFiles(dir)).filter((entry) => existsSync(path.join(entry, 'cli-config.json'))).map((entry) => path.basename(entry)));
  const active = await readJson(path.join(stateDir(root), 'active-profile.json'), { profile: envString('ZAVORTH_PROFILE') || 'default' }) as JsonObject;
  return render(args, 'Zavorth config profiles', profiles.map((profile) => `${String(active.profile) === profile ? '*' : '-'} ${profile}`), { profiles, active: active.profile });
}

export async function runManagedConfig(root: string, profile: string, current: JsonObject, args: string[]) {
  const source = readFlag(args, 'file') || readFlag(args, 'url') || envString('ZAVORTH_MANAGED_CONFIG_URL') || '';
  const deploymentKey = readFlag(args, 'deployment-key') || secrets.get('ZAVORTH_DEPLOYMENT_KEY') || '';
  if (!source) return render(args, 'Zavorth managed config', ['Managed config source is missing. Use --file or --url.'], { ok: false });
  const payload = await loadManagedConfigSource(source);
  if (!payload.ok) return render(args, 'Zavorth managed config', [`Failed to load managed config: ${payload.reason}`], payload);
  const managed = payload.config;
  const expectedChecksum = String((managed.integrity as JsonObject | undefined)?.sha256 || readFlag(args, 'checksum') || '');
  const actualChecksum = sha256(Buffer.from(JSON.stringify(redactConfigSecrets(managed)), 'utf8'));
  if (expectedChecksum && expectedChecksum !== actualChecksum) {
    return render(args, 'Zavorth managed config', ['Checksum mismatch. Managed config was not applied.'], { ok: false, expectedChecksum, actualChecksum });
  }
  if (managed.deploymentKeyHash && deploymentKey && hashDeploymentKey(deploymentKey) !== managed.deploymentKeyHash) {
    return render(args, 'Zavorth managed config', ['Deployment key did not match managed config policy.'], { ok: false });
  }
  const next = normalizeConfig({ ...current, ...((managed.config || managed) as JsonObject), managed: { enabled: true, source: redactUrl(source), appliedAt: new Date().toISOString() } }, profile);
  const validation = validateConfigSchema(next);
  const requirements = enforceRequirements(normalizeRequirements((next.requirements || []) as unknown[]));
  const preview = previewConfigPolicy(current, next);
  if (!args.includes('--yes')) {
    return render(args, 'Zavorth managed config', ['Managed config preview only. Add --yes to apply.', ...preview.lines, ...requirements.lines], { dryRun: true, validation, requirements, preview, config: redactConfigSecrets(next) });
  }
  if (!validation.ok || !requirements.ok) {
    return render(args, 'Zavorth managed config', ['Managed config blocked by validation/requirements.', ...validation.errors, ...requirements.lines], { ok: false, validation, requirements });
  }
  await writeJson(configFileForProfile(root, profile), next);
  await appendJsonArray(path.join(stateDir(root), 'receipts', 'managed-config.json'), { id: idWithTime('managed-config'), profile, source: redactUrl(source), checksum: actualChecksum, appliedAt: new Date().toISOString() });
  return render(args, 'Zavorth managed config', ['Managed config applied.', ...preview.lines], { config: redactConfigSecrets(next), checksum: actualChecksum });
}

export async function loadManagedConfigSource(source: string): Promise<{ ok: boolean; config: JsonObject; reason?: string }> {
  try {
    if (/^https?:\/\//iu.test(source)) {
      const response = await fetch(source);
      if (!response.ok) return { ok: false, config: {}, reason: `http-${response.status}` };
      return { ok: true, config: await response.json() as JsonObject };
    }
    return { ok: true, config: await readJson(source, {}) as JsonObject };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[Zavorth Cli Live Namespaces] network request failed', error);
    return { ok: false, config: {}, reason: error instanceof Error ? err.message : String(error) };
  }
}

export function normalizeRequirements(value: unknown[]): Array<{ kind: string; name: string; required: boolean }> {
  return value.map((entry) => {
    if (typeof entry === 'string') return { kind: 'env', name: entry, required: true };
    const item = (entry || {}) as JsonObject;
    return { kind: String(item.kind || 'env'), name: String(item.name || item.id || ''), required: item.required !== false };
  }).filter((entry) => entry.name);
}

export function enforceRequirements(requirements: Array<{ kind: string; name: string; required: boolean }>): { ok: boolean; lines: string[]; missing: string[] } {
  const missing: string[] = [];
  for (const requirement of requirements) {
    if (!requirement.required) continue;
    if (requirement.kind === 'env' && !getEnv(requirement.name)) missing.push(requirement.name);
    if (requirement.kind === 'file' && !existsSync(requirement.name)) missing.push(requirement.name);
    if (requirement.kind === 'command') {
      // Command requirements are declared for the user; live command probing belongs in doctor.
    }
  }
  return {
    ok: missing.length === 0,
    missing,
    lines: requirements.length
      ? requirements.map((requirement) => `${missing.includes(requirement.name) ? 'missing' : 'ok'} ${requirement.kind}:${requirement.name}`)
      : ['No requirements declared.'],
  };
}

export function previewConfigPolicy(before: JsonObject, after: JsonObject): { lines: string[]; changed: string[] } {
  const keys = ['provider.name', 'provider.model', 'trust.approvalMode', 'trust.sandboxDefault', 'trust.redactSecrets'];
  const changed = keys.filter((key) => safeString(getPath(before, key)) !== safeString(getPath(after, key)));
  return {
    changed,
    lines: changed.length
      ? ['Policy/config changes:', ...changed.map((key) => `- ${key}: ${safeString(getPath(before, key))} -> ${safeString(getPath(after, key))}`)]
      : ['No policy-sensitive config changes detected.'],
  };
}

export function redactConfigSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactConfigSecrets);
  if (!value || typeof value !== 'object') return value;
  const out: JsonObject = {};
  for (const [key, item] of Object.entries(value as JsonObject)) {
    out[key] = /token|secret|password|api[_-]?key|deploymentkey/iu.test(key) ? '***' : redactConfigSecrets(item);
  }
  return out;
}

export function hashDeploymentKey(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
