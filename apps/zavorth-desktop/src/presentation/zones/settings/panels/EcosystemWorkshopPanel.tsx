import React, { useMemo, useRef, useState } from 'react';
import {
  IconAppWindow,
  IconExternalLink,
  IconPlus,
  IconSend,
  IconSparkles,
  IconTrash,
} from '@tabler/icons-react';
import { Badge, useTranslator } from '@zavorth/ui';
import { activeSessionIdStore } from '@/core/session/SessionBus';
import { useStore } from '@nanostores/react';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export interface SandboxedPortalEntry {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly kind: 'mcp-app' | 'portal';
}

export interface SkillTelemetryEntry {
  readonly id: string;
  readonly name: string;
  readonly invocations: number;
  readonly enabled: boolean;
}

const PORTALS_STORAGE_KEY = 'zavorth.ecosystem.portals.v1';
const SKILLS_TELEMETRY_KEY = 'zavorth.ecosystem.skillsTelemetry.v1';

const DEFAULT_SKILLS: readonly SkillTelemetryEntry[] = [
  { id: 'arquiteto', name: 'System Architect (DDD)', invocations: 14, enabled: true },
  { id: 'clean-code', name: 'Clean Code Standards', invocations: 22, enabled: true },
  { id: 'prosecutor', name: 'Devil’s Advocate Review', invocations: 5, enabled: true },
  { id: 'council', name: 'Multi-Agent Council', invocations: 3, enabled: true },
];

function readPortals(): readonly SandboxedPortalEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PORTALS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SandboxedPortalEntry[]) : [];
  } catch {
    return [];
  }
}

function readSkills(): readonly SkillTelemetryEntry[] {
  if (typeof window === 'undefined') return DEFAULT_SKILLS;
  try {
    const raw = localStorage.getItem(SKILLS_TELEMETRY_KEY);
    return raw ? (JSON.parse(raw) as SkillTelemetryEntry[]) : DEFAULT_SKILLS;
  } catch {
    return DEFAULT_SKILLS;
  }
}

