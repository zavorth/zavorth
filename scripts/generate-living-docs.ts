/**
 * Living Documentation Generator
 *
 * Generates and verifies synchronized documentation directly from TypeScript
 * contracts and authoritative JSON catalogs:
 *   1. docs/cli/commands-reference.md  <- bin/lib/cli-commands.json
 *   2. docs/providers/catalog-reference.md <- UniversalProviderCatalog.ts
 *   3. docs/guides/user-guide.md <- Canonical UX workflows
 *
 * Usage:
 *   npx tsx scripts/generate-living-docs.ts          (generate/write documentation)
 *   npx tsx scripts/generate-living-docs.ts --check  (verify, exit 1 on drift)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNIVERSAL_PROVIDER_CATALOG, type ProviderCatalogEntry } from '../src/domain/providers/catalog/UniversalProviderCatalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

interface CliCommandFlag {
  name: string;
  description: string;
  valueType: string;
}

interface CliCommandEntry {
  id: string;
  aliases?: string[];
  summary: string;
  category: string;
  jsonCapable: boolean;
  flags: CliCommandFlag[];
}

const MULTIMODAL_PROVIDERS = new Set([
  'openai',
  'anthropic',
  'anthropic-direct',
  'anthropic-vertex',
  'bedrock-claude',
  'gemini',
  'google-genai',
]);

function formatFlags(flags: CliCommandFlag[]): string {
  if (!flags || flags.length === 0) {
    return 'None';
  }
  return flags.map((f) => `\`--${f.name}\` (${f.valueType}): ${f.description}`).join('<br>');
}

function generateCliReference(commands: CliCommandEntry[]): string {
  const categories: Record<string, CliCommandEntry[]> = {};
  for (const cmd of commands) {
    const cat = cmd.category || 'other';
    if (!categories[cat]) {
      categories[cat] = [];
    }
    categories[cat].push(cmd);
  }

  const categoryTitles: Record<string, string> = {
    core: 'Core & Lifecycle Commands',
    config: 'Configuration & Onboarding',
    system: 'System Health & Diagnostics',
    operator: 'Operator & Task Execution',
    'approvals-trust': 'Trust, Security & Approvals',
    'channels-memory': 'Channels, Mesh & Memory',
    'models-providers': 'AI Models & Providers',
    other: 'General Commands',
  };

  const lines: string[] = [
    '# Zavorth CLI Command Reference',
    '',
    '> **Living Documentation**: Automatically generated from canonical schemas (`bin/lib/cli-commands.json`). Do not edit directly.',
    '',
    `Total cataloged CLI capabilities: **${commands.length}**`,
    '',
    '## Quick Navigation',
    '',
  ];

  for (const cat of Object.keys(categories)) {
    const title = categoryTitles[cat] || cat;
    lines.push(`- [${title}](#${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')})`);
  }
  lines.push('');

  for (const [cat, catCommands] of Object.entries(categories)) {
    const title = categoryTitles[cat] || cat;
    lines.push(`## ${title}`);
    lines.push('');
    lines.push('| Command | Aliases | Description | Flags |');
    lines.push('| :--- | :--- | :--- | :--- |');

    catCommands.sort((a, b) => a.id.localeCompare(b.id));
    for (const cmd of catCommands) {
      const aliasStr = cmd.aliases && cmd.aliases.length > 0 ? cmd.aliases.map((a) => `\`${a}\``).join(', ') : '-';
      const flagsStr = formatFlags(cmd.flags);
      lines.push(`| \`zavorth ${cmd.id}\` | ${aliasStr} | ${cmd.summary} | ${flagsStr} |`);
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

function generateProviderReference(catalog: ProviderCatalogEntry[]): string {
  const categories: Record<string, ProviderCatalogEntry[]> = {};
  for (const p of catalog) {
    if (!categories[p.category]) {
      categories[p.category] = [];
    }
    categories[p.category].push(p);
  }

  const categoryLabels: Record<string, string> = {
    cloud: 'Global Cloud AI Providers',
    silicon: 'Silicon & Hardware Acceleration Providers',
    asian_global: 'Asian Global AI Providers',
    search_rag: 'Search, Embeddings & RAG Providers',
    local: 'Local Offline Inference Providers',
    aggregator: 'Multi-Model Aggregators & Gateways',
  };

  const lines: string[] = [
    '# Zavorth Universal AI Provider Catalog',
    '',
    '> **Living Documentation**: Automatically generated from `UniversalProviderCatalog.ts`. Do not edit directly.',
    '',
    `Total supported provider entries: **${catalog.length}**`,
    '',
    '## Architecture Principles',
    '',
    '- **Zero Vendor Lock-in**: Zavorth uses pluggable provider adapters (SOLID Inversion of Control).',
    '- **Automatic Multimodal Negotiation**: Vision tokens and file attachments are preserved or dynamically adapted per provider support.',
    '- **Local-First Ready**: Native support for offline inference (Ollama, LM Studio) without cloud dependency.',
    '',
    '## Provider Categories',
    '',
  ];

  for (const cat of Object.keys(categories)) {
    const label = categoryLabels[cat] || cat;
    lines.push(`- [${label}](#${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')})`);
  }
  lines.push('');

  for (const [cat, entries] of Object.entries(categories)) {
    const label = categoryLabels[cat] || cat;
    lines.push(`## ${label}`);
    lines.push('');
    lines.push('| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |');
    lines.push('| :--- | :--- | :--- | :--- | :---: |');

    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const p of entries) {
      const isMultimodal = MULTIMODAL_PROVIDERS.has(p.id);
      const multiBadge = isMultimodal ? 'Yes (Multimodal)' : 'Text-Only';
      lines.push(`| **${p.name}** | \`${p.id}\` | \`${p.protocol}\` | \`${p.envKey}\` | ${multiBadge} |`);
    }
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

function generateProvidersUserDoc(catalog: ProviderCatalogEntry[]): string {
  const categories: Record<string, ProviderCatalogEntry[]> = {};
  for (const p of catalog) {
    if (!categories[p.category]) {
      categories[p.category] = [];
    }
    categories[p.category].push(p);
  }

  const categoryLabels: Record<string, string> = {
    cloud: 'Global Cloud AI Providers',
    silicon: 'Silicon & Hardware Acceleration Providers',
    asian_global: 'Asian Global AI Providers',
    search_rag: 'Search, Embeddings & RAG Providers',
    local: 'Local Offline Inference Providers',
    aggregator: 'Multi-Model Aggregators & Gateways',
  };

  const lines: string[] = [
    '# Zavorth — AI Providers (Reference)',
    '',
    '> **Living Documentation**: Automatically generated from `UniversalProviderCatalog.ts`. Do not edit manually — edit the catalog in code and run `npm run docs:generate`.',
    '',
    'Zavorth is **provider-agnostic**: you choose which AI provider to use, and can switch at any time without reinstalling or reconfiguring the rest of the system.',
    '',
    '## How to configure a provider',
    '',
    '### Interactive assistant (recommended)',
    '',
    '```bash',
    'zavorth setup',
    '```',
    '',
    'The assistant detects available providers, asks for the API key, validates it on the spot, and saves it to `.env` + `zavorth.yml`.',
    '',
    '### Directly via environment variable',
    '',
    '```bash',
    'export OPENAI_API_KEY=sk-...',
    'zavorth setup --provider openai --quick',
    '```',
    '',
    '### Via `zavorth.yml` file',
    '',
    '```yaml',
    'providers:',
    '  settings:',
    '    openai:',
    "      apiKey: '${OPENAI_API_KEY}'",
    "      baseUrl: 'https://api.openai.com/v1'",
    '```',
    '',
    '> Never commit files with real keys. Use `.env` (not versioned) or `secretRef` references to the locally encrypted vault.',
    '',
    '## Supported providers table',
    '',
    'The table below is generated automatically from the source code (`src/domain/providers/catalog/UniversalProviderCatalog.ts`) via `npm run docs:generate`.',
    '',
  ];

  for (const cat of Object.keys(categories)) {
    const label = categoryLabels[cat] || cat;
    lines.push(`### ${label}`);
    lines.push('');
    lines.push('| Provider | Identifier | Environment variable | Base URL | Runtime |');
    lines.push('| :--- | :--- | :--- | :--- | :---: |');

    const entries = categories[cat];
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const p of entries) {
      const runtimeBadge = p.runtimeSupported ? '✅' : '❌';
      lines.push(`| ${p.name} | \`${p.id}\` | \`${p.envKey}\` | ${p.baseUrl ?? '—'} | ${runtimeBadge} |`);
    }
    lines.push('');
  }

  lines.push(
    '> The "Runtime" column indicates whether the provider is ready for use in the Zavorth runtime (`runtimeSupported: true`). Providers marked `❌` are cataloged but not yet integrated into the execution runtime.',
    '',
    '## Provider validation',
    '',
    'After configuring a key, validate that Zavorth can communicate with the provider:',
    '',
    '```bash',
    '# Validate all configured providers',
    'zavorth provider doctor',
    '',
    '# Validate a specific provider',
    'zavorth provider doctor openai',
    '```',
    '',
    'Expected output (success):',
    '',
    '```',
    'Provider Mesh',
    '─────────────',
    'OpenAI        ready     Credentials valid, endpoint reachable',
    'Anthropic     missing_auth  Add ANTHROPIC_API_KEY, then run provider test',
    '```',
    '',
    'If a provider shows `missing_auth`, the key was not configured or is invalid. Zavorth **does not pretend** a provider is ready without valid credentials.',
    '',
    '## Switching providers (switching at the core)',
    '',
    'Thanks to the agnostic architecture, switching providers changes nothing in Zavorth core:',
    '',
    '```bash',
    '# Using OpenAI? Switch to Anthropic in seconds:',
    'zavorth setup --provider anthropic --quick',
    '```',
    '',
    'The runtime detects the new key and starts using the new provider immediately, without reinstalling.',
    '',
    '## Common environment variables',
    '',
    '| Variable | Provider | Required? |',
    '| :--- | :--- | :--- |',
    '| `OPENAI_API_KEY` | OpenAI | Yes (if using OpenAI) |',
    '| `ANTHROPIC_API_KEY` | Anthropic | Yes (if using Anthropic) |',
    '| `GEMINI_API_KEY` | Gemini | Yes (if using Gemini) |',
    '| `DEEPSEEK_API_KEY` | DeepSeek | Yes (if using DeepSeek) |',
    '| `GROQ_API_KEY` | Groq | Yes (if using Groq) |',
    '| `OPENROUTER_API_KEY` | OpenRouter | Yes (if using OpenRouter) |',
    '| `OLLAMA_API_KEY` | Ollama | No (local, optional) |',
    '| `AZURE_API_KEY` | Azure OpenAI | Yes (if using Azure) |',
    '| `AWS_REGION` | Bedrock Claude | Yes (if using Bedrock) |',
    '',
    'All variables follow the `[PROVIDER]_API_KEY` pattern (uppercase, underscores).',
  );

  return lines.join('\n') + '\n';
}

function generateUserGuide(): string {
  return `# Zavorth User Guide

Welcome to **Zavorth** — the sovereign, local-first AI agent runtime designed for high autonomy, privacy, and engineering excellence.

---

## 1. Quickstart (Standalone Binary)

Zavorth distributes as a self-contained standalone binary with zero external runtime dependencies.

### Windows
Run from Command Prompt or PowerShell:
\`\`\`cmd
.\\dist-standalone\\zavorth.cmd --help
\`\`\`
Or invoke the standalone binary directly:
\`\`\`cmd
.\\dist-standalone\\zavorth.exe --help
\`\`\`

### macOS & Linux
\`\`\`sh
./dist-standalone/zavorth --help
\`\`\`

---

## 2. Configuring AI Providers

Zavorth is 100% provider-agnostic and connects to major cloud APIs, local inference servers, or aggregators.

### Check Current Status
\`\`\`bash
zavorth setup status
\`\`\`

### Generate Key Template
Generate your local secrets file with recommended provider keys:
\`\`\`bash
zavorth setup interactive
\`\`\`
This creates or updates \`~/.zavorth/setup.local.env\`. Simply open the file and paste your API key(s) (e.g. \`GEMINI_API_KEY\`, \`OPENAI_API_KEY\`, or \`ANTHROPIC_API_KEY\`).

---

## 3. Diagnosing Runtime Health

Evaluate your provider posture, multimodal readiness, and system health with a clean diagnostic view:
\`\`\`bash
zavorth doctor
\`\`\`

Options:
- \`zavorth doctor --verbose\`: Displays extended diagnostics and full catalog counts.
- \`zavorth doctor --json\`: Emits machine-readable JSON for automated health checks.

---

## 4. Launching the Native Desktop UI

Launch the official Electron desktop application directly from the CLI:
\`\`\`bash
zavorth desktop
\`\`\`

Flags:
- \`--dev\`: Launch connected to the local development renderer.
- \`--dry-run\`: Validate executable paths and existence without spawning the process.

---

## 5. Resilient Auto-Update

Keep your standalone installation current with cryptographically verified, zero-downtime updates:

### Check for Updates
\`\`\`bash
zavorth self-update --check
\`\`\`

### Execute Atomic Update
\`\`\`bash
zavorth self-update
\`\`\`

**Safety Guarantees**:
- **SHA256 Digest Verification**: Every update payload is checked against the release manifest before replacement.
- **Atomic Swap (Win32 & POSIX)**: Running binaries are safely replaced via atomic rename mechanisms.
- **Instant Rollback**: If the new binary fails its post-flight health check, the previous release is restored automatically.
`;
}

function main(): void {
  const isCheckMode = process.argv.includes('--check');

  const cliCommandsPath = path.join(projectRoot, 'bin', 'lib', 'cli-commands.json');
  if (!fs.existsSync(cliCommandsPath)) {
    console.error(`[living-docs] FAIL: cli-commands.json not found at ${cliCommandsPath}`);
    process.exit(1);
  }

  const rawCommands = fs.readFileSync(cliCommandsPath, 'utf8');
  const commands: CliCommandEntry[] = JSON.parse(rawCommands);

  const targets = [
    {
      filePath: path.join(projectRoot, 'docs', 'cli', 'commands-reference.md'),
      content: generateCliReference(commands),
      name: 'CLI Commands Reference',
    },
    {
      filePath: path.join(projectRoot, 'docs', 'providers', 'catalog-reference.md'),
      content: generateProviderReference(UNIVERSAL_PROVIDER_CATALOG),
      name: 'Universal Provider Catalog Reference',
    },
    {
      filePath: path.join(projectRoot, 'docs', 'providers.md'),
      content: generateProvidersUserDoc(UNIVERSAL_PROVIDER_CATALOG),
      name: 'Providers User Guide',
    },
    {
      filePath: path.join(projectRoot, 'docs', 'guides', 'user-guide.md'),
      content: generateUserGuide(),
      name: 'User Guide',
    },
  ];

  let hasDrift = false;

  for (const target of targets) {
    const dir = path.dirname(target.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const current = fs.existsSync(target.filePath)
      ? fs.readFileSync(target.filePath, 'utf8').replace(/\r\n/g, '\n')
      : null;

    const normalizedExpected = target.content.replace(/\r\n/g, '\n');

    if (isCheckMode) {
      if (current !== normalizedExpected) {
        console.error(`[living-docs] DRIFT: ${target.name} (${path.relative(projectRoot, target.filePath)}) is out of sync.`);
        hasDrift = true;
      } else {
        console.log(`[living-docs] OK: ${target.name} matches.`);
      }
    } else {
      fs.writeFileSync(target.filePath, normalizedExpected, 'utf8');
      console.log(`[living-docs] WROTE: ${path.relative(projectRoot, target.filePath)}`);
    }
  }

  if (isCheckMode && hasDrift) {
    console.error('[living-docs] Run: npx tsx scripts/generate-living-docs.ts to sync documentation.');
    process.exit(1);
  }

  if (isCheckMode) {
    console.log('[living-docs] All living documentation files are 100% in sync with code contracts.');
  }
}

main();
