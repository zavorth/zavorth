import fs from 'node:fs';
import path from 'node:path';
import type { CliExecutionResult, CliWriter } from '../ZavorthCliContract.js';
import { formatCliSuccessEventCard } from '../ZavorthCliEventCards.js';
import { SkillLocalRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillLocalRegistry.js';
import { SkillGitRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillGitRegistry.js';
import { validateSkillPackage } from '../../../domain/ecosystem/skills/marketplace/SkillPackageValidator.js';
import {
  scanSkillForSecurity,
  recordAuditLog,
  getSkillPermissions,
} from '../../../domain/ecosystem/skills/marketplace/SkillMarketplaceSecurity.js';
import { SkillRollback } from '../../../domain/ecosystem/skills/marketplace/SkillRollback.js';
import { SkillDependencyResolver } from '../../../domain/ecosystem/skills/marketplace/SkillDependencyResolver.js';
import { SkillUpdateChecker } from '../../../domain/ecosystem/skills/marketplace/SkillUpdateChecker.js';
import { detectConflicts } from '../../../domain/ecosystem/skills/marketplace/SkillConflictDetector.js';
import { asErrorLike } from '../../../utils/errorLike';
import { SkillInstallPipelineService } from '../../../domain/ecosystem/application/SkillInstallPipelineService.js';

function cleanup(dir: string): void {
  try {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

export async function handleInstall(
  rest: string[],
  skillsDir: string,
  registry: SkillLocalRegistry,
  gitRegistry: SkillGitRegistry,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill install <id|git-url|file-path> [--consent] [--only <name>]');
    return { ok: false, handled: true, output: [], error: 'Missing skill source' };
  }

  const source = rest[0];
  const installAll = rest.includes('--all');
  const consent = rest.includes('--consent') || rest.includes('--yes') || rest.includes('-y');
  const force = rest.includes('--force');
  const specificSkill =
    rest.find((a) => a.startsWith('--only='))?.split('=')[1] ||
    (rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : undefined) ||
    rest.find((a) => !a.startsWith('--') && a !== source) ||
    undefined;

  // Preferred path: pipeline preview/apply with explicit consent.
  if (!installAll) {
    const pipeline = new SkillInstallPipelineService({ gitRegistry });
    if (!consent) {
      const plan = pipeline.preview({ source, skillId: specificSkill });
      const body = [
        pipeline.formatPlanText(plan),
        '',
        'Install not applied (consent required).',
        `Re-run: zavorth skill install ${source}${specificSkill ? ` --only ${specificSkill}` : ''} --consent`,
      ].join('\n');
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    const receipt = await pipeline.apply({
      source,
      skillId: specificSkill,
      consent: true,
      force,
    });
    const body = pipeline.formatReceiptText(receipt);
    if (receipt.status === 'applied' || receipt.status === 'partial') {
      writer.line(formatCliSuccessEventCard({ title: 'Skill install', body }));
      return { ok: true, handled: true, output: [body], error: null };
    }
    writer.error(body);
    return { ok: false, handled: true, output: [body], error: receipt.reason };
  }

  if (source.endsWith('.zip') || source.endsWith('.tar.gz') || source.endsWith('.tgz')) {
    const result = await gitRegistry.installFromUrl(source);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Installed', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  if (
    source.startsWith('http://') ||
    source.startsWith('https://') ||
    source.startsWith('git@') ||
    source.startsWith('npm:')
  ) {
    try {
      const { tmpDir, skills } = gitRegistry.discoverSkills(source);

      if (skills.length === 0) {
        cleanup(tmpDir);
        writer.error('No valid skills found in repository (missing SKILL.md or manifest.json)');
        return { ok: false, handled: true, output: [], error: 'No skills found' };
      }

      const onlySkill =
        rest.find((a) => a.startsWith('--only='))?.split('=')[1] ||
        (rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : undefined);

      const toInstall = onlySkill ? skills.filter((s) => s.name === onlySkill) : skills;
      if (toInstall.length === 0) {
        cleanup(tmpDir);
        writer.error(`Skill "${onlySkill}" not found in repository`);
        return { ok: false, handled: true, output: [], error: `Not found: ${onlySkill}` };
      }

      const depResolver = new SkillDependencyResolver();
      const lines: string[] = [];
      const dataDir = path.join(process.cwd(), 'data');

      if (installAll) {
        for (const s of toInstall) {
          const depCheck = depResolver.checkDependencies(s.dir);
          if (!depCheck.allResolved && depCheck.missing.length > 0) {
            lines.push(`  Dependencies for ${s.name}:`);
            for (const dep of depCheck.missing) {
              const status = dep.resolved ? 'auto-install' : 'not found';
              lines.push(`    - ${dep.name} (${dep.constraint}) [${status}]`);
            }
            if (depCheck.circular.length > 0) {
              lines.push(`  WARNING: Circular dependencies detected: ${depCheck.circular.join(', ')}`);
            }
            lines.push('');
          }

          const security = scanSkillForSecurity(s.dir);
          const permissions = getSkillPermissions(s.dir);

          if (security.riskLevel === 'blocked') {
            const blocking = security.issues
              .filter((i) => i.severity === 'error')
              .map((i) => i.message)
              .join('; ');
            lines.push(`  BLOCKED: ${s.name} - ${blocking}`);
            recordAuditLog(
              {
                timestamp: new Date().toISOString(),
                action: 'install',
                skillId: s.name,
                version: s.version,
                source,
                riskLevel: security.riskLevel,
                issues: security.issues.length,
                user: 'cli',
                approved: false,
              },
              dataDir,
            );
            continue;
          }

          if (security.riskLevel === 'high' || security.riskLevel === 'medium') {
            lines.push(`  WARNING [${security.riskLevel}]: ${s.name}`);
            for (const issue of security.issues.filter((i) => i.severity === 'warn' || i.severity === 'error')) {
              lines.push(`    - ${issue.message}`);
            }
            if (security.recommendations.length > 0) {
              lines.push(`    Recommendation: ${security.recommendations[0]}`);
            }
          }

          lines.push(`  Permissions: ${permissions.join(', ') || 'read-only'}`);
          lines.push(`  GPG verified: ${security.gpgVerified ? 'yes' : 'no'}`);

          const result = gitRegistry.installSkillFromDir(s.dir, source, s.name);
          if (result.success) {
            lines.push(`  ${result.message}`);
            recordAuditLog(
              {
                timestamp: new Date().toISOString(),
                action: 'install',
                skillId: s.name,
                version: s.version,
                source,
                riskLevel: security.riskLevel,
                issues: security.issues.length,
                user: 'cli',
                approved: true,
              },
              dataDir,
            );
          } else {
            lines.push(`  Failed: ${s.name} - ${result.message}`);
            recordAuditLog(
              {
                timestamp: new Date().toISOString(),
                action: 'install',
                skillId: s.name,
                version: s.version,
                source,
                riskLevel: security.riskLevel,
                issues: security.issues.length,
                user: 'cli',
                approved: false,
              },
              dataDir,
            );
          }
        }
        cleanup(tmpDir);
        const body = [`Installed ${lines.filter((r) => r.startsWith('  ')).length} skill(s):`, '', ...lines].join('\n');
        writer.line(body);
        return { ok: true, handled: true, output: [body], error: null };
      }

      if (skills.length === 1 || specificSkill) {
        const skillDir = specificSkill
          ? skills.find((s) => s.name === specificSkill)?.dir || skills[0].dir
          : skills[0].dir;
        const result = gitRegistry.installSkillFromDir(skillDir, source, specificSkill);
        cleanup(tmpDir);
        if (result.success) {
          writer.line(formatCliSuccessEventCard({ title: 'Installed', body: result.message }));
          return { ok: true, handled: true, output: [result.message], error: null };
        }
        writer.error(result.message);
        return { ok: false, handled: true, output: [], error: result.message };
      }

      lines.length = 0;
      lines.push(`Found ${skills.length} skills in repository:`);
      lines.push('');
      skills.forEach((s, i) => {
        lines.push(`  ${i + 1}. ${s.name} v${s.version}${s.description ? ` · ${s.description}` : ''}`);
      });
      lines.push('');
      lines.push('Install all:  zavorth skill install <url> --all');
      lines.push('Install one:  zavorth skill install <url> <skill-name>');
      lines.push('');
      lines.push('To install a specific skill, run:');
      for (const s of skills) {
        lines.push(`  zavorth skill install ${source} ${s.name}`);
      }

      cleanup(tmpDir);
      const body = lines.join('\n');
      writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const msg = `Git clone failed: ${err instanceof Error ? err.message : String(err)}`;
      writer.error(msg);
      return { ok: false, handled: true, output: [], error: msg };
    }
  }

  if (path.isAbsolute(source) || source.includes('/') || source.includes('\\')) {
    if (!fs.existsSync(source)) {
      writer.error(`Path not found: ${source}`);
      return { ok: false, handled: true, output: [], error: `Path not found: ${source}` };
    }
    const validation = validateSkillPackage(source);
    if (!validation.valid) {
      writer.error(`Invalid skill package: ${validation.errors.join(', ')}`);
      return { ok: false, handled: true, output: [], error: validation.errors.join(', ') };
    }
    const skillId = validation.manifest!.name;
    const targetDir = path.join(skillsDir, skillId);
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    fs.cpSync(source, targetDir, { recursive: true });
    registry.addEntry(validation.manifest!, 'file', source);
    registry.markInstalled(skillId);
    const msg = `Installed "${skillId}" v${validation.manifest!.version} from local path`;
    writer.line(formatCliSuccessEventCard({ title: 'Installed', body: msg }));
    return { ok: true, handled: true, output: [msg], error: null };
  }

  const entry = registry.getEntry(source);
  if (entry && entry.sourceUrl && entry.source === 'git') {
    const result = gitRegistry.installFromRepo(entry.sourceUrl, source);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Installed', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  const targetDir = path.join(skillsDir, source);
  if (fs.existsSync(targetDir)) {
    const msg = `Skill "${source}" is already installed at skills/${source}/`;
    writer.line(msg);
    return { ok: true, handled: true, output: [msg], error: null };
  }

  writer.error(`Skill "${source}" not found in registry. Install from a Git URL or local path.`);
  writer.line('  zavorth skill install https://github.com/user/repo');
  writer.line('  zavorth skill install /path/to/skill');
  return { ok: false, handled: true, output: [], error: `Unknown skill: ${source}` };
}

export function handleUpdate(
  rest: string[],
  skillsDir: string,
  registry: SkillLocalRegistry,
  gitRegistry: SkillGitRegistry,
  writer: CliWriter,
): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill update <skill-id>');
    return { ok: false, handled: true, output: [], error: 'Missing skill id' };
  }

  const entry = registry.getEntry(rest[0]);
  if (!entry) {
    writer.error(`Skill "${rest[0]}" not found in marketplace.`);
    return { ok: false, handled: true, output: [], error: `Not found: ${rest[0]}` };
  }

  if (!entry.installedAt) {
    writer.error(`Skill "${rest[0]}" is not installed.`);
    return { ok: false, handled: true, output: [], error: 'Not installed' };
  }

  if (entry.source === 'git' && entry.sourceUrl) {
    const result = gitRegistry.installFromRepo(entry.sourceUrl, entry.id);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Updated', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  const msg = `Skill "${entry.id}" is a local skill. Update manually by re-running: zavorth skill publish ${entry.id}`;
  writer.line(msg);
  return { ok: true, handled: true, output: [msg], error: null };
}

export function handleOutdated(writer: CliWriter): CliExecutionResult {
  const checker = new SkillUpdateChecker();
  const outdated = checker.findOutdated();

  if (outdated.length === 0) {
    writer.line('All installed skills are up to date.');
    return { ok: true, handled: true, output: ['All up to date.'], error: null };
  }

  const lines = [`${outdated.length} skill(s) have updates available:`];
  lines.push('');
  for (const s of outdated) {
    lines.push(`  ${s.id}: ${s.installedVersion} -> ${s.availableVersion}`);
    lines.push(`    Update: zavorth skill update ${s.id}`);
  }

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleConflicts(writer: CliWriter): CliExecutionResult {
  const skillsDir = path.join(process.cwd(), 'skills');
  if (!fs.existsSync(skillsDir)) {
    writer.line('No skills directory found.');
    return { ok: true, handled: true, output: ['No skills.'], error: null };
  }

  const result = detectConflicts(skillsDir);
  if (!result.hasConflicts) {
    writer.line('No conflicts detected between installed skills.');
    return { ok: true, handled: true, output: ['No conflicts.'], error: null };
  }

  const lines = [`${result.conflicts.length} conflict(s) detected:`];
  lines.push('');
  for (const c of result.conflicts) {
    const icon = c.severity === 'error' ? '✗' : '⚠';
    lines.push(`  ${icon} ${c.type}: ${c.skill1} <-> ${c.skill2}`);
    lines.push(`    ${c.detail}`);
  }

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleRollback(rest: string[], registry: SkillLocalRegistry, writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    const rollback = new SkillRollback();
    const backups = rollback.listBackups();
    if (backups.length === 0) {
      writer.line('No backups available for rollback.');
      return { ok: true, handled: true, output: ['No backups.'], error: null };
    }
    const lines = ['Available backups:'];
    for (const b of backups) {
      lines.push(`  ${b.skillId} v${b.version} (${b.backedUpAt})`);
    }
    lines.push('');
    lines.push('Usage: zavorth skill rollback <skill-name>');
    lines.push('       zavorth skill rollback <skill-name> --version <version>');
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  const rollback = new SkillRollback();
  const query = rest[0];
  const versionFlag = rest.indexOf('--version');
  const targetVersion = versionFlag >= 0 ? rest[versionFlag + 1] : undefined;

  const skillId = rollback.findSkillByName(query) || registry.getEntry(query)?.id || query;

  if (targetVersion) {
    const result = rollback.rollbackToVersion(skillId, targetVersion);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Rolled back', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  const backups = rollback.getBackupsForSkill(skillId);
  if (backups.length === 0) {
    writer.error(`No backups found for "${skillId}".`);
    return { ok: false, handled: true, output: [], error: `No backups: ${skillId}` };
  }

  if (backups.length === 1) {
    const result = rollback.rollback(skillId);
    if (result.success) {
      writer.line(formatCliSuccessEventCard({ title: 'Rolled back', body: result.message }));
      return { ok: true, handled: true, output: [result.message], error: null };
    }
    writer.error(result.message);
    return { ok: false, handled: true, output: [], error: result.message };
  }

  const lines = [`Multiple versions available for "${skillId}":`];
  lines.push('');
  backups.forEach((b, i) => {
    lines.push(`  ${i + 1}. v${b.version} (${b.backedUpAt})`);
  });
  lines.push('');
  lines.push('Pick a version:');
  for (const b of backups) {
    lines.push(`  zavorth skill rollback ${skillId} --version ${b.version}`);
  }

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleRemove(
  rest: string[],
  skillsDir: string,
  registry: SkillLocalRegistry,
  writer: CliWriter,
): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill remove <skill-id>');
    return { ok: false, handled: true, output: [], error: 'Missing skill id' };
  }

  const skillId = rest[0];
  const resolvedSkillsDir = path.resolve(skillsDir);
  const targetDir = path.resolve(path.join(skillsDir, skillId));
  if (!targetDir.startsWith(resolvedSkillsDir + path.sep) && targetDir !== resolvedSkillsDir) {
    writer.error(`Refusing to remove path outside skills directory: ${skillId}`);
    return { ok: false, handled: true, output: [], error: 'Path traversal blocked' };
  }
  if (!fs.existsSync(targetDir)) {
    writer.error(`Skill "${skillId}" is not installed.`);
    return { ok: false, handled: true, output: [], error: 'Not installed' };
  }

  fs.rmSync(targetDir, { recursive: true, force: true });
  registry.markUninstalled(skillId);
  const msg = `Removed "${skillId}" from skills/`;
  writer.line(formatCliSuccessEventCard({ title: 'Removed', body: msg }));
  return { ok: true, handled: true, output: [msg], error: null };
}
