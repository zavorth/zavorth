import fs from 'node:fs';
import { loadSkillsYaml } from '../../../shared/config/skillsGate.js';
import { yamlFirst } from '../../../shared/config/yamlPrecedence.js';
import path from 'node:path';
import type { CliExecutionResult, CliWriter } from '../ZavorthCliContract.js';
import { formatCliSuccessEventCard } from '../ZavorthCliEventCards.js';
import { SkillLocalRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillLocalRegistry.js';
import { SkillGitRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillGitRegistry.js';
import { validateSkillPackage } from '../../../domain/ecosystem/skills/marketplace/SkillPackageValidator.js';
import { signSkillPackage, getAuditLog } from '../../../domain/ecosystem/skills/marketplace/SkillMarketplaceSecurity.js';
import { SkillRegistryOpsService } from '../../../domain/ecosystem/application/SkillRegistryOpsService.js';
import { SkillBundleManager } from '../../../domain/ecosystem/skills/marketplace/SkillBundle.js';
import { setAuthToken, removeAuthToken } from '../../../domain/ecosystem/skills/marketplace/SkillAuth.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { SkillInstallPipelineService } from '../../../domain/ecosystem/application/SkillInstallPipelineService.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

export function resolveSkillDirArg(token: string, skillsDir: string): string {
  const raw = String(token || '').trim();
  if (!raw) return '';
  if (path.isAbsolute(raw) || raw.includes('/') || raw.includes('\\') || raw.startsWith('.')) {
    return path.resolve(raw);
  }
  const underSkills = path.join(skillsDir, raw);
  if (fs.existsSync(underSkills)) return underSkills;
  return path.resolve(raw);
}

export function handleSkillReceipt(rest: string[], writer: CliWriter): CliExecutionResult {
  const pipeline = new SkillInstallPipelineService();
  const id = rest[0]?.trim();
  if (id) {
    const one = pipeline.getReceipt(id);
    if (!one) {
      writer.error(`Receipt not found: ${id}`);
      return { ok: false, handled: true, output: [], error: 'not found' };
    }
    const body = pipeline.formatReceiptText(one);
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }
  const list = pipeline.listReceipts(15);
  if (list.length === 0) {
    writer.line('No skill install receipts yet.');
    return { ok: true, handled: true, output: ['No skill install receipts yet.'], error: null };
  }
  const lines = ['Recent skill install receipts:', ...list.map((r) => `  ${r.id}  ${r.status}  ${r.skillId || '—'}`)];
  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleSkillTrust(rest: string[], writer: CliWriter): CliExecutionResult {
  const pipeline = new SkillInstallPipelineService();
  const trust = pipeline.getTrustService();
  const sub = String(rest[0] || 'show').toLowerCase();

  if (sub === 'add') {
    const kindRaw = String(rest[1] || '').toLowerCase();
    const pattern = rest.slice(2).join(' ').trim();
    const kind =
      kindRaw === 'domain' || kindRaw === 'publisher' || kindRaw === 'registry' || kindRaw === 'registry-prefix'
        ? kindRaw === 'registry'
          ? 'registry-prefix'
          : kindRaw
        : null;
    if (!kind || !pattern) {
      writer.error('Usage: zavorth skill trust add <domain|publisher|registry> <pattern>');
      return { ok: false, handled: true, output: [], error: 'usage' };
    }
    try {
      const entry = trust.addOwnerTrusted({ kind: kind as 'domain' | 'publisher' | 'registry-prefix', pattern });
      const body = `Added owner-trusted ${entry.kind}: ${entry.pattern} (id=${entry.id})`;
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      writer.error(err.message);
      return { ok: false, handled: true, output: [], error: err.message };
    }
  }

  if (sub === 'remove') {
    const key = rest.slice(1).join(' ').trim();
    if (!key) {
      writer.error('Usage: zavorth skill trust remove <id|pattern>');
      return { ok: false, handled: true, output: [], error: 'usage' };
    }
    const ok = trust.removeOwnerTrusted(key);
    const body = ok ? `Removed owner-trusted entry matching ${key}` : `No owner-trusted entry for ${key}`;
    writer.line(body);
    return { ok, handled: true, output: [body], error: ok ? null : 'not found' };
  }

  const entries = trust.listOwnerTrusted();
  const lines = [
    `Skill trust profile: ${trust.getProfile()} (env ZAVORTH_SKILL_TRUST_PROFILE=safe|daily|power)`,
    'Owner-trusted entries (generic; no competitor brands required):',
    ...(entries.length
      ? entries.map((e) => ` · [${e.kind}] ${e.pattern}  id=${e.id}`)
      : ['  (none — remote sources need consent under daily/safe)']),
    '',
    'Add: zavorth skill trust add domain github.com/my-org/',
    'Add: zavorth skill trust add publisher @my-team',
  ];
  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleSkillSign(rest: string[], skillsDir: string, writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill sign <skill-dir|skills/name> [--key <secret>]  (or ZAVORTH_SKILL_SIGNING_KEY)');
    return { ok: false, handled: true, output: [], error: 'Missing skill directory' };
  }
  const skillDir = resolveSkillDirArg(rest[0], skillsDir);
  const keyIdx = rest.indexOf('--key');
  const key = (keyIdx >= 0 ? rest[keyIdx + 1] : '') || String(secrets.get('ZAVORTH_SKILL_SIGNING_KEY') || '').trim();
  if (!fs.existsSync(skillDir)) {
    writer.error(`Skill directory not found: ${skillDir}`);
    return { ok: false, handled: true, output: [], error: 'Not found' };
  }
  if (!key) {
    writer.error('Missing signing key. Pass --key or set ZAVORTH_SKILL_SIGNING_KEY.');
    return { ok: false, handled: true, output: [], error: 'Missing key' };
  }
  const result = signSkillPackage(skillDir, key);
  if (!result.ok) {
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }
  writer.line(formatCliSuccessEventCard({ title: 'Signed', body: result.message }));
  return { ok: true, handled: true, output: [result.message], error: null };
}

export function handleSkillVerify(rest: string[], skillsDir: string, writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill verify <skill-dir|skills/name>');
    return { ok: false, handled: true, output: [], error: 'Missing skill directory' };
  }
  const skillDir = resolveSkillDirArg(rest[0], skillsDir);
  if (!fs.existsSync(skillDir)) {
    writer.error(`Skill directory not found: ${skillDir}`);
    return { ok: false, handled: true, output: [], error: 'Not found' };
  }
  const ops = new SkillRegistryOpsService({ skillsDir });
  const report = ops.verify(skillDir);
  const lines = [
    `Skill verify: ${report.path}`,
    `  packageValid: ${report.packageValid}`,
    `  signature: ${report.signature.mode} ok=${report.signature.ok} (${report.signature.message})`,
    `  security: risk=${report.security.riskLevel} signedFlag=${report.security.gpgVerified} issues=${report.security.issues}`,
    report.ok ? '  result: PASS' : '  result: FAIL',
  ];
  if (!report.packageValid && report.packageErrors.length) {
    lines.push(`  errors: ${report.packageErrors.join('; ')}`);
  }
  writer.line(lines.join('\n'));
  return { ok: report.ok, handled: true, output: lines, error: report.ok ? null : 'verify failed' };
}

export function handleRegistryExport(rest: string[], skillsDir: string, writer: CliWriter): CliExecutionResult {
  const outIdx = rest.indexOf('--out');
  const baseIdx = rest.indexOf('--base-url');
  const outPath =
    (outIdx >= 0 ? rest[outIdx + 1] : '') ||
    path.join(process.cwd(), 'data', 'runtime', 'skill-registry', 'index.json');
  const baseUrl = baseIdx >= 0 ? rest[baseIdx + 1] : loadSkillsYaml().registryUrl || yamlFirst(null, envString('ZAVORTH_SKILL_REGISTRY_URL'), 'ZAVORTH_SKILL_REGISTRY_URL', 'skills.registryUrl', (raw) => raw.trim(), '') || undefined;
  const ops = new SkillRegistryOpsService({ skillsDir });
  const written = ops.writeIndex(outPath, { registryBaseUrl: baseUrl || null });
  if (!written.ok) {
    writer.error((written as { ok: false; message: string }).message);
    return { ok: false, handled: true, output: [], error: (written as { ok: false; message: string }).message };
  }
  const msg = `Registry index exported: ${written.path} (${written.count} skill(s))`;
  writer.line(formatCliSuccessEventCard({ title: 'Registry export', body: msg }));
  return { ok: true, handled: true, output: [msg], error: null };
}

export function handlePublishPlan(rest: string[], skillsDir: string, writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill publish-plan <skill-dir|name> [--repo <url>] [--out path]');
    return { ok: false, handled: true, output: [], error: 'Missing skill directory' };
  }
  const skillDir = resolveSkillDirArg(rest[0], skillsDir);
  if (!fs.existsSync(skillDir)) {
    writer.error(`Skill directory not found: ${skillDir}`);
    return { ok: false, handled: true, output: [], error: 'Not found' };
  }
  const repoIdx = rest.indexOf('--repo');
  const outIdx = rest.indexOf('--out');
  const repoUrl = repoIdx >= 0 ? rest[repoIdx + 1] : loadSkillsYaml().publishRepo || yamlFirst(null, envString('ZAVORTH_SKILL_PUBLISH_REPO'), 'ZAVORTH_SKILL_PUBLISH_REPO', 'skills.publishRepo', (raw) => raw.trim(), '') || undefined;
  const outPath =
    (outIdx >= 0 ? rest[outIdx + 1] : '') ||
    path.join(process.cwd(), 'data', 'runtime', 'skill-registry', 'publish-plan.json');

  const ops = new SkillRegistryOpsService({ skillsDir });
  const written = ops.writePublishPlan(outPath, { skillDir, repoUrl: repoUrl || null });
  if (written.ok === false) {
    writer.error((written as { ok: false; message: string }).message || 'publish-plan failed');
    return { ok: false, handled: true, output: [], error: (written as { ok: false; message: string }).message || 'failed' };
  }
  const plan = written.plan;
  const lines = [
    `Publish plan (dry-run): ${plan.skillId || plan.skillDir}`,
    `  ok: ${plan.ok}  wouldPush: ${plan.wouldPush}  signed: ${plan.signed} (${plan.signatureMode})`,
    `  packageValid: ${plan.packageValid}  risk: ${plan.riskLevel}`,
    `  repo: ${plan.repoUrl || '(none)'}  allowed: ${plan.repoAllowed}`,
    `  artifact: ${written.path}`,
    ...plan.messages.map((m) => `  · ${m}`),
    ...(plan.nextSteps.length ? ['  next:', ...plan.nextSteps.map((s) => `    · ${s}`)] : []),
  ];
  writer.line(lines.join('\n'));
  return {
    ok: plan.ok,
    handled: true,
    output: lines,
    error: plan.ok ? null : 'publish plan not ready',
  };
}

export function handlePublish(
  rest: string[],
  skillsDir: string,
  registry: SkillLocalRegistry,
  gitRegistry: SkillGitRegistry,
  writer: CliWriter,
): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill publish <skill-dir> [--repo <url>] [--output <dir>] [--dry-run]');
    return { ok: false, handled: true, output: [], error: 'Missing skill directory' };
  }

  const skillDirName = rest[0];
    const dryRun =
      rest.includes('--dry-run') ||
      rest.includes('--plan') ||
      yamlFirst(
        loadSkillsYaml().publishDryRun ?? null,
        envString('ZAVORTH_SKILL_PUBLISH_DRY_RUN'),
        'ZAVORTH_SKILL_PUBLISH_DRY_RUN',
        'skills.publishDryRun',
        (raw) => raw.trim() === '1',
        false,
      );
  if (dryRun) {
    // Reuse publish-plan path (no git push / no local register).
    const planArgs = rest.filter((t) => t !== '--dry-run' && t !== '--plan');
    return handlePublishPlan(planArgs, skillsDir, writer);
  }

  const repoIdx = rest.indexOf('--repo');
  const repoUrl = repoIdx >= 0 ? rest[repoIdx + 1] : undefined;
  const outputIdx = rest.indexOf('--output');
  const outputDir = outputIdx >= 0 ? rest[outputIdx + 1] : undefined;

  const localPath = resolveSkillDirArg(skillDirName, skillsDir);
  if (!fs.existsSync(localPath)) {
    writer.error(`Skill directory not found: ${skillDirName}`);
    return { ok: false, handled: true, output: [], error: `Not found: ${skillDirName}` };
  }

  const validation = validateSkillPackage(localPath);
  if (!validation.valid) {
    writer.error(`Cannot publish: ${validation.errors.join(', ')}`);
    return { ok: false, handled: true, output: [], error: validation.errors.join(', ') };
  }

  for (const warning of validation.warnings) {
    writer.line(`Warning: ${warning}`);
  }

  // Pre-flight host allowlist before any live git push.
  if (repoUrl) {
    const ops = new SkillRegistryOpsService({ skillsDir });
    const plan = ops.planPublish({ skillDir: localPath, repoUrl });
    if (!plan.repoAllowed) {
      writer.error(plan.messages.find((m) => /not in the trusted|Rejected/i.test(m)) || 'Repo not allowed');
      writer.line('Tip: zavorth skill publish-plan <dir> --repo <url>  (dry-run artifact)');
      return { ok: false, handled: true, output: [], error: 'repo not allowed' };
    }
    if (!plan.signed) {
      writer.line('Warning: package is unsigned. Prefer: zavorth skill sign <dir> before publish.');
    }
    const result = gitRegistry.publishToRepo(localPath, repoUrl);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Published', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  if (outputDir) {
    const targetDir = path.join(outputDir, validation.manifest!.name);
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    fs.cpSync(localPath, targetDir, { recursive: true });
    const msg = `Exported "${validation.manifest!.name}" v${validation.manifest!.version} to ${targetDir}`;
    writer.line(formatCliSuccessEventCard({ title: 'Exported', body: msg }));
    return { ok: true, handled: true, output: [msg], error: null };
  }

  registry.addEntry(validation.manifest!, 'local', null);
  const msg = `Registered "${validation.manifest!.name}" v${validation.manifest!.version} in local marketplace`;
  writer.line(formatCliSuccessEventCard({ title: 'Published', body: msg }));
  return { ok: true, handled: true, output: [msg], error: null };
}

