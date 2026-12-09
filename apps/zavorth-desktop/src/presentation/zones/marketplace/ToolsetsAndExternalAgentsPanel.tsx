import React, { useEffect, useMemo, useState } from 'react';
import {
  IconArrowLeft,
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
  IconSearch,
  IconTerminal2,
  IconUsersGroup,
  IconWorld,
} from '@tabler/icons-react';
import { BrandIcon, useLocale, useTranslator } from '@zavorth/ui';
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
  { id: 'codex-cli', label: 'OpenAI Codex CLI', adapter: 'cli', command: 'codex', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'gemini-cli', label: 'Gemini CLI', adapter: 'cli', command: 'gemini', endpoint: null, isolation: 'local-supervised', capabilities: ['text-generation', 'code-generation'], enabled: true },
  { id: 'opencode-cli', label: 'OpenCode', adapter: 'cli', command: 'opencode', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'cursor-agent', label: 'Cursor Agent', adapter: 'cli', command: 'cursor-agent', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'windsurf-cascade', label: 'Windsurf Cascade', adapter: 'cli', command: 'windsurf', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'file-editing'], enabled: true },
  { id: 'github-copilot-cli', label: 'GitHub Copilot CLI', adapter: 'cli', command: 'gh', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'shell'], enabled: true },
  { id: 'aider-cli', label: 'Aider', adapter: 'cli', command: 'aider', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'git'], enabled: true },
  { id: 'cline-agent', label: 'Cline', adapter: 'acp', command: 'cline', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation', 'task-delegation'], enabled: true },
  { id: 'goose-agent', label: 'Goose', adapter: 'cli', command: 'goose', endpoint: null, isolation: 'local-supervised', capabilities: ['task-delegation', 'mcp'], enabled: true },
  { id: 'qwen-code', label: 'Qwen Code', adapter: 'cli', command: 'qwen', endpoint: null, isolation: 'local-supervised', capabilities: ['code-generation'], enabled: true },
  { id: 'ai-studio', label: 'Google AI Studio', adapter: 'http', command: null, endpoint: 'https://generativelanguage.googleapis.com/v1beta', isolation: 'local-supervised', capabilities: ['text-generation', 'vision'], enabled: true },
  { id: 'acp-bridge', label: 'Agentes ACP', adapter: 'acp', command: null, endpoint: 'stdio / local-port', isolation: 'local-supervised', capabilities: ['tool-introspection', 'task-delegation'], enabled: true },
  { id: 'ui-bridge-desktop', label: 'Apps Desktop (Janela)', adapter: 'ui-bridge', command: null, endpoint: 'window-capture', isolation: 'local-supervised', capabilities: ['screen-read', 'permission-detect'], enabled: true },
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
  if (norm.includes('cursor')) return 'cursor';
  if (norm.includes('windsurf')) return 'windsurf';
  if (norm.includes('github') || norm.includes('copilot')) return 'github';
  if (norm.includes('qwen')) return 'qwen';
  if (norm.includes('ai-studio') || norm.includes('jules')) return 'google';
  return null;
}

