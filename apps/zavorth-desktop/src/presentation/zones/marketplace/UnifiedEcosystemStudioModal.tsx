import React, { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import { BrandIcon, useTranslator, type MessageKey } from '@zavorth/ui';
import type { McpCatalogResult } from '@zavorth/gateway-client-core';
import {
  ingestAgnosticSource,
  parsePastedMcpJson,
  probeMcpServerConfig,
  saveRealMcpServer,
  type AgnosticIngestItem,
  type McpProbeResult,
  type McpTransportType,
} from '@/core/marketplace/EcosystemIntakeClient';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import {
  fetchGatewayMcpCatalog,
  removeGatewayMcpServer,
  runGatewayMcpOAuthFlow,
  testGatewayMcpServer,
  toggleGatewayMcpServer,
} from '@/core/settings/DomainRuntimeConsumers';
import { PluginKernelManagerPanel } from '@/presentation/zones/plugins/PluginKernelManagerPanel';

export type UnifiedEcosystemTab = 'mcp' | 'ingest' | 'kernel';

interface CuratedMcpTemplate {
  readonly id: string;
  readonly title?: string;
  readonly titleKey?: MessageKey;
  readonly brandIcon: string;
  readonly subtitle: string;
  readonly transport: McpTransportType;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
  readonly envHint?: string;
  readonly zeroConfig?: boolean;
}

const CURATED_MCP_SHELF: readonly CuratedMcpTemplate[] = [
  {
    id: 'linear',
    title: 'Linear',
    brandIcon: 'linear',
    subtitle: 'HTTP · OAuth',
    transport: 'streamable-http',
    url: 'https://mcp.linear.app/mcp',
    zeroConfig: true,
  },
  {
    id: 'notion',
    title: 'Notion',
    brandIcon: 'notion',
    subtitle: 'HTTP · OAuth',
    transport: 'streamable-http',
    url: 'https://mcp.notion.com/mcp',
    zeroConfig: true,
  },
  {
    id: 'github',
    titleKey: 'theme.skin.github',
    brandIcon: 'github',
    subtitle: 'stdio · Token',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    envHint: 'GITHUB_PERSONAL_ACCESS_TOKEN=',
  },
  {
    id: 'figma',
    title: 'Figma',
    brandIcon: 'figma',
    subtitle: 'HTTP · OAuth',
    transport: 'streamable-http',
    url: 'https://mcp.figma.com/mcp',
    zeroConfig: true,
  },
  {
    id: 'playwright',
    title: 'Playwright',
    brandIcon: 'playwright',
    subtitle: 'stdio · Local',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    zeroConfig: true,
  },
  {
    id: 'chrome-devtools',
    title: 'Chrome DevTools',
    brandIcon: 'chrome-devtools',
    subtitle: 'stdio · Local',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'chrome-devtools-mcp@latest'],
    zeroConfig: true,
  },
  {
    id: 'postgres',
    title: 'PostgreSQL',
    brandIcon: 'postgres',
    subtitle: 'stdio · SQL',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres'],
    envHint: 'POSTGRES_CONNECTION_STRING=postgresql://...',
  },
  {
    id: 'supabase',
    title: 'Supabase',
    brandIcon: 'supabase',
    subtitle: 'stdio · Token',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@supabase/mcp-server-supabase@latest'],
    envHint: 'SUPABASE_ACCESS_TOKEN=',
  },
  {
    id: 'stripe',
    title: 'Stripe',
    brandIcon: 'stripe',
    subtitle: 'stdio · API Key',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@stripe/mcp'],
    envHint: 'STRIPE_SECRET_KEY=sk_...',
  },
  {
    id: 'cloudflare',
    title: 'Cloudflare',
    brandIcon: 'cloudflare',
    subtitle: 'stdio · Token',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@cloudflare/mcp-server-cloudflare'],
    envHint: 'CLOUDFLARE_API_TOKEN=',
  },
  {
    id: 'sentry',
    title: 'Sentry',
    brandIcon: 'sentry',
    subtitle: 'HTTP · OAuth',
    transport: 'streamable-http',
    url: 'https://mcp.sentry.dev/mcp',
    zeroConfig: true,
  },
  {
    id: 'sqlite',
    title: 'SQLite',
    brandIcon: 'sqlite',
    subtitle: 'stdio · Local',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sqlite'],
  },
];

