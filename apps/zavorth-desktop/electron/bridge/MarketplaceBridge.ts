import { ipcMain, type BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  IPC_CHANNELS,
  type MarketplaceItemPayload,
  type MarketplaceTogglePayload,
  type MarketplaceAddCustomPayload,
  type MarketplaceOperationResult,
  type PluginSection,
} from './IpcContracts.js';
import { gatewayStreamBridge } from './GatewayStreamBridge.js';
import { findZavorthProjectRoot, ZAVORTH_CONFIG_DIR } from './SystemBridge.js';

const MARKETPLACE_STATE_FILE = path.join(ZAVORTH_CONFIG_DIR, 'marketplace-state.json');
const CUSTOM_EXTENSIONS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'custom-extensions.json');

interface PersistedMarketplaceState {
  readonly plugins: Record<string, boolean>;
  readonly skills: Record<string, boolean>;
}

interface CustomExtensionRecord {
  readonly id: string;
  readonly type: 'mcp' | 'plugin' | 'skill';
  readonly name: string;
  readonly description: string;
  readonly command?: string;
  readonly createdAt: number;
}

const CANONICAL_PLUGINS: readonly MarketplaceItemPayload[] = [
  // Channels & Messaging
  {
    id: 'platform-telegram',
    name: 'Telegram Platform',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'telegram',
    description: 'Soft-fail Telegram Bot API channel for status and outbound messaging',
    installed: true,
    version: '1.4.0',
    author: 'Zavorth Core',
    capabilities: ['chat', 'streaming', 'slash-commands', 'voice'],
  },
  {
    id: 'platform-discord',
    name: 'Discord Platform',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'discord',
    description: 'Community server orchestration and streaming agent responses to Discord',
    installed: true,
    version: '2.1.0',
    author: 'Zavorth Core',
    capabilities: ['rich-embeds', 'slash-commands', 'voice-ingress'],
  },
  {
    id: 'platform-whatsapp',
    name: 'WhatsApp Webhook',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'whatsapp',
    description: 'Meta Cloud API webhook ingress for direct communication',
    installed: true,
    version: '1.2.0',
    author: 'Zavorth Core',
    capabilities: ['webhooks', 'media-transfer', 'phone-auth'],
  },
  {
    id: 'platform-slack',
    name: 'Slack Integration',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'slack',
    description: 'Workspace bot with threaded replies, slash commands, and notifications',
    installed: true,
    version: '1.5.0',
    author: 'Zavorth Core',
    capabilities: ['threaded-replies', 'block-kit', 'approval-cards'],
  },
  {
    id: 'platform-teams',
    name: 'Microsoft Teams',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'teams',
    description: 'Enterprise collaboration channel with adaptive card responses',
    installed: false,
    version: '1.0.0',
    author: 'Zavorth Community',
    capabilities: ['adaptive-cards', 'bot-framework', 'sso'],
  },
  {
    id: 'platform-signal',
    name: 'Signal Channel',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'signal',
    description: 'End-to-end encrypted messaging ingress via Signal CLI daemon',
    installed: true,
    version: '1.1.2',
    author: 'Zavorth Security',
    capabilities: ['e2ee', 'daemon-cli', 'encrypted-media'],
  },
  {
    id: 'platform-matrix',
    name: 'Matrix Network',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'matrix',
    description: 'Decentralized federated messaging protocol adapter',
    installed: false,
    version: '0.9.4',
    author: 'Matrix.org',
    capabilities: ['federation', 'olm-encryption', 'spaces'],
  },
  {
    id: 'platform-email',
    name: 'Email Platform',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'email',
    description: 'Inbound email polling and SMTP delivery with approval contracts',
    installed: true,
    version: '1.0.8',
    author: 'Zavorth Core',
    capabilities: ['imap-polling', 'smtp-dispatch', 'mime-parsing'],
  },
  {
    id: 'platform-googlechat',
    name: 'Google Chat Ingress',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'googlechat',
    description: 'Workspace space cards and event webhooks for Google Chat',
    installed: true,
    version: '1.0.2',
    author: 'Zavorth Core',
    capabilities: ['interactive-cards', 'pub-sub', 'space-events'],
  },
  {
    id: 'platform-imessage',
    name: 'BlueBubbles iMessage',
    category: 'plugins',
    section: 'channels',
    brandIcon: 'imessage',
    description: 'Native macOS / BlueBubbles server bridge for Apple iMessage',
    installed: true,
    version: '1.3.0',
    author: 'BlueBubbles Lab',
    capabilities: ['bluebubbles-api', 'tapbacks', 'apple-native'],
  },

  // Integrations & Bridges
  {
    id: 'platform-github',
    name: 'GitHub Octokit',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'github',
    description: 'Repository management, PR automation, issue tracking, and actions',
    installed: true,
    version: '2.4.0',
    author: 'Zavorth DevOps',
    capabilities: ['repos', 'pull-requests', 'actions-trigger', 'code-review'],
  },
  {
    id: 'platform-linear',
    name: 'Linear GraphQL',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'linear',
    description: 'Issue creation, project roadmaps, and cycle status synchronization',
    installed: true,
    version: '1.2.0',
    author: 'Zavorth Team',
    capabilities: ['graphql-api', 'cycle-sync', 'issue-tracking'],
  },
  {
    id: 'platform-notion',
    name: 'Notion API',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'notion',
    description: 'Workspace databases, documentation sync, and page generation',
    installed: false,
    version: '1.1.0',
    author: 'Notion Labs',
    capabilities: ['page-blocks', 'databases', 'markdown-export'],
  },
  {
    id: 'platform-obsidian',
    name: 'Obsidian Local REST',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'obsidian',
    description: 'Bi-directional vault note indexing, backlinks, and daily notes',
    installed: false,
    version: '0.8.5',
    author: 'Obsidian Community',
    capabilities: ['vault-rest', 'backlinks', 'frontmatter-indexing'],
  },
  {
    id: 'platform-gmail',
    name: 'Google Workspace / Gmail',
    category: 'plugins',
    section: 'integrations',
    brandIcon: 'gmail',
    description: 'OAuth2 Gmail reader, draft composer, and calendar synchronization',
    installed: true,
    version: '1.6.0',
    author: 'Google Cloud Platform',
    capabilities: ['oauth2', 'draft-composer', 'thread-summarizer'],
  },

  // Infrastructure & MCP Servers
  {
    id: 'infra-mcp-postgres',
    name: 'PostgreSQL MCP Server',
    category: 'plugins',
    section: 'infrastructure',
    brandIcon: 'postgres',
    description: 'Model Context Protocol inspection, schema introspection, and read queries',
    installed: true,
    version: '1.0.4',
    author: 'Zavorth Database',
    capabilities: ['mcp-server', 'read-queries', 'schema-introspection'],
  },
  {
    id: 'infra-mcp-sqlite',
    name: 'SQLite MCP Server',
    category: 'plugins',
    section: 'infrastructure',
    brandIcon: 'sqlite',
    description: 'Local SQLite database explorer with query analysis and explain plans',
    installed: true,
    version: '1.1.0',
    author: 'Zavorth Core',
    capabilities: ['mcp-server', 'sqlite-wal', 'explain-query-plan'],
  },
  {
    id: 'infra-docker',
    name: 'Docker Container Runtime',
    category: 'plugins',
    section: 'infrastructure',
    brandIcon: 'docker',
    description: 'Sandboxed code execution containers and isolated agent environments',
    installed: false,
    version: '2.0.1',
    author: 'Docker Inc.',
    capabilities: ['containers', 'ephemeral-sandboxes', 'docker-compose'],
  },
  {
    id: 'infra-cloudflare',
    name: 'Cloudflare Tunnel & DNS',
    category: 'plugins',
    section: 'infrastructure',
    brandIcon: 'cloudflare',
    description: 'Encrypted zero-trust tunnels to expose local dev servers securely',
    installed: false,
    version: '1.0.0',
    author: 'Cloudflare Inc.',
    capabilities: ['zero-trust', 'quick-tunnels', 'dns-records'],
  },

  // Search & Web Automation
  {
    id: 'search-playwright',
    name: 'Playwright Headless Browser',
    category: 'plugins',
    section: 'search',
    brandIcon: 'playwright',
    description: 'Automated browser interactions, screenshot capture, and DOM element picking',
    installed: true,
    version: '1.50.0',
    author: 'Microsoft / Playwright',
    capabilities: ['headless-chromium', 'screenshot', 'dom-inspector', 'cookies'],
  },
  {
    id: 'search-searxng',
    name: 'SearXNG Metasearch Engine',
    category: 'plugins',
    section: 'search',
    brandIcon: 'search',
    description: 'Privacy-respecting, self-hosted metasearch aggregator across 70+ engines',
    installed: false,
    version: '1.0.0',
    author: 'SearXNG Community',
    capabilities: ['private-search', 'aggregate-results', 'no-tracking'],
  },
  {
    id: 'search-tavily',
    name: 'Tavily AI Search Engine',
    category: 'plugins',
    section: 'search',
    brandIcon: 'tavily',
    description: 'LLM-optimized web search engine with extract and raw markdown capabilities',
    installed: true,
    version: '1.2.5',
    author: 'Tavily AI',
    capabilities: ['ai-search', 'clean-markdown', 'domain-filtering'],
  },
  {
    id: 'search-brave',
    name: 'Brave Search API',
    category: 'plugins',
    section: 'search',
    brandIcon: 'brave',
    description: 'Independent index web search API with local news, web, and image queries',
    installed: false,
    version: '1.0.1',
    author: 'Brave Software',
    capabilities: ['independent-index', 'fresh-news', 'privacy-preserving'],
  },
  {
    id: 'search-firecrawl',
    name: 'Firecrawl Web Scraper',
    category: 'plugins',
    section: 'search',
    brandIcon: 'firecrawl',
    description: 'Crawl entire websites into clean markdown for RAG and LLM processing',
    installed: true,
    version: '1.1.2',
    author: 'Mendable AI',
    capabilities: ['deep-crawl', 'llm-markdown', 'anti-bot-bypass'],
  },

  // Core & Security
  {
    id: 'core-active-memory',
    name: 'Zavorth Active Memory',
    category: 'plugins',
    section: 'core',
    brandIcon: 'memory',
    description: 'Vector and semantic embedding graph for cross-session long term memory',
    installed: true,
    version: '2.0.0',
    author: 'Zavorth Core',
    capabilities: ['vector-search', 'knowledge-graph', 'temporal-decay'],
  },
  {
    id: 'core-security',
    name: 'Guardian Security Policy & Hardening',
    category: 'plugins',
    section: 'core',
    brandIcon: 'security',
    description: 'Capability authorization policy, command execution vetoes, and secret sanitization',
    installed: true,
    version: '2.0.0',
    author: 'Zavorth Core',
    capabilities: ['governance', 'secret-masking', 'veto-engine', 'audit-trail'],
  },
  {
    id: 'core-workboard',
    name: 'Sovereign Workboard',
    category: 'plugins',
    section: 'core',
    brandIcon: 'workboard',
    description: 'Integrated Kanban workflow board and task synchronization runtime',
    installed: true,
    version: '2.0.0',
    author: 'Zavorth Core',
    capabilities: ['kanban', 'task-cards', 'sprint-tracking'],
  },
];