function describeAdapterHuman(adapter: string): string {
  switch (adapter.toLowerCase()) {
    case 'cli':
      return 'Local terminal (CLI)';
    case 'http':
      return 'Direct cloud (HTTPS)';
    case 'acp':
      return 'Open protocol (ACP)';
    case 'ui-bridge':
      return 'Window capture';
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
  const [search, setSearch] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<CoupledExternalAgentItem | null>(null);
  const [customMode, setCustomMode] = useState(false);

  const [draftLabel, setDraftLabel] = useState('');
  const [draftTarget, setDraftTarget] = useState('');
  const [draftIsolation, setDraftIsolation] = useState<'local-supervised' | 'wsl' | 'docker'>('local-supervised');
  const [draftWslDistro, setDraftWslDistro] = useState('');
  const [draftDockerImage, setDraftDockerImage] = useState('');
  const [draftRoot, setDraftRoot] = useState('');
  const [draftPromptMode, setDraftPromptMode] = useState<'stdin' | 'arg' | 'json'>('stdin');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ExternalAgentProbeState | null>(null);

  const loadCatalog = async (): Promise<void> => {
    const res = await fetchGatewayHttpJson<{ ok?: boolean; agents?: readonly CoupledExternalAgentItem[] }>(
      '/api/external-agents/catalog',
      { method: 'GET' },
    );
    if (res.ok && Array.isArray(res.data?.agents) && res.data.agents.length > 0) {
      const merged = new Map<string, CoupledExternalAgentItem>();
      for (const item of DEFAULT_EXTERNAL_AGENTS) merged.set(item.id, item);
      for (const item of res.data.agents) {
        const prev = merged.get(item.id);
        merged.set(item.id, prev ? { ...prev, ...item } : item);
      }
      setAgents(Array.from(merged.values()));
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.adapter.toLowerCase().includes(q) ||
        (a.command ?? '').toLowerCase().includes(q),
    );
  }, [agents, search]);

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

  const openAgentSetup = (agent: CoupledExternalAgentItem): void => {
    setSelectedAgent(agent);
    setCustomMode(false);
    setDraftLabel(agent.label);
    setDraftTarget(agent.command ?? agent.endpoint ?? '');
    setDraftIsolation(
      agent.isolation === 'wsl' || agent.isolation === 'docker' ? agent.isolation : 'local-supervised',
    );
    setDraftWslDistro('');
    setDraftDockerImage('');
    setDraftRoot('');
    setDraftPromptMode('stdin');
    setShowAdvanced(false);
    setFeedback(null);
  };

  const openCustomSetup = (): void => {
    setSelectedAgent(null);
    setCustomMode(true);
    setDraftLabel('');
    setDraftTarget('');
    setDraftIsolation('local-supervised');
    setDraftWslDistro('');
    setDraftDockerImage('');
    setDraftRoot('');
    setDraftPromptMode('stdin');
    setShowAdvanced(false);
    setFeedback(null);
  };

  const closeSetup = (): void => {
    setSelectedAgent(null);
    setCustomMode(false);
    setFeedback(null);
  };

  const executeConnection = async (mode: 'probe' | 'connect'): Promise<void> => {
    const trimmedTarget = draftTarget.trim();
    const label = draftLabel.trim() || selectedAgent?.label || trimmedTarget;
    const isUrl = /^https?:\/\//i.test(trimmedTarget);
    const tokens = isUrl ? [] : trimmedTarget.split(/\s+/).filter(Boolean);
    const command = isUrl ? null : tokens[0] ?? selectedAgent?.command ?? null;
    const args = isUrl ? null : tokens.slice(1);
    const endpoint = isUrl ? trimmedTarget : selectedAgent?.endpoint ?? null;
    const agentId =
      selectedAgent?.id ||
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') ||
      'custom-agent';

    setBusy(true);
    try {
      const res = await fetchGatewayHttpJson<ExternalAgentActionResponse>(
        mode === 'connect' ? '/api/external-agents/connect' : '/api/external-agents/probe',
        {
          method: 'POST',
          body: JSON.stringify({
            agentId,
            label,
            adapter: selectedAgent?.adapter ?? (isUrl ? 'http' : 'cli'),
            command,
            args: args && args.length > 0 ? args : undefined,
            endpoint,
            root: draftRoot.trim() || undefined,
            promptMode: draftPromptMode,
            isolation: draftIsolation,
            wslDistro: draftIsolation === 'wsl' ? draftWslDistro.trim() || undefined : undefined,
            dockerImage: draftIsolation === 'docker' ? draftDockerImage.trim() || undefined : undefined,
            consent: true,
            approvalGranted: mode === 'connect',
            enableLive: mode === 'connect',
          }),
        },
      );
      const next = parseProbeResponse(
        res,
        'Local Gateway offline. Start the Gateway to probe and couple.',
      );
      setFeedback(next);
      if (next.status === 'registered') {
        await loadCatalog();
      }
    } finally {
      setBusy(false);
    }
  };

  if (selectedAgent || customMode) {
    const brand = selectedAgent ? resolveExternalAgentBrand(selectedAgent.id) : null;
    const isUiBridge = selectedAgent?.adapter === 'ui-bridge';
    return (
      <div className="space-y-5" data-testid="external-agent-custom-form">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={closeSetup}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            <IconArrowLeft size={14} stroke={1.8} />
            <span>{t('externalAgents.backToAll')}</span>
          </button>
        </div>

        <div className="flex items-center gap-3.5">
          {brand ? (
            <BrandIcon name={brand} size={40} />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-zv-raised border border-zv-line/60 text-zv-primary">
              {isUiBridge ? <IconDeviceDesktop size={19} stroke={1.7} /> : <IconNetwork size={19} stroke={1.7} />}
            </div>
          )}
          <div className="min-w-0">
            <h4 className="m-0 text-[15px] font-semibold text-zv-primary">
              {selectedAgent ? selectedAgent.label : 'Connect any external agent'}
            </h4>
            <p className="m-0 text-[12px] text-zv-muted mt-0.5">
              {t('externalAgents.connectDesc')}
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-zv-line/40 pt-4">
          {customMode && (
            <div>
              <label className="block text-[12px] font-medium text-zv-secondary mb-1.5">
                External agent name
              </label>
              <input
                type="text"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="e.g. My Local Agent"
                data-testid="external-agent-custom-label"
                className="w-full h-9 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
          )}

          {!isUiBridge && (
            <div>
              <label className="block text-[12px] font-medium text-zv-secondary mb-1.5">
                {t('externalAgents.targetLabel')}
              </label>
              <input
                type="text"
                value={draftTarget}
                onChange={(e) => setDraftTarget(e.target.value)}
                placeholder={t('externalAgents.targetPlaceholder')}
                data-testid="external-agent-custom-target"
                className="w-full h-9 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] font-medium text-zv-secondary mb-1.5">
              {t('externalAgents.environmentLabel')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'local-supervised', label: 'Local supervised' },
                  { id: 'wsl', label: 'WSL (Linux)' },
                  { id: 'docker', label: 'Docker' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`external-agent-isolation-${opt.id}`}
                  onClick={() => setDraftIsolation(opt.id)}
                  className={`h-9 rounded-lg border text-[12px] font-medium transition-colors cursor-pointer ${
                    draftIsolation === opt.id
                      ? 'border-zv-accent bg-zv-accent/12 text-zv-primary'
                      : 'border-zv-line/55 bg-zv-sunken/30 text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {draftIsolation === 'wsl' && (
            <div data-testid="external-agent-wsl-field">
              <label className="block text-[12px] font-medium text-zv-secondary mb-1.5">
                {t('externalAgents.wslDistroLabel')}
              </label>
              <input
                type="text"
                value={draftWslDistro}
                onChange={(e) => setDraftWslDistro(e.target.value)}
                placeholder="e.g. Ubuntu (blank uses default)"
                className="w-full h-9 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
          )}

          {draftIsolation === 'docker' && (
            <div data-testid="external-agent-docker-field">
              <label className="block text-[12px] font-medium text-zv-secondary mb-1.5">
                {t('externalAgents.dockerImageLabel')}
              </label>
              <input
                type="text"
                value={draftDockerImage}
                onChange={(e) => setDraftDockerImage(e.target.value)}
                placeholder="e.g. node:22-slim"
                className="w-full h-9 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-3 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
              />
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="text-[11.5px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            >
              {showAdvanced
                ? 'Hide advanced options'
                : 'Advanced options (workspace & prompt mode)'}
            </button>
            {showAdvanced && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-medium text-zv-secondary mb-1">
                    {t('externalAgents.workspaceLabel')}
                  </label>
                  <input
                    type="text"
                    value={draftRoot}
                    onChange={(e) => setDraftRoot(e.target.value)}
                    placeholder={t('externalAgents.workspacePlaceholder')}
                    className="w-full h-8 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-2.5 text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-medium text-zv-secondary mb-1">
                    {t('externalAgents.promptModeLabel')}
                  </label>
                  <select
                    value={draftPromptMode}
                    onChange={(e) => setDraftPromptMode(e.target.value as 'stdin' | 'arg' | 'json')}
                    className="w-full h-8 rounded-lg border border-zv-line/60 bg-zv-sunken/50 px-2.5 text-[12px] text-zv-primary focus:outline-none focus:border-zv-accent"
                  >
                    <option value="stdin">{t('externalAgents.promptStdin')}</option>
                    <option value="arg">{t('externalAgents.promptArg')}</option>
                    <option value="json">{t('externalAgents.promptJson')}</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {feedback && (
            <div
              data-testid="external-agent-custom-feedback"
              className={`rounded-lg px-3 py-2.5 text-[12px] border ${
                feedback.ok
                  ? 'border-zv-success/30 bg-zv-success/10 text-zv-success'
                  : 'border-zv-line/60 bg-zv-sunken/50 text-zv-secondary'
              }`}
            >
              {feedback.summary}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy || (!isUiBridge && !draftTarget.trim())}
              data-testid="external-agent-custom-probe"
              onClick={() => void executeConnection('probe')}
              className="h-9 rounded-lg border border-zv-line/60 bg-zv-canvas hover:bg-zv-hover px-3.5 text-[12px] font-medium text-zv-primary disabled:opacity-50 transition-colors cursor-pointer"
            >
              {busy ? 'Testing…' : 'Test connection'}
            </button>
            <button
              type="button"
              disabled={busy || (!isUiBridge && !draftTarget.trim())}
              data-testid="external-agent-custom-connect"
              onClick={() => void executeConnection('connect')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-4 text-[12px] font-medium disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <IconPlugConnected size={14} stroke={1.8} />
              <span>{t('externalAgents.connectBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="coupled-external-agents-panel">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <IconSearch
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('externalAgents.searchPlaceholder')}
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-zv-line/60 bg-zv-sunken/45 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent"
          />
        </div>
        <button
          type="button"
          data-testid="external-agent-add-custom-toggle"
          onClick={openCustomSetup}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-3.5 text-[12px] font-medium transition-opacity cursor-pointer shrink-0"
        >
          <IconPlus size={14} stroke={2} />
          <span>{t('externalAgents.otherAgent')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        {filteredAgents.map((agent) => {
          const brand = resolveExternalAgentBrand(agent.id);
          const isRegistered = Boolean(agent.registered);
          return (
            <button
              key={agent.id}
              type="button"
              data-testid={`external-agent-row-${agent.id}`}
              onClick={() => openAgentSetup(agent)}
              className="group flex items-center justify-between gap-3 rounded-xl border border-zv-line/45 bg-zv-sunken/25 hover:bg-zv-hover/55 hover:border-zv-line-strong px-3 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                {brand ? (
                  <BrandIcon name={brand} size={32} />
                ) : (
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-zv-raised border border-zv-line/50 text-zv-secondary">
                    {agent.adapter === 'ui-bridge' ? (
                      <IconDeviceDesktop size={16} stroke={1.7} />
                    ) : (
                      <IconNetwork size={16} stroke={1.7} />
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-zv-primary truncate">
                    {agent.label}
                  </div>
                  <div className="text-[11.5px] text-zv-muted truncate">
                    {describeAdapterHuman(agent.adapter)}
                  </div>
                </div>
              </div>
              {isRegistered ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zv-success shrink-0">
                  <IconCheck size={13} stroke={2.2} />
                  <span>Registered</span>
                </span>
              ) : (
                <span className="text-[11.5px] font-medium text-zv-muted group-hover:text-zv-primary transition-colors shrink-0">
                  Setup
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