export interface UnifiedEcosystemStudioProps {
  readonly initialTab?: UnifiedEcosystemTab;
}

export const UnifiedEcosystemStudio: React.FC<UnifiedEcosystemStudioProps> = ({
  initialTab = 'mcp',
}) => {
  const t = useTranslator();
  const [tab, setTab] = useState<UnifiedEcosystemTab>(initialTab);

  // Real MCP Builder state
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<McpTransportType>('stdio');
  const [mcpCommand, setMcpCommand] = useState('');
  const [mcpArgs, setMcpArgs] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpEnvLines, setMcpEnvLines] = useState('');
  const [showJsonPaste, setShowJsonPaste] = useState(false);
  const [showCuratedShelf, setShowCuratedShelf] = useState(true);
  const [rawMcpJson, setRawMcpJson] = useState('');
  const [jsonFeedback, setJsonFeedback] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<McpProbeResult | null>(null);
  const [savingMcp, setSavingMcp] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Agnostic Ingestion state
  const [ingestMode, setIngestMode] = useState<'url' | 'json' | 'folder'>('url');
  const [ingestInput, setIngestInput] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestedItems, setIngestedItems] = useState<readonly AgnosticIngestItem[]>([]);
  const [installedIngestIdx, setInstalledIngestIdx] = useState<ReadonlySet<number>>(new Set());

  // Live MCP Fleet
  const [liveServers, setLiveServers] = useState<McpCatalogResult['servers']>([]);
  const [loadingFleet, setLoadingFleet] = useState(false);

  const refreshLiveFleet = useCallback(async () => {
    setLoadingFleet(true);
    try {
      const cat = await fetchGatewayMcpCatalog();
      setLiveServers(cat?.servers ?? []);
    } finally {
      setLoadingFleet(false);
    }
  }, []);

  useEffect(() => {
    void refreshLiveFleet();
  }, [refreshLiveFleet]);

  const parseEnvMap = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const line of mcpEnvLines.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (k && v) out[k] = v;
    }
    return out;
  };

  const handleApplyPastedJson = (): void => {
    const res = parsePastedMcpJson(rawMcpJson);
    if (!res.ok || res.servers.length === 0) {
      setJsonFeedback(res.error || 'Invalid JSON payload.');
      return;
    }
    const first = res.servers[0]!;
    setMcpName(first.id);
    setMcpTransport(first.transport);
    setMcpCommand(first.command ?? '');
    setMcpArgs((first.args ?? []).join(' '));
    setMcpUrl(first.url ?? '');
    if (first.env) {
      setMcpEnvLines(
        Object.entries(first.env)
          .map(([k, v]) => `${k}=${v}`)
          .join('\n'),
      );
    }
    setShowJsonPaste(false);
    setJsonFeedback(
      res.servers.length > 1
        ? `"${first.id}" filled (${res.servers.length} servers in JSON).`
        : `"${first.id}" filled automatically.`,
    );
  };

  const handleProbeMcp = async (): Promise<void> => {
    setProbing(true);
    setProbeResult(null);
    try {
      const argsList = mcpArgs.trim() ? mcpArgs.trim().split(' ').filter(Boolean) : [];
      const res = await probeMcpServerConfig({
        id: mcpName.trim() || undefined,
        transport: mcpTransport,
        command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
        args: mcpTransport === 'stdio' ? argsList : undefined,
        url: mcpTransport !== 'stdio' ? mcpUrl.trim() : undefined,
      });
      setProbeResult(res);
    } finally {
      setProbing(false);
    }
  };

  const handleSaveMcp = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const id = mcpName.trim();
    if (!id) {
      setSaveMessage('Enter the MCP server name.');
      return;
    }
    setSavingMcp(true);
    setSaveMessage(null);
    try {
      const argsList = mcpArgs.trim() ? mcpArgs.trim().split(' ').filter(Boolean) : [];
      const res = await saveRealMcpServer({
        id,
        transport: mcpTransport,
        command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
        args: mcpTransport === 'stdio' ? argsList : undefined,
        url: mcpTransport !== 'stdio' ? mcpUrl.trim() : undefined,
        env: parseEnvMap(),
      });
      if (!res.ok) {
        setSaveMessage(res.error || 'Could not save the MCP server.');
        return;
      }
      setSaveMessage(`"${id}" saved to Gateway with secrets protected in the Vault.`);
      setMcpName('');
      setMcpCommand('');
      setMcpArgs('');
      setMcpUrl('');
      setMcpEnvLines('');
      setProbeResult(null);
      void refreshLiveFleet();
    } finally {
      setSavingMcp(false);
    }
  };

  const handleRunIngest = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ingestInput.trim()) return;
    setIngesting(true);
    setIngestError(null);
    setIngestedItems([]);
    setInstalledIngestIdx(new Set());
    try {
      const res = await ingestAgnosticSource(ingestMode, ingestInput.trim());
      if (!res.ok) {
        setIngestError(res.error || 'Could not inspect this source.');
        return;
      }
      setIngestedItems(res.items);
      if (res.items.length === 0) {
        setIngestError('No installable items found in this source.');
      }
    } finally {
      setIngesting(false);
    }
  };

  const handleInstallIngestedItem = async (item: AgnosticIngestItem, index: number): Promise<void> => {
    if (item.kind === 'mcp') {
      const res = await saveRealMcpServer({
        id: item.name,
        description: item.description,
        transport: item.transport ?? (item.url ? 'streamable-http' : 'stdio'),
        command: item.command,
        args: item.args,
        url: item.url,
      });
      if (res.ok) {
        setInstalledIngestIdx((prev) => new Set([...prev, index]));
      }
      return;
    }

    const ok = await desktopMarketplaceOperations.addCustomItem?.({
      type: item.kind === 'skill' ? 'skill' : 'plugin',
      name: item.name,
      description: item.description,
      command: item.sourceUrl || item.sourcePath || item.installUrls?.[0]?.url,
    });
    if (ok) {
      setInstalledIngestIdx((prev) => new Set([...prev, index]));
    }
  };

  const handleOpenForgeInChat = (): void => {
    window.dispatchEvent(
      new CustomEvent('zavorth:prefill-composer', {
        detail: {
          text: 'Use Zavorth Forge to create a new native skill or plugin for me. Ask first what I want to automate.',
          switchToChat: true,
        },
      }),
    );
  };

  return (
    <div className="space-y-6" data-testid="unified-ecosystem-studio">
      {/* Clean Underline Navigation — zero pill boxes, zero decorative icons */}
      <div
        role="tablist"
        className="flex items-center gap-6 border-b border-zv-line/45"
      >
        {(
          [
            { id: 'mcp', label: 'MCP Servers' },
            { id: 'ingest', label: 'Import source' },
            { id: 'kernel', label: 'Plugin Kernel & Forge' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            data-testid={`ecosystem-tab-${item.id}`}
            onClick={() => setTab(item.id)}
            className={`pb-2.5 text-[13px] font-medium transition-colors cursor-pointer border-b-2 -mb-px ${
              tab === item.id
                ? 'border-zv-primary text-zv-primary'
                : 'border-transparent text-zv-muted hover:text-zv-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Real MCP — Flat, Airy, Zero Nested Boxes */}
      {tab === 'mcp' && (
        <div className="space-y-7" data-testid="ecosystem-mcp-tab">
          {/* Curated 1-Click MCP Quick Picks */}
          <section className="space-y-3" data-testid="curated-mcp-shelf">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                  Quick connections
                </h4>
                <p className="m-0 text-[11.5px] text-zv-muted mt-0.5">
                  On-demand loading — prefills the server form below in 1 click.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCuratedShelf((prev) => !prev)}
                className="text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                {showCuratedShelf ? t('action.hide') : t('action.show')}
              </button>
            </div>

            {showCuratedShelf && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {CURATED_MCP_SHELF.map((tpl) => {
                  const templateTitle = tpl.titleKey ? t(tpl.titleKey) : (tpl.title ?? tpl.id);
                  return (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`curated-mcp-use-${tpl.id}`}
                    onClick={() => {
                      setMcpName(tpl.id);
                      setMcpTransport(tpl.transport);
                      setMcpCommand(tpl.command ?? '');
                      setMcpArgs((tpl.args ?? []).join(' '));
                      setMcpUrl(tpl.url ?? '');
                      setMcpEnvLines(tpl.envHint ?? '');
                      setProbeResult(null);
                      setSaveMessage(
                        tpl.zeroConfig
                          ? `${templateTitle} ready — test the connection or save to Gateway.`
                          : `${templateTitle} prefilled — enter the access credential below and save.`,
                      );
                    }}
                    className="group flex items-center gap-2.5 rounded-xl px-3 py-2 text-left bg-zv-raised/35 hover:bg-zv-hover border border-transparent hover:border-zv-line/60 transition-all cursor-pointer"
                  >
                    <BrandIcon name={tpl.brandIcon} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-zv-primary truncate">
                        {templateTitle}
                      </div>
                      <div className="text-[10.5px] text-zv-muted truncate">
                        {tpl.subtitle}
                      </div>
                    </div>
                  </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Flat Form Section separated by subtle hairline */}
          <form
            onSubmit={(e) => void handleSaveMcp(e)}
            className="pt-6 border-t border-zv-line/40 space-y-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                  Configure server
                </h4>
                <p className="m-0 text-[11.5px] text-zv-muted mt-0.5">
                  Security validation and secrets protected in the local Vault.
                </p>
              </div>
              <button
                type="button"
                data-testid="mcp-toggle-json-paste"
                onClick={() => setShowJsonPaste((prev) => !prev)}
                className="text-[12px] font-medium text-zv-accent hover:underline cursor-pointer"
              >
                {showJsonPaste ? 'Cancel JSON paste' : 'Paste JSON (Claude / Cursor)'}
              </button>
            </div>

            {showJsonPaste && (
              <div className="space-y-2 pb-2">
                <textarea
                  rows={4}
                  value={rawMcpJson}
                  onChange={(e) => setRawMcpJson(e.target.value)}
                  data-testid="mcp-json-paste-textarea"
                  placeholder='{"mcpServers": {"github": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"]}}}'
                  className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2.5 font-mono text-[11.5px] text-zv-primary outline-none focus:border-zv-accent resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    data-testid="mcp-apply-json-btn"
                    onClick={handleApplyPastedJson}
                    className="rounded-lg bg-zv-primary px-3 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer"
                  >
                    Apply JSON
                  </button>
                </div>
              </div>
            )}

            {jsonFeedback && (
              <p className="m-0 text-[11.5px] text-zv-accent">{jsonFeedback}</p>
            )}

            {/* Quiet inline transport selector */}
            <div className="flex items-center gap-4 text-[12px]">
              <span className="text-zv-muted">Transport</span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'stdio', label: 'stdio' },
                    { id: 'streamable-http', label: 'HTTP' },
                    { id: 'sse', label: 'SSE' },
                  ] as const
                ).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    data-testid={`mcp-transport-${tr.id}`}
                    onClick={() => setMcpTransport(tr.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                      mcpTransport === tr.id
                        ? 'bg-zv-raised text-zv-primary'
                        : 'text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-[11.5px] font-medium text-zv-secondary">
                  {t('bots.creator.name')}
                </label>
                <input
                  type="text"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                  placeholder="github, linear, postgres..."
                  data-testid="mcp-name-input"
                  className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
                />
              </div>

              {mcpTransport === 'stdio' ? (
                <div className="space-y-1.5">
                  <label className="block text-[11.5px] font-medium text-zv-secondary">
                    {t('approval.command')}
                  </label>
                  <input
                    type="text"
                    value={mcpCommand}
                    onChange={(e) => setMcpCommand(e.target.value)}
                    placeholder="npx, node, uvx..."
                    data-testid="mcp-command-input"
                    className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-[11.5px] font-medium text-zv-secondary">
                    Server endpoint URL
                  </label>
                  <input
                    type="url"
                    value={mcpUrl}
                    onChange={(e) => setMcpUrl(e.target.value)}
                    placeholder="https://mcp.example.com/mcp"
                    data-testid="mcp-url-input"
                    className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
                  />
                </div>
              )}
            </div>

            {mcpTransport === 'stdio' && (
              <div className="space-y-1.5">
                <label className="block text-[11.5px] font-medium text-zv-secondary">
                  {t('trajectory.toolArgs')}
                </label>
                <input
                  type="text"
                  value={mcpArgs}
                  onChange={(e) => setMcpArgs(e.target.value)}
                  placeholder="-y @modelcontextprotocol/server-github"
                  data-testid="mcp-args-input"
                  className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11.5px] font-medium text-zv-secondary">
                Variables and secrets <span className="text-zv-muted font-normal">(optional, 1 per line: KEY=VALUE)</span>
              </label>
              <textarea
                rows={2}
                value={mcpEnvLines}
                onChange={(e) => setMcpEnvLines(e.target.value)}
                placeholder="GITHUB_TOKEN=ghp_..."
                data-testid="mcp-env-input"
                className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2 font-mono text-[11.5px] text-zv-primary outline-none focus:border-zv-accent transition-colors resize-y"
              />
            </div>

            {probeResult && (
              <p
                data-testid="mcp-probe-result"
                className={`m-0 text-[12px] ${
                  probeResult.ok ? 'text-zv-success' : 'text-zv-warning'
                }`}
              >
                {probeResult.summary}
              </p>
            )}

            {saveMessage && (
              <p className="m-0 text-[12px] text-zv-success">{saveMessage}</p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={probing}
                data-testid="mcp-probe-btn"
                onClick={() => void handleProbeMcp()}
                className="rounded-lg border border-zv-line/60 bg-transparent hover:bg-zv-hover px-3.5 py-1.5 text-[12px] font-medium text-zv-secondary hover:text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
              >
                {probing ? 'Testing…' : t('providers.modal.testConnection')}
              </button>
              <button
                type="submit"
                disabled={savingMcp}
                data-testid="mcp-save-btn"
                className="rounded-lg bg-zv-primary px-4 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {savingMcp ? 'Saving…' : 'Save to Gateway'}
              </button>
            </div>
          </form>

          {/* Clean Hairline List of Active Gateway MCP Servers */}
          <section className="pt-6 border-t border-zv-line/40 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="m-0 text-[13px] font-semibold text-zv-primary">
                Active on Gateway ({liveServers.length})
              </h4>
              <button
                type="button"
                onClick={() => void refreshLiveFleet()}
                className="text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                {loadingFleet ? 'Refreshing…' : 'Refresh fleet'}
              </button>
            </div>

            {liveServers.length === 0 ? (
              <p className="m-0 text-[12px] text-zv-muted">
                No active MCP servers right now.
              </p>
            ) : (
              <div className="divide-y divide-zv-line/35">
                {liveServers.map((srv) => (
                  <div
                    key={srv.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`size-1.5 rounded-full shrink-0 ${
                          srv.status === 'connected' ? 'bg-zv-success-solid' : 'bg-zv-muted'
                        }`}
                      />
                      <span className="text-[12.5px] font-medium text-zv-primary truncate">
                        {srv.id}
                      </span>
                      {Array.isArray(srv.tools) && (
                        <span className="text-[11px] text-zv-muted">
                          {srv.tools.length} tools
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => void testGatewayMcpServer(srv.id).then(() => refreshLiveFleet())}
                        className="text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        {t('settings.machines.probe')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void runGatewayMcpOAuthFlow(srv.id).then(() => refreshLiveFleet())}
                        className="text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        OAuth
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void toggleGatewayMcpServer(srv.id, srv.status === 'disconnected').then(() =>
                            refreshLiveFleet(),
                          )
                        }
                        className="text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        {srv.status === 'disconnected' ? t('schedule.suggestions.accept') : t('schedule.pause')}
                      </button>
                      <button
                        type="button"
                        aria-label={`${t('cockpit.devices.remove')} ${srv.id}`}
                        onClick={() => void removeGatewayMcpServer(srv.id).then(() => refreshLiveFleet())}
                        className="text-zv-muted hover:text-zv-danger cursor-pointer"
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Agnostic Ingestion — Clean, Focused, Single Surface */}
      {tab === 'ingest' && (
        <div className="space-y-5" data-testid="ecosystem-ingest-tab">
          <form onSubmit={(e) => void handleRunIngest(e)} className="space-y-4">
            <div className="space-y-1">
              <h4 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                Import from any source
              </h4>
              <p className="m-0 text-[12px] text-zv-muted">
                Paste a public URL, Git repository, JSON manifest, or local folder path.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {(
                [
                  { id: 'url', label: 'URL or Git' },
                  { id: 'json', label: 'JSON / MCP' },
                  { id: 'folder', label: 'Local folder' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`ingest-mode-${m.id}`}
                  onClick={() => {
                    setIngestMode(m.id);
                    setIngestedItems([]);
                    setIngestError(null);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                    ingestMode === m.id
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {ingestMode === 'json' ? (
              <textarea
                rows={5}
                value={ingestInput}
                onChange={(e) => setIngestInput(e.target.value)}
                data-testid="ingest-value-input"
                placeholder='{"mcpServers": {...}} or JSON manifest'
                className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2.5 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent resize-y"
              />
            ) : (
              <input
                type="text"
                value={ingestInput}
                onChange={(e) => setIngestInput(e.target.value)}
                data-testid="ingest-value-input"
                placeholder={
                  ingestMode === 'url'
                    ? 'https://github.com/org/repo'
                    : 'C:\\path\\to\\folder'
                }
                className="w-full rounded-xl border border-zv-line/60 bg-zv-canvas px-3 py-2.5 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent"
              />
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11.5px] text-zv-muted">
                SSRF checks and risk analysis run before installation.
              </span>
              <button
                type="submit"
                disabled={ingesting || !ingestInput.trim()}
                data-testid="ingest-analyze-btn"
                className="rounded-lg bg-zv-primary px-4 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {ingesting ? 'Analyzing…' : 'Analyze'}
              </button>
            </div>

            {ingestError && (
              <p className="m-0 text-[12px] text-zv-warning">{ingestError}</p>
            )}
          </form>

          {ingestedItems.length > 0 && (
            <div
              className="divide-y divide-zv-line/40 border-t border-zv-line/40 pt-2"
              data-testid="ingest-results-list"
            >
              {ingestedItems.map((item, idx) => {
                const isInstalled = installedIngestIdx.has(idx);
                return (
                  <div
                    key={`${item.name}-${idx}`}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-medium text-zv-primary truncate">
                          {item.name}
                        </span>
                        <span className="text-[11px] uppercase text-zv-muted">
                          {item.kind}
                        </span>
                        {item.riskLevel && (
                          <span
                            className={`text-[11px] ${
                              item.blocked
                                ? 'text-zv-danger'
                                : item.riskLevel === 'high'
                                  ? 'text-zv-warning'
                                  : 'text-zv-success'
                            }`}
                          >
                            {item.blocked ? t('onboarding.stepStatuses.blocked.label') : `${t('approval.risk')} ${item.riskLevel}`}
                          </span>
                        )}
                      </div>
                      <p className="m-0 text-[11.5px] text-zv-muted line-clamp-1 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(item.blocked) || isInstalled}
                      onClick={() => void handleInstallIngestedItem(item, idx)}
                      className="shrink-0 rounded-lg bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 disabled:opacity-45 cursor-pointer"
                    >
                      {isInstalled ? t('marketplace.installed') : t('marketplace.install')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Plugin Kernel & Zavorth Forge — Flat, Zero Double-Wrapping */}
      {tab === 'kernel' && (
        <div className="space-y-5" data-testid="ecosystem-kernel-tab">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zv-line/40">
            <div>
              <h4 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                Zavorth Forge
              </h4>
              <p className="m-0 text-[12px] text-zv-muted mt-0.5">
                Build native skills, plugins, or connectors by chatting with the assistant.
              </p>
            </div>
            <button
              type="button"
              data-testid="ecosystem-open-forge-btn"
              onClick={handleOpenForgeInChat}
              className="rounded-lg bg-zv-primary px-4 py-1.5 text-[12px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
            >
              Create in chat
            </button>
          </div>

          <PluginKernelManagerPanel />
        </div>
      )}
    </div>
  );
};