const CANONICAL_SKILLS: readonly MarketplaceItemPayload[] = [
  {
    id: 'skill-mcp-server-development',
    name: 'MCP Server Development',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Turn an API, database, or workflow into a governed, validated MCP tool surface for Zavorth',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['mcp-protocol', 'governed-tools', 'quality-gate'],
  },
  {
    id: 'skill-systematic-debugging',
    name: 'Systematic Debugging',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Root cause analysis with reproduction steps, targeted hypotheses, and non-destructive instrumentation',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['root-cause-analysis', 'zero-guesswork', 'scientific-method'],
  },
  {
    id: 'skill-test-driven-development',
    name: 'Test-Driven Development',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Strict Red-Green-Refactor cycles ensuring full automated test coverage before shipping',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['red-green-refactor', 'unit-tests', 'zero-regression'],
  },
  {
    id: 'skill-code-wiki-generation',
    name: 'Code Wiki Generation',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Generate deep architectural living documentation from AST analysis and symbol xrefs',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['ast-parser', 'living-docs', 'architecture-diagrams'],
  },
  {
    id: 'skill-design-system-authoring',
    name: 'Design System Authoring',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Craft two-tier CSS token ramps, WCAG AAA accessible palettes, and ergonomic UI components',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['design-tokens', 'accessibility', 'component-contracts'],
  },
  {
    id: 'skill-runtime-diagnostics',
    name: 'Runtime Diagnostics',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Real-time telemetry, memory leak inspection, CPU profiling, and event bus latency auditing',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['telemetry', 'event-loop', 'memory-audit'],
  },
  {
    id: 'skill-security-hardening-audit',
    name: 'Security Hardening Audit',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Zero-trust perimeter analysis, credential leakage auditing, and dependency vulnerability scans',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['zero-trust', 'cve-audit', 'secret-sanitization'],
  },
  {
    id: 'skill-parallel-workflow-orchestration',
    name: 'Parallel Workflow Orchestration',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Coordinate multi-agent swarms with topological execution graphs and bounded concurrency',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['dag-scheduler', 'bounded-concurrency', 'checkpointing'],
  },
  {
    id: 'skill-subagent-driven-development',
    name: 'Subagent-Driven Development',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Delegate tasks across specialized agent personas with bounded authority and budget checks',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['agent-delegation', 'persona-isolation', 'budget-gates'],
  },
  {
    id: 'skill-source-provenance-citations',
    name: 'Source Provenance Citations',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Trace code origins, license compatibility, and commit authorship with cryptographic receipts',
    installed: true,
    filterGroup: 'system',
    version: '1.0.0',
    capabilities: ['license-audit', 'provenance-receipts', 'spdx'],
  },
  {
    id: 'skill-ui-review',
    name: 'UI Review & Polish',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Micro-interaction audit, typography optical sizing, responsive grid layout, and state polish',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['visual-qa', 'contrast-ratio', 'motion-timing'],
  },
  {
    id: 'skill-arquiteto',
    name: 'System Architect Engineer',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Agnostic architectural engineering, DDD domain isolation, zero vendor lock-in, and ADR authoring',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['ddd', 'adr', 'solid', 'clean-architecture'],
  },
  {
    id: 'skill-clean-code',
    name: 'Clean Code & Anti-Regression',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Zero dead code, strict English-first identifiers, anti-lazy placeholders, and high repository hygiene',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['zero-dead-code', 'strict-typing', 'anti-lazy-policy'],
  },
  {
    id: 'skill-codigo-limpo',
    name: 'Código Limpo & Refatoração',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Refactoring patterns, cohesive functions, extract-method mechanics, and minimal comments',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['refactoring', 'martin-fowler', 'robert-c-martin'],
  },
  {
    id: 'skill-frontend-design',
    name: 'Frontend Visual Direction',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Distinctive, intentional visual design guidance with custom typography and curated palettes',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['visual-direction', 'bespoke-typography', 'anti-generic-design'],
  },
  {
    id: 'skill-ui-ux-pro-max',
    name: 'UI/UX Pro Max Intelligence',
    category: 'skills',
    section: 'installed',
    brandIcon: 'skill-cube',
    description: 'Searchable local database of 79 design styles, 192 product palettes, and 119 UX rules',
    installed: true,
    filterGroup: 'personal',
    version: '1.0.0',
    capabilities: ['style-presets', 'palette-profiles', 'ux-rules-database'],
  },
];