export function isAllowedSandboxUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export const EcosystemWorkshopPanel: React.FC = () => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore) || 'main';
  const [subTab, setSubTab] = useState<'skills' | 'apps'>('skills');
  const [skills, setSkills] = useState<readonly SkillTelemetryEntry[]>(() => readSkills());
  const [portals, setPortals] = useState<readonly SandboxedPortalEntry[]>(() => readPortals());
  const [activePortalId, setActivePortalId] = useState<string | null>(null);
  const [portalName, setPortalName] = useState('');
  const [portalUrl, setPortalUrl] = useState('');
  const [portalKind, setPortalKind] = useState<'mcp-app' | 'portal'>('mcp-app');
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const activePortal = useMemo(
    () => portals.find((p) => p.id === activePortalId) ?? null,
    [portals, activePortalId],
  );

  const toggleSkill = (id: string): void => {
    const next = skills.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    setSkills(next);
    try {
      localStorage.setItem(SKILLS_TELEMETRY_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage errors', error); }
  };

  const handleAddPortal = (event: React.FormEvent): void => {
    event.preventDefault();
    const name = portalName.trim();
    const url = portalUrl.trim();
    if (!name || !isAllowedSandboxUrl(url)) return;
    const entry: SandboxedPortalEntry = {
      id: `portal-${Date.now().toString(36)}`,
      name,
      url,
      kind: portalKind,
    };
    const next = [entry, ...portals];
    setPortals(next);
    setActivePortalId(entry.id);
    setPortalName('');
    setPortalUrl('');
    try {
      localStorage.setItem(PORTALS_STORAGE_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage errors', error); }
  };

  const handleRemovePortal = (id: string): void => {
    const next = portals.filter((p) => p.id !== id);
    setPortals(next);
    if (activePortalId === id) setActivePortalId(null);
    try {
      localStorage.setItem(PORTALS_STORAGE_KEY, JSON.stringify(next));
    } catch (error) { rendererLogger.debug('ignore storage errors', error); }
  };

  const handleSendContextHandoff = (): void => {
    if (!activePortal || !iframeRef.current?.contentWindow) return;
    try {
      const origin = new URL(activePortal.url).origin;
      iframeRef.current.contentWindow.postMessage(
        {
          type: 'zavorth.context.handoff',
          sessionId: activeSessionId,
          timestamp: new Date().toISOString(),
        },
        origin,
      );
      setHandoffNotice(`Context sent to ${activePortal.name}`);
    } catch {
      setHandoffNotice('Unable to post context to sandboxed frame.');
    }
  };

  return (
    <div className="space-y-3 pt-2" data-testid="ecosystem-workshop-panel">
      <div
        role="tablist"
        className="inline-flex items-center gap-1 rounded-xl border border-zv-line/60 bg-zv-sunken/70 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'skills'}
          data-testid="workshop-tab-skills"
          onClick={() => setSubTab('skills')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer ${
            subTab === 'skills'
              ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
              : 'text-zv-muted hover:text-zv-primary border border-transparent'
          }`}
        >
          <IconSparkles size={13} />
          <span>Skill Workshop</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'apps'}
          data-testid="workshop-tab-apps"
          onClick={() => setSubTab('apps')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium cursor-pointer ${
            subTab === 'apps'
              ? 'bg-zv-raised text-zv-primary shadow-2xs border border-zv-line/70'
              : 'text-zv-muted hover:text-zv-primary border border-transparent'
          }`}
        >
          <IconAppWindow size={13} />
          <span>MCP Apps & Portals ({portals.length})</span>
        </button>
      </div>

      {subTab === 'skills' && (
        <div
          className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-2.5"
          data-testid="workshop-skills-section"
        >
          <div>
            <h4 className="text-[13px] font-medium text-zv-primary">Skill Usage & Controls</h4>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Monitor skill invocation telemetry and toggle workspace availability.
            </p>
          </div>
          <div className="space-y-1.5">
            {skills.map((skill) => (
              <div
                key={skill.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/50 bg-zv-sunken/50 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-medium text-zv-primary">{skill.name}</span>
                    <Badge tone="neutral">{skill.invocations} runs</Badge>
                  </div>
                  <div className="font-mono text-[11px] text-zv-muted">{skill.id}</div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSkill(skill.id)}
                  data-testid={`skill-toggle-${skill.id}`}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium cursor-pointer ${
                    skill.enabled
                      ? 'bg-zv-accent-solid text-zv-canvas'
                      : 'border border-zv-line bg-zv-surface text-zv-muted'
                  }`}
                >
                  {skill.enabled ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'apps' && (
        <div
          className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3"
          data-testid="workshop-apps-section"
        >
          <div>
            <h4 className="text-[13px] font-medium text-zv-primary">
              Sandboxed MCP Apps & Portals
            </h4>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Embed external MCP web apps in a restricted sandbox iframe with explicit session handoff.
            </p>
          </div>

          <form onSubmit={handleAddPortal} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={portalName}
              onChange={(e) => setPortalName(e.target.value)}
              placeholder="App name (e.g. Linear Board)"
              data-testid="portal-name-input"
              className="rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-1.5 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
            />
            <input
              type="url"
              value={portalUrl}
              onChange={(e) => setPortalUrl(e.target.value)}
              placeholder="https://app.example.com or http://localhost:3000"
              data-testid="portal-url-input"
              className="rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-1.5 font-mono text-[12px] text-zv-primary outline-none focus:border-zv-accent"
            />
            <div className="flex items-center gap-2">
              <select
                value={portalKind}
                onChange={(e) => setPortalKind(e.target.value as 'mcp-app' | 'portal')}
                aria-label="Portal kind"
                className="flex-1 rounded-xl border border-zv-line/70 bg-zv-canvas px-2.5 py-1.5 text-[12px] text-zv-primary outline-none cursor-pointer"
              >
                <option value="mcp-app">MCP App</option>
                <option value="portal">Portal</option>
              </select>
              <button
                type="submit"
                data-testid="portal-add-btn"
                className="inline-flex items-center gap-1 rounded-full bg-zv-primary px-3 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 cursor-pointer shrink-0"
              >
                <IconPlus size={12} />
                <span>{t('action.add')}</span>
              </button>
            </div>
          </form>

          {portals.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {portals.map((item) => (
                <div
                  key={item.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] ${
                    activePortalId === item.id
                      ? 'border-zv-accent bg-zv-accent-soft/50 text-zv-primary'
                      : 'border-zv-line/60 bg-zv-sunken/50 text-zv-secondary'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePortalId(item.id)}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <IconExternalLink size={12} />
                    <span>{item.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePortal(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="text-zv-muted hover:text-zv-danger cursor-pointer"
                  >
                    <IconTrash size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {activePortal && (
            <div className="space-y-2 pt-2 border-t border-zv-line/50" data-testid="portal-sandbox-frame-wrap">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-zv-muted truncate">
                  {activePortal.url}
                </span>
                <button
                  type="button"
                  onClick={handleSendContextHandoff}
                  data-testid="portal-handoff-btn"
                  className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 bg-zv-surface px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer shrink-0"
                >
                  <IconSend size={11} />
                  <span>Send Context</span>
                </button>
              </div>
              {handoffNotice && (
                <div className="text-[11px] text-zv-success">{handoffNotice}</div>
              )}
              <iframe
                ref={iframeRef}
                src={activePortal.url}
                title={activePortal.name}
                sandbox="allow-scripts allow-forms"
                referrerPolicy="no-referrer"
                className="h-64 w-full rounded-xl border border-zv-line/60 bg-zv-canvas"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
