import React, { useEffect, useState } from 'react';
import {
  IconBrain,
  IconBrowser,
  IconCalendarTime,
  IconCheck,
  IconCode,
  IconDeviceDesktop,
  IconEye,
  IconMicrophone,
  IconNetwork,
  IconPlugConnected,
  IconPlus,
  IconTerminal2,
  IconUsersGroup,
  IconWorld,
} from '@tabler/icons-react';
import { BrandIcon, useTranslator } from '@zavorth/ui';
import { useStore } from '@nanostores/react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import {
  applyAudienceProfile,
  desktopPreferencesStore,
  WORKSPACE_AUDIENCE_PROFILES,
} from '@/core/settings/DesktopPreferencesBus';

export interface ToolsetItem {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly enabled: boolean;
}

export interface CoupledExternalAgentItem {
  readonly id: string;
  readonly label: string;
  readonly adapter: string;
  readonly command: string | null;
  readonly endpoint: string | null;
  readonly isolation: string;
  readonly capabilities: readonly string[];
  readonly enabled: boolean;
  readonly registered?: boolean;
  readonly source?: string;
}

interface ExternalAgentProbeState {
  readonly ok: boolean;
  readonly status: 'consent-required' | 'registered' | 'preview' | 'failed';
  readonly summary: string;
  readonly resolvedPath: string | null;
  readonly acceptedKinds: readonly string[];
  readonly latencyMs: number | null;
}

interface ExternalAgentActionResponse {
  readonly ok?: boolean;
  readonly status?: 'consent-required' | 'registered' | 'preview' | 'failed';
  readonly summary?: string;
  readonly resolvedPath?: string | null;
  readonly latencyMs?: number | null;
  readonly accepted?: ReadonlyArray<{ readonly kind?: string }>;
  readonly error?: string | null;
}

const DEFAULT_TOOLSETS: readonly ToolsetItem[] = [
  { id: 'web', label: 'Web Search & Fetch', description: 'Searches up-to-date information and reads web pages.', enabled: true },
  { id: 'browser', label: 'Automated Browser', description: 'Opens websites, clicks buttons, fills forms, and captures screens.', enabled: true },
  { id: 'terminal', label: 'Terminal & Commands', description: 'Runs local commands and scripts under supervision.', enabled: true },
  { id: 'files', label: 'Files & Code', description: 'Reads, edits, organizes, and refactors project files.', enabled: true },
  { id: 'vision', label: 'Vision & Screen', description: 'Analyzes images, screenshots, and visual elements.', enabled: true },
  { id: 'voice', label: 'Voice & Live Talk', description: 'Real-time voice conversation with spoken responses.', enabled: true },
  { id: 'schedule', label: 'Schedules & Routines', description: 'Creates reminders and runs automated tasks on schedule.', enabled: true },
  { id: 'delegation', label: 'Parallel Subagents', description: 'Splits complex tasks across specialized assistants.', enabled: true },
  { id: 'memory', label: 'Long-Term Memory', description: 'Remembers preferences, context, and history across conversations.', enabled: true },
];

const DEFAULT_EXTERNAL_AGENTS: readonly CoupledExternalAgentItem[] = [
  { id: 'claude-code', label: 'Claude Code', adapter: 'cli', command: 'claude', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'codex-cli', label: 'Codex CLI', adapter: 'cli', command: 'codex', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'gemini-cli', label: 'Gemini CLI', adapter: 'cli', command: 'gemini', endpoint: null, isolation: 'local-supervised', capabilities: ['text-generation', 'code-generation'], enabled: true },
  { id: 'opencode-cli', label: 'OpenCode', adapter: 'cli', command: 'opencode', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'ai-studio', label: 'Google AI Studio', adapter: 'http', command: null, endpoint: 'https://generativelanguage.googleapis.com/v1beta', isolation: 'local-supervised', capabilities: ['text-generation', 'vision'], enabled: true },
  { id: 'acp-bridge', label: 'ACP Agents', adapter: 'acp', command: null, endpoint: 'stdio / local-port', isolation: 'local-supervised', capabilities: ['tool-introspection', 'task-delegation'], enabled: true },
  { id: 'ui-bridge-desktop', label: 'Desktop Apps (UI Bridge)', adapter: 'ui-bridge', command: null, endpoint: 'window-capture', isolation: 'local-supervised', capabilities: ['screen-read', 'permission-detect'], enabled: true },
];