function ensureConfigDir(): void {
  if (!fs.existsSync(ZAVORTH_CONFIG_DIR)) {
    fs.mkdirSync(ZAVORTH_CONFIG_DIR, { recursive: true });
  }
}

function loadPersistedState(): PersistedMarketplaceState {
  ensureConfigDir();
  try {
    if (fs.existsSync(MARKETPLACE_STATE_FILE)) {
      const content = fs.readFileSync(MARKETPLACE_STATE_FILE, 'utf-8');
      const parsed = JSON.parse(content) as Record<string, unknown>;
      return {
        plugins: (parsed.plugins || {}) as Record<string, boolean>,
        skills: (parsed.skills || {}) as Record<string, boolean>,
      };
    }
  } catch (err) {
    console.error('[MarketplaceBridge] Failed to read persisted marketplace state:', err);
  }
  return { plugins: {}, skills: {} };
}

function savePersistedState(state: PersistedMarketplaceState): void {
  ensureConfigDir();
  try {
    fs.writeFileSync(MARKETPLACE_STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('[MarketplaceBridge] Failed to save marketplace state:', err);
  }
}

function loadCustomExtensions(): CustomExtensionRecord[] {
  ensureConfigDir();
  try {
    if (fs.existsSync(CUSTOM_EXTENSIONS_FILE)) {
      const content = fs.readFileSync(CUSTOM_EXTENSIONS_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return parsed as CustomExtensionRecord[];
      }
    }
  } catch (err) {
    console.error('[MarketplaceBridge] Failed to read custom extensions:', err);
  }
  return [];
}

function saveCustomExtensions(items: readonly CustomExtensionRecord[]): void {
  ensureConfigDir();
  try {
    fs.writeFileSync(CUSTOM_EXTENSIONS_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('[MarketplaceBridge] Failed to write custom extensions:', err);
  }
}

function parseYamlFrontmatter(content: string): Record<string, string> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const lines = match[1].split(/\r?\n/);
  const result: Record<string, string> = {};
  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      const val = line.slice(colonIdx + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && val) {
        result[key] = val;
      }
    }
  }
  return result;
}