export function handleAuth(rest: string[], writer: CliWriter): CliExecutionResult {
  if (rest.length < 2) {
    writer.error('Usage: zavorth skill auth <host> <token> | zavorth skill auth remove <host>');
    return { ok: false, handled: true, output: [], error: 'Missing arguments' };
  }

  const action = rest[0];
  const host = rest[1];

  if (action === 'remove') {
    removeAuthToken(process.cwd(), host);
    writer.line(`Removed auth token for ${host}`);
    return { ok: true, handled: true, output: [`Removed auth for ${host}`], error: null };
  }

  setAuthToken(process.cwd(), host, rest[2] || '');
  writer.line(`Auth token set for ${host}`);
  return { ok: true, handled: true, output: [`Auth set for ${host}`], error: null };
}

export function handleBundle(rest: string[], writer: CliWriter): CliExecutionResult {
  const bundleManager = new SkillBundleManager();
  const action = rest[0] || 'list';

  if (action === 'list') {
    const bundles = bundleManager.listBundles();
    if (bundles.length === 0) {
      writer.line('No bundles created yet.');
      writer.line('Create one: zavorth skill bundle create <id> <name> <skill1,skill2,...>');
      return { ok: true, handled: true, output: ['No bundles.'], error: null };
    }
    const lines = ['Bundles:'];
    for (const b of bundles) {
      lines.push(`  ${b.id} - ${b.name}: ${b.skills.join(', ')}`);
    }
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (action === 'create' && rest.length >= 3) {
    const id = rest[1];
    const name = rest[2];
    const skillIds = rest[3]?.split(',') || [];
    const bundle = bundleManager.createBundle(id, name, '', skillIds);
    writer.line(`Bundle "${bundle.id}" created with ${bundle.skills.length} skill(s)`);
    return { ok: true, handled: true, output: [`Bundle created: ${bundle.id}`], error: null };
  }

  if (action === 'show' && rest[1]) {
    const bundle = bundleManager.getBundle(rest[1]);
    if (!bundle) {
      writer.error(`Bundle "${rest[1]}" not found.`);
      return { ok: false, handled: true, output: [], error: `Not found: ${rest[1]}` };
    }
    const lines = [`Bundle: ${bundle.name} (${bundle.id})`, `Skills: ${bundle.skills.join(', ')}`];
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  writer.error('Usage: zavorth skill bundle list | create <id> <name> <skills> | show <id>');
  return { ok: false, handled: true, output: [], error: 'Invalid bundle command' };
}

export function handleAudit(writer: CliWriter): CliExecutionResult {
  const dataDir = path.join(process.cwd(), 'data');
  const entries = getAuditLog(dataDir, 20);

  if (entries.length === 0) {
    writer.line('No audit entries yet. Install some skills first.');
    return { ok: true, handled: true, output: ['No audit entries.'], error: null };
  }

  const lines = [`Last ${entries.length} audit entries:`];
  lines.push('');
  for (const e of entries.reverse()) {
    const status = e.approved ? '✓' : '✗';
    lines.push(`  ${status} [${e.timestamp}] ${e.action} "${e.skillId}" v${e.version}`);
    lines.push(`    Source: ${e.source} | Risk: ${e.riskLevel} | Issues: ${e.issues}`);
  }

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}
