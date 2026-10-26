import fs from 'node:fs';
import path from 'node:path';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../ZavorthCliContract.js';
import { ZavorthPackageManifestValidator } from '../../../contracts/package/ZavorthPackageManifestValidator.js';
import { PackageSettingsService } from '../../../domain/ecosystem/package-manifests/PackageSettingsService.js';
import { PackageCatalogSearchService } from '../../../domain/ecosystem/package-manifests/PackageCatalogSearchService.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { paintCliBadge, paintCliDivider } from '../ZavorthCliVisualTheme.js';
import { runPlugins } from '../plugins/ZavorthCliPluginsNamespace.js';
import { handleInstall } from '../skills/ZavorthCliSkillsLifecycleHandler.js';
import { handlePublish, handleSkillVerify } from '../skills/ZavorthCliSkillsSecurityHandler.js';
import { SkillLocalRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillLocalRegistry.js';
import { SkillGitRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillGitRegistry.js';
import { loadDiskProviderPlugins } from '../../../domain/providers/infrastructure/plugins/PluginLoader.js';

type ParsedConfigArgs = {
  packageId: string | null;
  manifestPath: string | null;
  sets: Array<[string, string]>;
};

function parseConfigArgs(tokens: string[]): ParsedConfigArgs {
  const parsed: ParsedConfigArgs = { packageId: null, manifestPath: null, sets: [] };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === '--manifest') {
      parsed.manifestPath = tokens[index + 1] ?? null;
      index += 1;
      continue;
    }
    if (token === '--set') {
      const pair = tokens[index + 1] ?? '';
      const separator = pair.indexOf('=');
      if (separator > 0) {
        parsed.sets.push([pair.slice(0, separator), pair.slice(separator + 1)]);
      }
      index += 1;
      continue;
    }
    if (token.startsWith('-')) {
      continue;
    }
    if (!parsed.packageId) {
      parsed.packageId = token;
    }
  }
  return parsed;
}

function renderForm(
  form: ReturnType<PackageSettingsService['buildSettingsForm']>,
  stored: Record<string, string | number | boolean>,
): string[] {
  const lines: string[] = [];
  lines.push(paintCliBadge(`PACKAGE SETTINGS — ${form.packageId}`, 'brand'));
  lines.push(paintCliDivider(60, 'muted'));
  if (form.fields.length === 0) {
    lines.push(TerminalTheme.colors.dim('This package declares no settings.'));
    return lines;
  }
  for (const field of form.fields) {
    const markers = [
      field.required ? 'required' : 'optional',
      field.type,
    ].join(' · ');
    lines.push(` ${TerminalTheme.symbols.dot} ${TerminalTheme.colors.bold(field.id)} — ${field.label}`);
    lines.push(`   ${TerminalTheme.colors.dim(`${markers}${field.description ? ` — ${field.description}` : ''}`)}`);
    const value = stored[field.id];
    if (value !== undefined) {
      lines.push(`   ${TerminalTheme.colors.secondary(`current: ${String(value)}`)}`);
    }
    if (field.type === 'select' && field.options.length > 0) {
      lines.push(`   ${TerminalTheme.colors.dim(`choices: ${field.options.map((option) => option.value).join(', ')}`)}`);
    }
  }
  lines.push(paintCliDivider(60, 'muted'));
  return lines;
}

function usage(): string[] {
  return [
    'Usage:',
    '  zavorth package search <query> [--json]',
    '  zavorth package install <spec> [--kind skill|capability|provider|channel] [--dir <dir>] [--yes]',
    '  zavorth package publish <path> [--kind skill] [--dry-run]',
    '  zavorth package verify <id-or-path> [--kind skill]',
    '  zavorth package config <id> --manifest <path> [--set key=value ...]',
    '',
    '  search       One query across capabilities, skills, providers and channels.',
    '  install      Same install path the agent tool uses (skill dir, plugin path/URL/marketplace, provider --dir).',
    '  publish      Publish a skill package; capabilities ship through the curated catalog.',
    '  verify       Validate an installed package (capability) or a skill package.',
    '  config       <id> is the package identifier from the manifest (UPC).',
    '  --manifest   Path to the package manifest JSON (UPC).',
    '  --set        Apply a setting; secret-typed values go to the vault, only the vault reference is stored.',
    '',
    'Without --set, config renders the settings form and current values.',
  ];
}

function readValueFlag(args: string[], name: string): string | null {
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && index + 1 < args.length) {
    return args[index + 1] ?? null;
  }
  const inline = args.find((token) => token.startsWith(`--${name}=`));
  if (inline) {
    return inline.slice(name.length + 3);
  }
  return null;
}