export class MarketplaceBridge {
  private readonly projectRoot: string;

  constructor(workspacePath?: string) {
    this.projectRoot = findZavorthProjectRoot(workspacePath || process.cwd());
  }

  public async listPlugins(): Promise<readonly MarketplaceItemPayload[]> {
    const persistedState = loadPersistedState();
    const pluginsMap = new Map<string, MarketplaceItemPayload>();

    // 1. Populate canonical catalog
    for (const item of CANONICAL_PLUGINS) {
      const userInstalled = persistedState.plugins[item.id];
      pluginsMap.set(item.id, {
        ...item,
        installed: userInstalled !== undefined ? userInstalled : item.installed,
      });
    }

    // 2. Discover physical extensions in apps/zavorth-cockpit/extensions
    const cockpitExtDir = path.join(this.projectRoot, 'apps', 'zavorth-cockpit', 'extensions');
    if (fs.existsSync(cockpitExtDir)) {
      try {
        const entries = fs.readdirSync(cockpitExtDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const extId = `platform-${entry.name}`;
          const manifestPath = path.join(cockpitExtDir, entry.name, 'zavorth.plugin.json');
          let displayName = entry.name.charAt(0).toUpperCase() + entry.name.slice(1);
          let capabilities: string[] = ['channel-ingress'];

          if (fs.existsSync(manifestPath)) {
            try {
              const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Record<string, unknown>;
              if (typeof manifest.name === 'string') displayName = manifest.name;
              if (Array.isArray(manifest.channels)) capabilities = manifest.channels as string[];
            } catch {}
          }

          const existing = pluginsMap.get(extId);
          if (existing) {
            pluginsMap.set(extId, {
              ...existing,
              installed: true,
              capabilities,
            });
          } else {
            pluginsMap.set(extId, {
              id: extId,
              name: displayName,
              category: 'plugins',
              section: 'channels',
              brandIcon: entry.name,
              description: `Real local extension from apps/zavorth-cockpit/extensions/${entry.name}`,
              installed: true,
              version: '1.0.0',
              author: 'Zavorth Local',
              capabilities,
            });
          }
        }
      } catch (err) {
        console.warn('[MarketplaceBridge] Failed scanning cockpit extensions:', err);
      }
    }

    // 3. Query Gateway via JSON-RPC if connected
    if (gatewayStreamBridge.getStatus().connected) {
      try {
        interface GatewayPluginsManageResponse {
          readonly plugins?: ReadonlyArray<{
            readonly name: string;
            readonly key?: string;
            readonly version?: string;
            readonly description?: string;
            readonly status?: string;
            readonly enabled?: boolean;
          }>;
        }

        const response = await gatewayStreamBridge.request<GatewayPluginsManageResponse>(
          'plugins.manage',
          { action: 'list' },
          4000
        );

        if (response && Array.isArray(response.plugins)) {
          for (const gwPlugin of response.plugins) {
            const pluginKey = gwPlugin.key || gwPlugin.name;
            const targetId = pluginKey.startsWith('platform-') || pluginKey.startsWith('infra-') || pluginKey.startsWith('search-') || pluginKey.startsWith('core-')
              ? pluginKey
              : `platform-${pluginKey}`;

            const existing = pluginsMap.get(targetId);
            const isInstalled = gwPlugin.enabled !== undefined ? gwPlugin.enabled : gwPlugin.status === 'active';

            if (existing) {
              pluginsMap.set(targetId, {
                ...existing,
                installed: isInstalled,
                version: gwPlugin.version || existing.version,
                description: gwPlugin.description || existing.description,
              });
            } else {
              pluginsMap.set(targetId, {
                id: targetId,
                name: gwPlugin.name,
                category: 'plugins',
                section: 'integrations',
                brandIcon: pluginKey.toLowerCase(),
                description: gwPlugin.description || `Plugin from live Gateway (${gwPlugin.name})`,
                installed: isInstalled,
                version: gwPlugin.version || '1.0.0',
                author: 'Gateway Roster',
                capabilities: ['gateway-rpc'],
              });
            }
          }
        }
      } catch (err) {
        // Gateway query timed out or offline, keep local state intact
        console.debug('[MarketplaceBridge] Gateway plugins.manage not available:', err);
      }
    }

    // 4. Merge custom user-added plugins
    const customExtensions = loadCustomExtensions();
    for (const custom of customExtensions) {
      if (custom.type === 'plugin' || custom.type === 'mcp') {
        const customId = `custom-${custom.id}`;
        pluginsMap.set(customId, {
          id: customId,
          name: custom.name,
          category: 'plugins',
          section: custom.type === 'mcp' ? 'infrastructure' : 'integrations',
          brandIcon: custom.type === 'mcp' ? 'mcp' : 'plugin',
          description: custom.description,
          installed: true,
          version: '1.0.0-user',
          author: 'Custom Added',
          capabilities: custom.command ? ['command-executor'] : ['custom-integration'],
        });
      }
    }

    return Array.from(pluginsMap.values());
  }

