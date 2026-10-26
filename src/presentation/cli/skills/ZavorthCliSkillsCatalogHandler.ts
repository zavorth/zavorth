import fs from 'node:fs';
import path from 'node:path';
import type { CliExecutionResult, CliWriter } from '../ZavorthCliContract.js';
import { collapseWhitespace } from '../../../i18n/caseInsensitiveReplace.js';
import { SkillLocalRegistry } from '../../../domain/ecosystem/skills/marketplace/SkillLocalRegistry.js';
import { SkillDependencyResolver } from '../../../domain/ecosystem/skills/marketplace/SkillDependencyResolver.js';
import { SkillInstallPipelineService } from '../../../domain/ecosystem/application/SkillInstallPipelineService.js';
import { SkillWorkerDiscoveryService } from '../../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';
import { SkillRemoteCatalogService } from '../../../domain/ecosystem/application/SkillRemoteCatalogService.js';
import { WorkerMeshService } from '../../../application/services/WorkerMeshService.js';

export async function handleSkillCatalog(rest: string[], writer: CliWriter): Promise<CliExecutionResult> {
  const action = String(rest[0] || 'list')
    .trim()
    .toLowerCase();
  const catalog = new SkillRemoteCatalogService({ projectRoot: process.cwd() });
  const hasConsent = rest.includes('--consent') || rest.includes('--yes') || rest.includes('-y');

  if (action === 'refresh') {
    let url: string | undefined;
    const urlIdx = rest.findIndex((t) => t === '--url');
    if (urlIdx >= 0 && rest[urlIdx + 1]) url = rest[urlIdx + 1];
    const refreshed = await catalog.refreshRemote({ url });
    const lines = [
      refreshed.ok ? 'Skill catalog refreshed.' : 'Skill catalog refresh failed.',
      ...refreshed.findings.map((f) => `  ${f}`),
      refreshed.cachePath ? `  cache: ${refreshed.cachePath}` : null,
      refreshed.url ? `  url: ${refreshed.url}` : null,
      `  entries: ${refreshed.entries.length}`,
    ].filter(Boolean) as string[];
    writer.line(lines.join('\n'));
    return { ok: refreshed.ok, handled: true, output: lines, error: refreshed.ok ? null : lines.join('\n') };
  }

  if (action === 'list' || action === 'ls') {
    const query = rest
      .slice(1)
      .filter((t) => !t.startsWith('--'))
      .join(' ')
      .trim();
    const listed = catalog.list({
      query: query || undefined,
      includeRemote: true,
      includeExample: true,
    });
    const body = listed.formatText();
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (action === 'show' || action === 'info') {
    const id = String(rest[1] || '').trim();
    if (!id) {
      const msg = 'Usage: zavorth skill catalog show <id>';
      writer.error(msg);
      return { ok: false, handled: true, output: [msg], error: msg };
    }
    const shown = catalog.show(id, { includeExample: true });
    const body = shown.formatText();
    writer.line(body);
    return { ok: shown.ok, handled: true, output: [body], error: shown.ok ? null : body };
  }

  if (action === 'install') {
    const id = String(rest[1] || '').trim();
    if (!id) {
      const msg = 'Usage: zavorth skill catalog install <id> --consent';
      writer.error(msg);
      return { ok: false, handled: true, output: [msg], error: msg };
    }
    if (!hasConsent) {
      const preview = catalog.previewInstall(id);
      const lines = [
        preview.entry ? `Catalog entry: ${preview.entry.id} → ${preview.entry.source}`
          : `Catalog entry not found: ${id}`,
        'Consent required — no install performed.',
        `Re-run: zavorth skill catalog install ${id} --consent`,
        preview.plan ? `Preview skill: ${preview.plan.skillName || preview.plan.skillId || '—'} risks=${preview.plan.risks.length}`
          : null,
      ].filter(Boolean) as string[];
      writer.line(lines.join('\n'));
      return { ok: false, handled: true, output: lines, error: lines.join('\n') };
    }
    const installed = await catalog.installById(id, { consent: true });
    let capabilityNote: string | null = null;
    if (installed.ok && installed.entry) {
      try {
        const { CuratedCapabilityBroker } = await import('../../../domain/ecosystem/application/CuratedCapabilityBroker.js');
        const registration = new CuratedCapabilityBroker({ projectRoot: process.cwd() }).registerCuratedEntry(installed.entry);
        capabilityNote = `  registered as capability namespace: ${registration.namespace} (${registration.capabilityCount} capabilities)`;
      } catch (error: unknown) {
        capabilityNote = `  (capability registration skipped: ${(error as Error).message})`;
      }
    }
    const lines = [
      installed.message,
      installed.entry ? `  source: ${installed.entry.source}` : null,
      installed.receipt ? `  receipt: ${installed.receipt.id} status=${installed.receipt.status}` : null,
      capabilityNote,
      ...installed.findings.map((f) => `  ${f}`),
    ].filter(Boolean) as string[];
    writer.line(lines.join('\n'));
    return {
      ok: installed.ok,
      handled: true,
      output: lines,
      error: installed.ok ? null : lines.join('\n'),
    };
  }

  const help = [
    'Skill catalog commands:',
    '  zavorth skill catalog refresh [--url <https-url>]',
    '  zavorth skill catalog list [query]',
    '  zavorth skill catalog show <id>',
    '  zavorth skill catalog install <id> --consent',
    '',
    'Env: ZAVORTH_SKILL_CATALOG_URL',
    'Example fixture: config/skill-catalog.example.json',
  ].join('\n');
  writer.line(help);
  return { ok: true, handled: true, output: [help], error: null };
}

export function handleList(skillsDir: string, registry: SkillLocalRegistry, writer: CliWriter): CliExecutionResult {
  const lines: string[] = [];

  const localSkills: string[] = [];
  if (fs.existsSync(skillsDir)) {
    for (const dir of fs.readdirSync(skillsDir)) {
      const fullPath = path.join(skillsDir, dir);
      if (fs.statSync(fullPath).isDirectory() && fs.existsSync(path.join(fullPath, 'SKILL.md'))) {
        localSkills.push(dir);
      }
    }
  }

  if (localSkills.length === 0 && registry.listInstalled().length === 0) {
    lines.push('No skills installed.');
    lines.push('');
    lines.push('Install a skill:  zavorth skill install <id>');
    lines.push('Browse available: zavorth skill search <query>');
    const body = lines.join('\n');
    writer.line(body);
    return { ok: true, handled: true, output: [body], error: null };
  }

  if (localSkills.length > 0) {
    lines.push('Installed Skills:');
    lines.push('');
    for (const dir of localSkills) {
      try {
        const skillPath = path.join(skillsDir, dir, 'SKILL.md');
        const content = fs.readFileSync(skillPath, 'utf-8');
        const descMatch = content.match(/description:\s*(.+)/i);
        const description = descMatch ? descMatch[1].trim().replace(/['"]/g, '') : '';
        const manifestPath = path.join(skillsDir, dir, 'manifest.json');
        let version = '';
        if (fs.existsSync(manifestPath)) {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
          version = manifest.version ? ` v${manifest.version}` : '';
        }
        lines.push(`  ${dir}${version}${description ? ` · ${description}` : ''}`);
      } catch {
        lines.push(`  ${dir}`);
      }
    }
  }

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export async function handleSearchDiscover(
  rest: string[],
  registry: SkillLocalRegistry,
  writer: CliWriter,
): Promise<CliExecutionResult> {
  const remote = rest.includes('--remote');
  const useLlm = rest.includes('--llm') || rest.includes('--use-llm');
  const query = rest
    .filter((t) => t !== '--remote' && t !== '--llm' && t !== '--use-llm')
    .join(' ')
    .trim();
  if (!query) {
    writer.error('Usage: zavorth skill search <query> [--remote] [--llm]');
    return { ok: false, handled: true, output: [], error: 'Missing query' };
  }

  const discovery = new SkillWorkerDiscoveryService({
    registry,
    mesh: new WorkerMeshService(),
  });
  const result = await discovery.discover({
    query,
    remote,
    useLlm,
    includeWorkers: true,
    scanWorkspace: true,
    limit: 15,
  });
  const body = result.formatText();
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleSkillPreview(rest: string[], writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill preview <source> [--only <name>]');
    return { ok: false, handled: true, output: [], error: 'Missing skill source' };
  }
  const source = rest[0];
  const only =
    rest.find((a) => a.startsWith('--only='))?.split('=')[1] ||
    (rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : undefined);
  const pipeline = new SkillInstallPipelineService();
  const plan = pipeline.preview({ source, skillId: only });
  const body = pipeline.formatPlanText(plan);
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export function handleInfo(rest: string[], registry: SkillLocalRegistry, writer: CliWriter): CliExecutionResult {
  if (rest.length === 0) {
    writer.error('Usage: zavorth skill info <skill-id>');
    return { ok: false, handled: true, output: [], error: 'Missing skill id' };
  }

  const entry = registry.getEntry(rest[0]);
  if (!entry) {
    writer.error(`Skill "${rest[0]}" not found in marketplace.`);
    return { ok: false, handled: true, output: [], error: `Not found: ${rest[0]}` };
  }

  const depResolver = new SkillDependencyResolver();
  const installedDir = path.join(process.cwd(), 'skills', entry.id);
  const depCheck = fs.existsSync(installedDir) ? depResolver.checkDependencies(installedDir) : null;

  const lines = [
    `  Name:        ${entry.name}`,
    `  Version:     ${entry.version}`,
    `  Author:      ${entry.author}`,
    `  Description: ${entry.description}`,
    `  Category:    ${entry.category}`,
    `  Tags:        ${entry.tags.join(', ') || 'none'}`,
    `  Source:      ${entry.source}${entry.sourceUrl ? ` (${entry.sourceUrl})` : ''}`,
    `  Installed:   ${entry.installedAt || 'no'}`,
    `  Trust:       ${entry.trustLevel}`,
    depCheck ? `  Dependencies: ${depCheck.installed.length} installed, ${depCheck.missing.length} missing` : null,
    `  Downloads:   ${entry.downloads}`,
    `  Rating:      ${entry.rating.toFixed(1)}`,
    `  Checksum:    ${entry.checksum}`,
  ];

  const body = lines.join('\n');
  writer.line(body);
  return { ok: true, handled: true, output: [body], error: null };
}

export async function handleBrowse(rest: string[], writer: CliWriter): Promise<CliExecutionResult> {
  const query = rest.join(' ').trim();
  if (!query) {
    writer.error('Usage: zavorth skill browse <query>');
    writer.line('');
    writer.line('Examples:');
    writer.line('  zavorth skill browse obsidian');
    writer.line('  zavorth skill browse "data analysis tool"');
    writer.line('  zavorth skill browse web scraping');
    return { ok: false, handled: true, output: [], error: 'Missing query' };
  }

  const { SkillBrowserService } = await import('../../../domain/ecosystem/skills/marketplace/SkillBrowserService.js');
  const { SkillAutoApproval } = await import('../../../domain/ecosystem/skills/marketplace/SkillAutoApproval.js');

  const dataDir = path.join(process.cwd(), 'data', 'runtime', 'skill-browser');
  const browser = new SkillBrowserService({ dataDir });
  const autoApproval = new SkillAutoApproval({
    dataDir: path.join(process.cwd(), 'data', 'runtime', 'skill-approval'),
  });

  // Add default sources
  browser.addSource({
    id: 'github-zavorth-skills',
    name: 'GitHub Zavorth Skills',
    type: 'github-topic',
    baseUrl: 'https://api.github.com',
    config: { topic: 'zavorth-skill' },
    enabled: true,
    priority: 1,
  });

  browser.addSource({
    id: 'npm-zavorth-skills',
    name: 'npm Zavorth Skills',
    type: 'npm-registry',
    baseUrl: 'https://registry.npmjs.org',
    enabled: true,
    priority: 2,
  });

  writer.line(`Browsing skills for: "${query}"`);

  const result = await browser.search({
    query,
    useSemanticMatch: true,
    totalLimit: 20,
  });

  if (result.entries.length === 0) {
    writer.line('No skills found.');
    if (result.sourcesFailed.length > 0) {
      writer.line('');
      writer.line('Sources that failed:');
      for (const failed of result.sourcesFailed) {
        writer.line(`  - ${failed.sourceId}: ${failed.error}`);
      }
    }
    return { ok: true, handled: true, output: ['No skills found'], error: null };
  }

  writer.line('');
  writer.line(`Found ${result.entries.length} skills (${result.durationMs}ms):`);
  writer.line('');

  for (const entry of result.entries.slice(0, 10)) {
    const approval = autoApproval.evaluateApproval({
      id: entry.id,
      sourceUrl: entry.installUrl,
      publisher: entry.author,
    });

    const statusIcon = approval.autoApproved ? '✅' : '⏳';
    writer.line(`  ${statusIcon} ${entry.name} v${entry.version}`);
    writer.line(`     ${entry.description.slice(0, 80)}${entry.description.length > 80 ? '...' : ''}`);
    writer.line(`     Author: ${entry.author} | Tags: ${entry.tags.slice(0, 3).join(', ')}`);
    writer.line(`     Install: ${entry.installUrl}`);
    if (approval.autoApproved) {
      writer.line(`     Auto-approved: ${approval.reason}`);
    } else {
      writer.line(`     Requires approval: ${approval.reason}`);
    }
    writer.line('');
  }

  if (result.entries.length > 10) {
    writer.line(`... and ${result.entries.length - 10} more skills.`);
  }

  return { ok: true, handled: true, output: [`${result.entries.length} skills found`], error: null };
}

export async function handleScrape(rest: string[], writer: CliWriter): Promise<CliExecutionResult> {
  const url = rest[0]?.trim();
  if (!url) {
    writer.error('Usage: zavorth skill scrape <url>');
    writer.line('');
    writer.line('Examples:');
    writer.line('  zavorth skill scrape https://github.com/user/skill-repo');
    writer.line('  zavorth skill scrape https://example.com/skills/my-skill');
    return { ok: false, handled: true, output: [], error: 'Missing URL' };
  }

  const { SkillWebScraper } = await import('../../../domain/ecosystem/skills/marketplace/SkillWebScraper.js');
  const { SkillAutoApproval } = await import('../../../domain/ecosystem/skills/marketplace/SkillAutoApproval.js');

  const scraper = new SkillWebScraper();
  const autoApproval = new SkillAutoApproval({
    dataDir: path.join(process.cwd(), 'data', 'runtime', 'skill-approval'),
  });

  writer.line(`Scraping: ${url}`);

  const result = await scraper.scrape(url);

  if (!result.success) {
    writer.error(`Scraping failed: ${result.error}`);
    return { ok: false, handled: true, output: [], error: result.error || 'Scraping failed' };
  }

  const skill = result.skill;
  if (!skill) {
    writer.line('No skill information found on this page.');
    return { ok: true, handled: true, output: ['No skill info found'], error: null };
  }

  writer.line('');
  writer.line('=== Scraped Skill Information ===');
  writer.line('');
  writer.line(`Name: ${skill.name}`);
  writer.line(`Description: ${skill.description || 'N/A'}`);
  writer.line(`Author: ${skill.author}`);
  writer.line(`Tags: ${skill.tags.join(', ') || 'N/A'}`);
  writer.line(`Source: ${skill.sourceUrl}`);

  if (skill.installUrls.length > 0) {
    writer.line('');
    writer.line('Install URLs found:');
    for (const installUrl of skill.installUrls) {
      const approval = autoApproval.evaluateApproval({
        id: collapseWhitespace(skill.name.toLowerCase(), '-'),
        sourceUrl: installUrl.url,
        publisher: skill.author,
      });

      const statusIcon = approval.autoApproved ? '✅' : '⏳';
      writer.line(`  ${statusIcon} [${installUrl.type}] ${installUrl.label}`);
      writer.line(`     URL: ${installUrl.url}`);
      if (approval.autoApproved) {
        writer.line(`     Auto-approved: ${approval.reason}`);
      } else {
        writer.line(`     Requires approval: ${approval.reason}`);
      }
    }
  }

  if (Object.keys(skill.metadata).length > 0) {
    writer.line('');
    writer.line('Metadata:');
    for (const [key, value] of Object.entries(skill.metadata)) {
      writer.line(`  ${key}: ${value}`);
    }
  }

  writer.line('');
  writer.line('To install, use: zavorth skill install <install-url>');

  return { ok: true, handled: true, output: [JSON.stringify(skill)], error: null };
}