function stripValueFlags(args: string[], names: string[]): string[] {
  const kept: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    const match = names.find((name) => token === `--${name}` || token.startsWith(`--${name}=`));
    if (match && token === `--${match}`) {
      i += 1;
      continue;
    }
    if (match) continue;
    kept.push(token);
  }
  return kept;
}

const PLUGIN_MANIFEST_FILES = ['manifest.json', 'zavorth.plugin.json', 'plugin.json'];

function detectTargetKind(spec: string): 'skill' | 'capability' | null {
  if (!spec || spec.includes('://') || spec.startsWith('marketplace:')) {
    return 'capability';
  }
  const dir = path.resolve(process.cwd(), spec);
  if (fs.existsSync(path.join(dir, 'SKILL.md'))) {
    return 'skill';
  }
  if (PLUGIN_MANIFEST_FILES.some((file) => fs.existsSync(path.join(dir, file)))) {
    return 'capability';
  }
  return null;
}

function delegatedToNamespace(result: { exitCode: number; output: string }): CliExecutionResult {
  const ok = result.exitCode === 0;
  return {
    ok,
    handled: true,
    output: [result.output],
    error: ok ? null : result.output,
  };
}

function renderSearch(result: ReturnType<PackageCatalogSearchService['search']>): string[] {
  const lines: string[] = [];
  lines.push(paintCliBadge(`PACKAGE SEARCH — ${result.query}`, 'brand'));
  lines.push(paintCliDivider(60, 'muted'));
  if (result.rows.length === 0) {
    lines.push(TerminalTheme.colors.dim(`No packages matched "${result.query}".`));
  } else {
    const kinds = ['capability', 'skill', 'provider', 'channel'] as const;
    for (const kind of kinds) {
      const rows = result.rows.filter((row) => row.kind === kind);
      if (rows.length === 0) continue;
      lines.push(` ${TerminalTheme.colors.bold(`${kind} (${rows.length})`)}`);
      for (const row of rows) {
        const description = row.description ? ` — ${row.description}` : '';
        lines.push(`   ${TerminalTheme.symbols.dot} ${row.id}${TerminalTheme.colors.dim(description)}`);
      }
    }
  }
  for (const finding of result.findings) {
    lines.push(TerminalTheme.colors.dim(`note: ${finding}`));
  }
  lines.push(paintCliDivider(60, 'muted'));
  return lines;
}