  public async togglePlugin(payload: MarketplaceTogglePayload): Promise<MarketplaceOperationResult> {
    const { id, name, enable } = payload;

    // 1. Send JSON-RPC mutation to Gateway if connected
    if (gatewayStreamBridge.getStatus().connected) {
      try {
        const rawKey = id.replace(/^(platform-|infra-|search-|core-)/, '');
        await gatewayStreamBridge.request(
          'plugins.manage',
          {
            action: 'toggle',
            name: rawKey,
            key: rawKey,
            enable,
          },
          5000
        );
      } catch (err) {
        console.warn(`[MarketplaceBridge] Gateway toggle RPC failed for ${id}:`, err);
      }
    }

    // 2. Persist state to local configuration
    const state = loadPersistedState();
    const updatedPlugins = {
      ...state.plugins,
      [id]: enable,
    };
    savePersistedState({
      ...state,
      plugins: updatedPlugins,
    });

    return { success: true };
  }

  public async listSkills(): Promise<readonly MarketplaceItemPayload[]> {
    const persistedState = loadPersistedState();
    const skillsMap = new Map<string, MarketplaceItemPayload>();

    // 1. Populate canonical skills
    for (const item of CANONICAL_SKILLS) {
      const userInstalled = persistedState.skills[item.id];
      skillsMap.set(item.id, {
        ...item,
        installed: userInstalled !== undefined ? userInstalled : item.installed,
      });
    }

    // 2. Scan physical skills/ folder at workspace root
    const skillsDir = path.join(this.projectRoot, 'skills');
    if (fs.existsSync(skillsDir)) {
      try {
        const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const skillKey = entry.name;
          const skillId = `skill-${skillKey}`;
          const skillMdPath = path.join(skillsDir, skillKey, 'SKILL.md');

          let title = skillKey
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          let description = `Skill package located in skills/${skillKey}`;
          let version = '1.0.0';

          if (fs.existsSync(skillMdPath)) {
            try {
              const mdContent = fs.readFileSync(skillMdPath, 'utf-8');
              const frontmatter = parseYamlFrontmatter(mdContent);
              if (frontmatter.name) {
                title = frontmatter.name
                  .split('-')
                  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                  .join(' ');
              }
              if (frontmatter.description) description = frontmatter.description;
              if (frontmatter.version) version = frontmatter.version;
            } catch {}
          }

          const existing = skillsMap.get(skillId);
          if (existing) {
            skillsMap.set(skillId, {
              ...existing,
              installed: true,
              version,
              description: description || existing.description,
            });
          } else {
            skillsMap.set(skillId, {
              id: skillId,
              name: title,
              category: 'skills',
              section: 'installed',
              brandIcon: 'skill-cube',
              description,
              installed: true,
              filterGroup: 'personal',
              version,
              author: 'Zavorth Workspace',
              capabilities: ['skill-pipeline'],
            });
          }
        }
      } catch (err) {
        console.warn('[MarketplaceBridge] Failed scanning physical skills:', err);
      }
    }