function renderToolsetGlyph(id: string): React.ReactElement {
  switch (id) {
    case 'web':
      return <IconWorld size={17} stroke={1.7} />;
    case 'browser':
      return <IconBrowser size={17} stroke={1.7} />;
    case 'terminal':
      return <IconTerminal2 size={17} stroke={1.7} />;
    case 'files':
      return <IconCode size={17} stroke={1.7} />;
    case 'vision':
      return <IconEye size={17} stroke={1.7} />;
    case 'voice':
      return <IconMicrophone size={17} stroke={1.7} />;
    case 'schedule':
      return <IconCalendarTime size={17} stroke={1.7} />;
    case 'delegation':
      return <IconUsersGroup size={17} stroke={1.7} />;
    case 'memory':
      return <IconBrain size={17} stroke={1.7} />;
    default:
      return <IconCode size={17} stroke={1.7} />;
  }
}

function resolveExternalAgentBrand(id: string): string | null {
  const norm = id.toLowerCase();
  if (norm.includes('claude')) return 'claude';
  if (norm.includes('codex')) return 'openai';
  if (norm.includes('gemini')) return 'gemini';
  if (norm.includes('opencode')) return 'opencode';
  if (norm.includes('ai-studio') || norm.includes('jules')) return 'google';
  return null;
}

function describeAdapterHuman(adapter: string): string {
  switch (adapter.toLowerCase()) {
    case 'cli':
      return 'Local terminal (CLI)';
    case 'http':
      return 'Direct cloud connection (HTTPS)';
    case 'acp':
      return 'Open Agent Protocol (ACP)';
    case 'ui-bridge':
      return 'Local window visual capture';
    default:
      return adapter.toUpperCase();
  }
}