export async function handleZavorthPackageCliCommand(params: {
  args: string[];
  flags: ZavorthCliFlags;
  writer: CliWriter;
  searchService?: PackageCatalogSearchService;
}): Promise<CliExecutionResult> {
  const subCommand = (params.args[0] || '').trim().toLowerCase();
  if (subCommand === 'search') {
    const query = params.args.slice(1).find((token) => !token.startsWith('-')) ?? '';
    const result = (params.searchService ?? new PackageCatalogSearchService()).search(query);
    if (params.flags.json) {
      const body = JSON.stringify(result, null, 2);
      params.writer.line(body);
      return result.ok
        ? { ok: true, handled: true, output: [body], error: null }
        : { ok: false, handled: true, output: [body], error: result.findings.join(' ') };
    }
    const lines = renderSearch(result);
    params.writer.line(lines.join('\n'));
    return result.ok
      ? { ok: true, handled: true, output: lines, error: null }
      : { ok: false, handled: true, output: lines, error: result.findings.join(' ') };
  }
  if (subCommand === 'install') {
    const rawArgs = params.args.slice(1);
    const dir = readValueFlag(rawArgs, 'dir');
    if (dir) {
      const result = await loadDiskProviderPlugins({ customDir: dir });
      const body = JSON.stringify({ installed: result.loaded, failed: result.failed });
      params.writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    const kindFlag = readValueFlag(rawArgs, 'kind');
    const forwardArgs = stripValueFlags(rawArgs, ['kind', 'dir']);
    const spec = forwardArgs.find((token) => !token.startsWith('-')) ?? '';
    if (!spec) {
      const lines = usage();
      params.writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: 'install requires a package spec.' };
    }
    const kind = kindFlag ?? detectTargetKind(spec) ?? 'capability';
    const skillsDir = path.join(process.cwd(), 'skills');
    if (kind === 'skill') {
      return handleInstall(forwardArgs, skillsDir, new SkillLocalRegistry(), new SkillGitRegistry(), params.writer);
    }
    if (kind === 'provider') {
      const lines = ['Provider packages install from a directory: zavorth package install --dir <dir>.'];
      params.writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: lines[0] };
    }
    if (kind === 'channel') {
      const lines = ['Channels are runtime adapters, not installable packages. Configure them with: zavorth channels.'];
      params.writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: lines[0] };
    }
    const delegated = await runPlugins(process.cwd(), ['install', ...forwardArgs]);
    return delegatedToNamespace(delegated);
  }

  if (subCommand === 'verify') {
    const rawArgs = params.args.slice(1);
    const kindFlag = readValueFlag(rawArgs, 'kind');
    const forwardArgs = stripValueFlags(rawArgs, ['kind']);
    const spec = forwardArgs.find((token) => !token.startsWith('-')) ?? '';
    if (!spec) {
      const lines = usage();
      params.writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: 'verify requires a package id or path.' };
    }
    const skillsDir = path.join(process.cwd(), 'skills');
    const kind = kindFlag ?? detectTargetKind(spec) ?? (fs.existsSync(path.join(skillsDir, spec)) ? 'skill' : 'capability');
    if (kind === 'skill') {
      return handleSkillVerify([spec], skillsDir, params.writer);
    }
    const delegated = await runPlugins(process.cwd(), ['doctor', spec, ...forwardArgs.slice(1)]);
    return delegatedToNamespace(delegated);
  }

  if (subCommand === 'publish') {
    const rawArgs = params.args.slice(1);
    const kindFlag = readValueFlag(rawArgs, 'kind');
    const forwardArgs = stripValueFlags(rawArgs, ['kind']);
    const spec = forwardArgs.find((token) => !token.startsWith('-')) ?? '';
    if (!spec) {
      const lines = usage();
      params.writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: 'publish requires a package path.' };
    }
    const kind = kindFlag ?? detectTargetKind(spec);
    if (kind === 'skill') {
      const skillsDir = path.join(process.cwd(), 'skills');
      return handlePublish(forwardArgs, skillsDir, new SkillLocalRegistry(), new SkillGitRegistry(), params.writer);
    }
    const lines = [
      'Capability packages ship through the curated catalog: add the entry under plugin-catalog/ in the repository.',
      'Skill packages publish with: zavorth package publish <skill-dir>.',
    ];
    params.writer.line(lines.join('\n'));
    return { ok: false, handled: true, output: lines, error: lines[0] };
  }

  if (subCommand !== 'config') {
    const lines = usage();
    const out = lines.join('\n');
    params.writer.line(out);
    return { ok: false, handled: true, output: lines, error: 'Unknown package subcommand.' };
  }

  const parsed = parseConfigArgs(params.args.slice(1));
  if (!parsed.packageId || !parsed.manifestPath) {
    const lines = usage();
    const out = lines.join('\n');
    params.writer.line(out);
    return { ok: false, handled: true, output: lines, error: 'Package id and --manifest are required.' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(parsed.manifestPath, 'utf8')) as unknown;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, handled: true, output: [], error: `Could not read manifest: ${message}` };
  }

  const validation = ZavorthPackageManifestValidator.validate(raw);
  if (!validation.valid || !validation.manifest) {
    const lines = [...validation.errors];
    const out = lines.join('\n');
    params.writer.error(out);
    return { ok: false, handled: true, output: lines, error: 'Invalid package manifest.' };
  }
  if (validation.manifest.id !== parsed.packageId) {
    return {
      ok: false,
      handled: true,
      output: [],
      error: `Manifest id "${validation.manifest.id}" does not match requested package "${parsed.packageId}".`,
    };
  }

  const service = PackageSettingsService.getDefault();
  const form = service.buildSettingsForm(validation.manifest);
  const storedBefore = service.getStoredSettings(validation.manifest.id);

  if (parsed.sets.length === 0) {
    if (params.flags.json) {
      const body = JSON.stringify({ form, stored: storedBefore }, null, 2);
      params.writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    const lines = renderForm(form, storedBefore);
    params.writer.line(lines.join('\n'));
    return { ok: true, handled: true, output: lines, error: null };
  }

  const values: Record<string, string> = {};
  for (const [key, value] of parsed.sets) {
    values[key] = value;
  }

  try {
    const stored = await service.applySettingsValues(validation.manifest, values);
    if (params.flags.json) {
      const body = JSON.stringify({ applied: values, stored }, null, 2);
      params.writer.line(body);
      return { ok: true, handled: true, output: [body], error: null };
    }
    const lines = renderForm(form, stored);
    params.writer.line(lines.join('\n'));
    return { ok: true, handled: true, output: lines, error: null };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, handled: true, output: [], error: message };
  }
}