    // 3. Scan user's ~/.gemini/config/skills folder
    const userGeminiSkills = path.join(os.homedir(), '.gemini', 'config', 'skills');
    if (fs.existsSync(userGeminiSkills)) {
      try {
        const entries = fs.readdirSync(userGeminiSkills, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const skillKey = entry.name;
          const skillId = `skill-${skillKey}`;
          const skillMdPath = path.join(userGeminiSkills, skillKey, 'SKILL.md');

          let title = skillKey
            .split('-')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          let description = `User skill from ~/.gemini/config/skills/${skillKey}`;
          let version = '1.0.0';

          if (fs.existsSync(skillMdPath)) {
            try {
              const mdContent = fs.readFileSync(skillMdPath, 'utf-8');
              const frontmatter = parseYamlFrontmatter(mdContent);
              if (frontmatter.description) description = frontmatter.description;
              if (frontmatter.version) version = frontmatter.version;
            } catch {}
          }

          const existing = skillsMap.get(skillId);
          if (existing) {
            skillsMap.set(skillId, {
              ...existing,
              installed: true,
              description,
            });
          } else {
            skillsMap.set(skillId, {
              id: skillId,
              name: title,
              category: 'skills',
              section: 'installed',
              brandIcon: 'skill-cube',
              description,
              installed: true,
              filterGroup: 'personal',
              version,
              author: 'User Config',
              capabilities: ['expert-rules'],
            });
          }
        }
      } catch (err) {
        console.warn('[MarketplaceBridge] Failed scanning user gemini skills:', err);
      }
    }

