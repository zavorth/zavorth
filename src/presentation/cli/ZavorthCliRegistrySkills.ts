import path from 'node:path';
import { loadSkillsYaml } from '../../shared/config/skillsGate.js';
import type { ZavorthCliFlags, ZavorthCliRuntime, CliExecutionResult, CliWriter } from './ZavorthCliContract.js';
import { SkillLocalRegistry } from '../../domain/ecosystem/skills/marketplace/SkillLocalRegistry.js';
import { SkillGitRegistry, getTrustedSkillGitDomains } from '../../domain/ecosystem/skills/marketplace/SkillGitRegistry.js';
import { envString } from '@zavorth/config/runtimeEnv';
import {
  handleSkillCatalog,
  handleList,
  handleSearchDiscover,
  handleSkillPreview,
  handleInfo,
  handleBrowse,
  handleScrape,
} from './skills/ZavorthCliSkillsCatalogHandler.js';
import {
  handleInstall,
  handleUpdate,
  handleOutdated,
  handleConflicts,
  handleRollback,
  handleRemove,
} from './skills/ZavorthCliSkillsLifecycleHandler.js';
import {
  handleSkillReceipt,
  handleSkillTrust,
  handlePublishPlan,
  handlePublish,
  handleSkillSign,
  handleSkillVerify,
  handleRegistryExport,
  handleAuth,
  handleBundle,
  handleAudit,
} from './skills/ZavorthCliSkillsSecurityHandler.js';

type RegistryCommandParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  args: string;
  writer: CliWriter;
};

export async function handleZavorthCliRegistrySkillsCommand(
  params: RegistryCommandParams,
): Promise<CliExecutionResult | null> {
  const { commandName, args, writer } = params;

  if (commandName !== 'skill' && commandName !== 'skills') {
    return null;
  }

  const tokens = String(args || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const subcommand =
    String(tokens[0] || '')
      .trim()
      .toLowerCase() || 'list';
  const rest = tokens.slice(1);
  const skillsDir = path.join(process.cwd(), 'skills');
  const registry = new SkillLocalRegistry();
  const gitRegistry = new SkillGitRegistry();

  if (subcommand === 'list') {
    return handleList(skillsDir, registry, writer);
  }
  if (subcommand === 'search' || subcommand === 'discover') {
    return handleSearchDiscover(rest, registry, writer);
  }
  if (subcommand === 'preview') {
    return handleSkillPreview(rest, writer);
  }
  if (subcommand === 'install') {
    return handleInstall(rest, skillsDir, registry, gitRegistry, writer);
  }
  if (subcommand === 'receipt' || subcommand === 'receipts') {
    return handleSkillReceipt(rest, writer);
  }
  if (subcommand === 'trust') {
    return handleSkillTrust(rest, writer);
  }
  if (subcommand === 'publish') {
    return handlePublish(rest, skillsDir, registry, gitRegistry, writer);
  }
  if (subcommand === 'publish-plan' || subcommand === 'plan-publish') {
    return handlePublishPlan(rest, skillsDir, writer);
  }
  if (subcommand === 'sign') {
    return handleSkillSign(rest, skillsDir, writer);
  }
  if (subcommand === 'verify') {
    return handleSkillVerify(rest, skillsDir, writer);
  }
  if (subcommand === 'registry-export' || subcommand === 'export-registry') {
    return handleRegistryExport(rest, skillsDir, writer);
  }
  if (subcommand === 'trusted-hosts' || subcommand === 'trusted-domains') {
    const domains = getTrustedSkillGitDomains();
    const lines = ['Trusted skill git hosts:', ...domains.map((d) => ` · ${d}`)];
    if (envString('ZAVORTH_SKILL_TRUSTED_DOMAINS') || loadSkillsYaml().trustedDomains) {
      lines.push(`(extra via skills.trustedDomains / ZAVORTH_SKILL_TRUSTED_DOMAINS)`);
    }
    writer.line(lines.join('\n'));
    return { ok: true, handled: true, output: lines, error: null };
  }
  if (subcommand === 'info') {
    return handleInfo(rest, registry, writer);
  }
  if (subcommand === 'update') {
    return handleUpdate(rest, skillsDir, registry, gitRegistry, writer);
  }
  if (subcommand === 'rollback') {
    return handleRollback(rest, registry, writer);
  }
  if (subcommand === 'outdated') {
    return handleOutdated(writer);
  }
  if (subcommand === 'conflicts') {
    return handleConflicts(writer);
  }
  if (subcommand === 'auth') {
    return handleAuth(rest, writer);
  }
  if (subcommand === 'bundle') {
    return handleBundle(rest, writer);
  }
  if (subcommand === 'remove' || subcommand === 'uninstall') {
    return handleRemove(rest, skillsDir, registry, writer);
  }
  if (subcommand === 'audit') {
    return handleAudit(writer);
  }
  if (subcommand === 'browse') {
    return handleBrowse(rest, writer);
  }
  if (subcommand === 'scrape') {
    return handleScrape(rest, writer);
  }
  if (subcommand === 'catalog') {
    return handleSkillCatalog(rest, writer);
  }

  const helpText = [
    'Skills + discovery (brand-agnostic)',
    '',
    'Daily path:',
    '  1) zavorth skill search <query> [--remote] [--llm]   Find skills (local by default)',
    '  2) zavorth skill preview <source>            Dry-run plan (no write)',
    '  3) zavorth skill install <source> --consent  Apply after review',
    '  4) zavorth skill receipt                     Install receipts',
    '',
    'Remote skill catalog (optional HTTPS JSON; SSRF-guarded):',
    '  zavorth skill catalog refresh [--url <https-url>]',
    '  zavorth skill catalog list [query]',
    '  zavorth skill catalog show <id>',
    '  zavorth skill catalog install <id> --consent',
    '  env ZAVORTH_SKILL_CATALOG_URL=https://…/catalog.json',
    '',
    'Trust (evidence-based; no competitor allowlists):',
    '  zavorth skill trust',
    '  zavorth skill trust add domain github.com/my-org/',
    '  zavorth skill trust add publisher @my-team',
    '  env ZAVORTH_SKILL_TRUST_PROFILE=safe|daily|power',
    '',
    'Signing / registry ops (operator):',
    '  zavorth skill sign <skill-dir> --key <secret>|env ZAVORTH_SKILL_SIGNING_KEY',
    '  zavorth skill verify <skill-dir>',
    '  zavorth skill publish-plan <skill-dir> [--repo url] [--out path]',
    '  zavorth skill publish <name> --dry-run [--repo url]  (alias of publish-plan)',
    '  zavorth skill registry-export [--out path] [--base-url url]',
    '  zavorth skill trusted-hosts',
    '',
    'Also:',
    '  zavorth skill list | info | remove | publish | audit',
    '  zavorth skill discover <query>               Alias of search',
    '',
    'Workers (agent mesh — same product surface as agent_manager tool):',
    '  Use the agent tool agent_manager with actions:',
    '    workers | health | invoke | route | scan | register',
    '  env ZAVORTH_TOOL_EXPOSURE_PROFILE=daily-ops   keeps mesh tools visible',
    '',
    'Docs: docs/product/skills-universal-install.md',
    '      docs/product/workers-mesh.md',
    '      docs/product/skill-registry-ops.md',
  ].join('\n');
  writer.line(helpText);
  return { ok: true, handled: true, output: [helpText], error: null };
}