export const ToolsetsPanel: React.FC = () => {
  const desktopPrefs = useStore(desktopPreferencesStore);
  const [toolsets, setToolsets] = useState<readonly ToolsetItem[]>(DEFAULT_TOOLSETS);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchGatewayHttpJson<{ ok?: boolean; toolsets?: readonly ToolsetItem[] }>(
      '/api/marketplace/toolsets',
      { method: 'GET' },
    ).then((res) => {
      if (!cancelled && res.ok && Array.isArray(res.data?.toolsets)) {
        setToolsets(res.data.toolsets);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async (item: ToolsetItem): Promise<void> => {
    const nextEnabled = !item.enabled;
    setBusyId(item.id);
    setToolsets((prev) =>
      prev.map((ts) => (ts.id === item.id ? { ...ts, enabled: nextEnabled } : ts)),
    );
    try {
      await fetchGatewayHttpJson('/api/marketplace/toolsets', {
        method: 'POST',
        body: JSON.stringify({ toolsetId: item.id, enabled: nextEnabled }),
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = toolsets.filter((ts) => ts.enabled).length;

  return (
    <div className="space-y-4" data-testid="toolsets-panel">
      <div className="flex items-baseline justify-between">
        <div>
          <h4 className="m-0 text-[14px] font-semibold text-zv-primary">
            What Zavorth can use
          </h4>
          <p className="m-0 text-[12px] text-zv-muted mt-0.5">
            Enable or pause each skill group with one click.
          </p>
        </div>
        <span className="text-[12px] font-medium text-zv-secondary">
          {activeCount} of {toolsets.length} enabled
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" data-testid="toolsets-audience-presets">
        {WORKSPACE_AUDIENCE_PROFILES.map((profile) => {
          const active = desktopPrefs.audienceProfile === profile.id;
          return (
            <button
              key={profile.id}
              type="button"
              data-testid={`toolset-preset-${profile.id}`}
              onClick={() => {
                setToolsets((prev) =>
                  prev.map((ts) => ({
                    ...ts,
                    enabled: profile.enabledToolsets.includes(
                      ts.id as (typeof profile.enabledToolsets)[number],
                    ),
                  })),
                );
                void applyAudienceProfile(profile.id, true);
              }}
              title={profile.summary}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                active
                  ? 'border-zv-accent bg-zv-accent/12 text-zv-primary'
                  : 'border-zv-line/60 text-zv-muted hover:text-zv-primary'
              }`}
            >
              {profile.label}
            </button>
          );
        })}
      </div>

      <div className="divide-y divide-zv-line/35 border-t border-zv-line/40">
        {toolsets.map((ts) => (
          <div
            key={ts.id}
            data-testid={`toolset-row-${ts.id}`}
            className="flex items-center justify-between gap-4 py-3.5 px-2 -mx-2 rounded-xl hover:bg-zv-hover/40 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  ts.enabled
                    ? 'bg-zv-raised/80 border-zv-line/50 text-zv-primary'
                    : 'bg-zv-sunken/50 border-zv-line/30 text-zv-muted'
                }`}
              >
                {renderToolsetGlyph(ts.id)}
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-zv-primary">{ts.label}</div>
                <p className="m-0 text-[12px] text-zv-muted mt-0.5 leading-snug">
                  {ts.description}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ts.enabled}
              disabled={busyId === ts.id}
              data-testid={`toolset-toggle-${ts.id}`}
              onClick={() => void handleToggle(ts)}
              className={`w-10 h-5 rounded-full transition-colors flex items-center px-0.5 shrink-0 cursor-pointer disabled:opacity-50 ${
                ts.enabled ? 'bg-zv-success-solid' : 'bg-zv-line/60'
              }`}
            >
              <span
                className={`size-4 rounded-full bg-zv-canvas shadow-xs transition-transform ${
                  ts.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const CoupledExternalAgentsPanel: React.FC = () => {
  const t = useTranslator();
  const [agents, setAgents] = useState<readonly CoupledExternalAgentItem[]>(DEFAULT_EXTERNAL_AGENTS);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [probeStates, setProbeStates] = useState<Readonly<Record<string, ExternalAgentProbeState>>>({});
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customTarget, setCustomTarget] = useState('');
  const [customIsolation, setCustomIsolation] = useState<'local-supervised' | 'wsl' | 'docker'>('local-supervised');
  const [customBusy, setCustomBusy] = useState(false);
  const [customFeedback, setCustomFeedback] = useState<ExternalAgentProbeState | null>(null);

  const loadCatalog = async (): Promise<void> => {
    const res = await fetchGatewayHttpJson<{ ok?: boolean; agents?: readonly CoupledExternalAgentItem[] }>(
      '/api/external-agents/catalog',
      { method: 'GET' },
    );
    if (res.ok && Array.isArray(res.data?.agents) && res.data.agents.length > 0) {
      setAgents(res.data.agents);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const parseProbeResponse = (
    res: { ok: boolean; data: ExternalAgentActionResponse | null },
    fallbackOffline: string,
  ): ExternalAgentProbeState => {
    const data = res.data;
    const acceptedKinds = Array.isArray(data?.accepted)
      ? data.accepted
          .map((item) => (typeof item?.kind === 'string' ? item.kind.toUpperCase() : ''))
          .filter(Boolean)
      : [];
    const status = data?.status ?? (res.ok && data?.ok ? 'preview' : 'failed');
    return {
      ok: Boolean(res.ok && data?.ok),
      status,
      summary: data?.summary || data?.error || fallbackOffline,
      resolvedPath: typeof data?.resolvedPath === 'string' ? data.resolvedPath : null,
      acceptedKinds,
      latencyMs: typeof data?.latencyMs === 'number' ? data.latencyMs : null,
    };
  };

  const handleProbe = async (agent: CoupledExternalAgentItem): Promise<void> => {
    setBusyId(agent.id);
    try {
      const res = await fetchGatewayHttpJson<ExternalAgentActionResponse>(
        '/api/external-agents/probe',
        {
          method: 'POST',
          body: JSON.stringify({
            agentId: agent.id,
            label: agent.label,
            adapter: agent.adapter,
            command: agent.command,
            endpoint: agent.endpoint,
            isolation: agent.isolation,
            consent: true,
          }),
        },
      );
      setProbeStates((prev) => ({
        ...prev,
        [agent.id]: parseProbeResponse(res, 'Local Gateway offline for live transport probing.'),
      }));
    } finally {
      setBusyId(null);
    }
  };

  const handleConnect = async (agent: CoupledExternalAgentItem): Promise<void> => {
    setBusyId(agent.id);
    try {
      const res = await fetchGatewayHttpJson<ExternalAgentActionResponse>(
        '/api/external-agents/connect',
        {
          method: 'POST',
          body: JSON.stringify({
            agentId: agent.id,
            label: agent.label,
            adapter: agent.adapter,
            command: agent.command,
            endpoint: agent.endpoint,
            isolation: agent.isolation,
            consent: true,
            approvalGranted: true,
            enableLive: true,
          }),
        },
      );
      const nextState = parseProbeResponse(res, 'Local Gateway offline for governed coupling.');
      setProbeStates((prev) => ({ ...prev, [agent.id]: nextState }));
      if (nextState.status === 'registered') {
        await loadCatalog();
      }
    } finally {
      setBusyId(null);
    }
  };

  const runCustomAction = async (mode: 'probe' | 'connect'): Promise<void> => {
    const trimmedTarget = customTarget.trim();
    const trimmedLabel = customLabel.trim() || trimmedTarget;
    if (!trimmedTarget) return;
    const isUrl = /^https?:\/\//i.test(trimmedTarget);
    const tokens = isUrl ? [] : trimmedTarget.split(/\s+/).filter(Boolean);
    const command = isUrl ? null : tokens[0] ?? null;
    const args = isUrl ? null : tokens.slice(1);
    const endpoint = isUrl ? trimmedTarget : null;
    const slug = trimmedLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-agent';

    setCustomBusy(true);
    try {
      const res = await fetchGatewayHttpJson<ExternalAgentActionResponse>(
        mode === 'connect' ? '/api/external-agents/connect' : '/api/external-agents/probe',
        {
          method: 'POST',
          body: JSON.stringify({
            agentId: slug,
            label: trimmedLabel,
            adapter: isUrl ? 'http' : 'cli',
            command,
            args: args && args.length > 0 ? args : undefined,
            endpoint,
            isolation: customIsolation,
            consent: true,
            approvalGranted: mode === 'connect',
            enableLive: mode === 'connect',
          }),
        },
      );
      const state = parseProbeResponse(res, 'Local Gateway offline.');
      setCustomFeedback(state);
      if (state.status === 'registered') {
        setCustomLabel('');
        setCustomTarget('');
        await loadCatalog();
      }
    } finally {
      setCustomBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="coupled-external-agents-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="m-0 text-[14px] font-semibold text-zv-primary">
            Universal External Agent Coupling
          </h4>
          <p className="m-0 text-[12px] text-zv-muted mt-0.5">
            Automatically negotiates ACP, MCP, HTTPS, CLI, or supervised desktop capture for any agent.
          </p>
        </div>
        <button
          type="button"
          data-testid="external-agent-add-custom-toggle"
          onClick={() => setShowCustomForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line/60 bg-zv-canvas hover:bg-zv-hover px-3 py-1.5 text-[12px] font-medium text-zv-primary transition-colors cursor-pointer"
        >
          <IconPlus size={14} stroke={1.8} />
          <span>{showCustomForm ? 'Close form' : 'Connect any agent'}</span>
        </button>
      </div>

      {showCustomForm && (
        <div
          data-testid="external-agent-custom-form"
          className="space-y-3 border-t border-b border-zv-line/40 py-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zv-secondary mb-1">
                {t('profile.displayName')}
              </label>
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Any CLI, local daemon, or HTTPS agent"
                data-testid="external-agent-custom-label"
                className="w-full rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 py-2 text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zv-secondary mb-1">
                Command or URL (auto-negotiated)
              </label>
              <input
                type="text"
                value={customTarget}
                onChange={(e) => setCustomTarget(e.target.value)}
                placeholder="e.g. my-agent-cli or https://agent.local/mcp"
                data-testid="external-agent-custom-target"
                className="w-full rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 py-2 text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['local-supervised', 'wsl', 'docker'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCustomIsolation(mode)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                    customIsolation === mode
                      ? 'border-zv-accent bg-zv-accent/12 text-zv-primary'
                      : 'border-zv-line/50 text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {mode === 'local-supervised' ? 'Local supervised' : mode.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={customBusy || !customTarget.trim()}
                data-testid="external-agent-custom-probe"
                onClick={() => void runCustomAction('probe')}
                className="rounded-lg border border-zv-line/60 bg-zv-canvas hover:bg-zv-hover px-3 py-1.5 text-[12px] font-medium text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
              >
                {customBusy ? 'Negotiating…' : 'Probe transport'}
              </button>
              <button
                type="button"
                disabled={customBusy || !customTarget.trim()}
                data-testid="external-agent-custom-connect"
                onClick={() => void runCustomAction('connect')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-50 transition-opacity cursor-pointer"
              >
                <IconPlugConnected size={14} stroke={1.8} />
                <span>Approve & Couple</span>
              </button>
            </div>
          </div>

          {customFeedback && (
            <p
              data-testid="external-agent-custom-feedback"
              className={`m-0 text-[12px] ${
                customFeedback.ok ? 'text-zv-success' : 'text-zv-muted'
              }`}
            >
              {customFeedback.summary}
            </p>
          )}
        </div>
      )}

      <div className="divide-y divide-zv-line/35 border-t border-zv-line/40">
        {agents.map((agent) => {
          const brand = resolveExternalAgentBrand(agent.id);
          const probe = probeStates[agent.id];
          const isRegistered = Boolean(agent.registered) || probe?.status === 'registered';
          const canApprove = probe?.status === 'preview' && !isRegistered;
          const isBusy = busyId === agent.id;
          return (
            <div
              key={agent.id}
              data-testid={`external-agent-row-${agent.id}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5 px-2 -mx-2 rounded-xl hover:bg-zv-hover/40 transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                {brand ? (
                  <BrandIcon name={brand} size={36} />
                ) : (
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zv-raised/80 border border-zv-line/50 text-zv-primary">
                    {agent.adapter === 'ui-bridge' ? (
                      <IconDeviceDesktop size={17} stroke={1.7} />
                    ) : (
                      <IconNetwork size={17} stroke={1.7} />
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-zv-primary truncate">
                      {agent.label}
                    </span>
                    <span
                      className={`size-1.5 rounded-full shrink-0 ${
                        isRegistered || probe?.ok
                          ? 'bg-zv-success-solid'
                          : probe && !probe.ok
                            ? 'bg-zv-danger'
                            : 'bg-zv-muted'
                      }`}
                    />
                    {isRegistered && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zv-success">
                        <IconCheck size={12} stroke={2.2} />
                        <span>Coupled</span>
                      </span>
                    )}
                  </div>
                  <p className="m-0 mt-0.5 text-[12px] text-zv-muted truncate">
                    {probe?.summary || describeAdapterHuman(agent.adapter)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  data-testid={`external-agent-probe-${agent.id}`}
                  onClick={() => void handleProbe(agent)}
                  className="rounded-lg border border-zv-line/55 bg-zv-canvas hover:bg-zv-hover px-3 py-1.5 text-[12px] font-medium text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isBusy ? 'Probing…' : 'Probe'}
                </button>
                {canApprove && (
                  <button
                    type="button"
                    disabled={isBusy}
                    data-testid={`external-agent-connect-${agent.id}`}
                    onClick={() => void handleConnect(agent)}
                    className="rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-3 py-1.5 text-[12px] font-medium disabled:opacity-50 transition-opacity cursor-pointer"
                  >
                    Couple
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