    // 4. Query Gateway via skills.manage if connected
    if (gatewayStreamBridge.getStatus().connected) {
      try {
        interface GatewaySkillsResponse {
          readonly skills?: Record<string, string[]>;
          readonly items?: ReadonlyArray<{
            readonly name?: string;
            readonly description?: string;
            readonly source?: string;
          }>;
        }

        const response = await gatewayStreamBridge.request<GatewaySkillsResponse>(
          'skills.manage',
          { action: 'list' },
          4000
        );

        if (response?.items && Array.isArray(response.items)) {
          for (const item of response.items) {
            if (!item.name) continue;
            const skillId = `skill-${item.name}`;
            const existing = skillsMap.get(skillId);
            if (existing) {
              skillsMap.set(skillId, {
                ...existing,
                installed: true,
                description: item.description || existing.description,
              });
            }
          }
        }
      } catch (err) {
        console.debug('[MarketplaceBridge] Gateway skills.manage query failed:', err);
      }
    }

    // 5. Merge custom user-added skills
    const customExtensions = loadCustomExtensions();
    for (const custom of customExtensions) {
      if (custom.type === 'skill') {
        const customId = `custom-skill-${custom.id}`;
        skillsMap.set(customId, {
          id: customId,
          name: custom.name,
          category: 'skills',
          section: 'installed',
          brandIcon: 'skill-cube',
          description: custom.description,
          installed: true,
          version: '1.0.0-user',
          filterGroup: 'personal',
          author: 'Custom Added',
          capabilities: ['custom-skill'],
        });
      }
    }

    return Array.from(skillsMap.values());
  }

  public async toggleSkill(payload: MarketplaceTogglePayload): Promise<MarketplaceOperationResult> {
    const { id, enable } = payload;

    // 1. Send JSON-RPC mutation to Gateway if connected
    if (gatewayStreamBridge.getStatus().connected) {
      try {
        const rawName = id.replace(/^skill-/, '');
        await gatewayStreamBridge.request(
          'skills.manage',
          {
            action: enable ? 'install' : 'inspect',
            name: rawName,
          },
          5000
        );
      } catch (err) {
        console.warn(`[MarketplaceBridge] Gateway skill toggle RPC failed for ${id}:`, err);
      }
    }

    // 2. Persist state to local configuration
    const state = loadPersistedState();
    const updatedSkills = {
      ...state.skills,
      [id]: enable,
    };
    savePersistedState({
      ...state,
      skills: updatedSkills,
    });

    return { success: true };
  }

  public async addCustomExtension(
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> {
    const { type, name, description, command } = payload;
    if (!name || !description) {
      return { success: false, error: 'Name and description are required.' };
    }

    const items = loadCustomExtensions();
    const newRecord: CustomExtensionRecord = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type,
      name,
      description,
      command,
      createdAt: Date.now(),
    };

    saveCustomExtensions([...items, newRecord]);

    // If it is an MCP server with a command, register it in ~/.zavorth/mcp_servers.json
    if (type === 'mcp' && command) {
      try {
        const mcpConfigFile = path.join(ZAVORTH_CONFIG_DIR, 'mcp_servers.json');
        let currentServers: Record<string, unknown> = {};
        if (fs.existsSync(mcpConfigFile)) {
          currentServers = JSON.parse(fs.readFileSync(mcpConfigFile, 'utf-8'));
        }
        const serverKey = name.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        currentServers[serverKey] = {
          command: command.split(' ')[0],
          args: command.split(' ').slice(1),
          description,
        };
        fs.writeFileSync(mcpConfigFile, JSON.stringify(currentServers, null, 2), 'utf-8');
      } catch (err) {
        console.warn('[MarketplaceBridge] Failed to write to mcp_servers.json:', err);
      }
    }

    return { success: true };
  }
}

export function registerMarketplaceBridge(mainWindow?: BrowserWindow | null): () => void {
  const bridge = new MarketplaceBridge();

  const handleListPlugins = async (): Promise<readonly MarketplaceItemPayload[]> => {
    return bridge.listPlugins();
  };

  const handleTogglePlugin = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.togglePlugin(payload);
  };

  const handleListSkills = async (): Promise<readonly MarketplaceItemPayload[]> => {
    return bridge.listSkills();
  };

  const handleToggleSkill = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.toggleSkill(payload);
  };

  const handleAddCustom = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> => {
    return bridge.addCustomExtension(payload);
  };

  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS, handleListPlugins);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN, handleTogglePlugin);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS, handleListSkills);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL, handleToggleSkill);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM, handleAddCustom);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM);
  };
}
