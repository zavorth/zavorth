import React, { useEffect, useState } from 'react';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconFileCode,
  IconLayersSubtract,
  IconTerminal2,
  IconUserShield,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

interface IsolatedProfileSummary {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  readonly skills: readonly string[];
}

interface DetectedCliItem {
  readonly id: string;
  readonly command: string;
  readonly installed: boolean;
  readonly resolvedPath?: string;
}

interface PairingItem {
  readonly id: string;
  readonly channel: string;
  readonly senderLabel: string;
  readonly code: string;
  readonly status: 'pending' | 'approved' | 'revoked';
}

type StudioTabId = 'profiles' | 'skills' | 'pairing' | 'clis';

const WIZARD_STEPS = [
  { label: 'Identity', placeholder: 'Profile name (e.g. Research Ops)' },
  { label: 'Model', placeholder: 'Default model (e.g. auto)' },
  { label: 'Skills', placeholder: 'Skills (comma-separated)' },
  { label: 'MCPs', placeholder: 'MCP servers (comma-separated)' },
  { label: 'Soul', placeholder: 'Agent instructions (SOUL.md)' },
] as const;

export const AgentStudioPanel: React.FC = () => {
  const t = useTranslator();
  const [activeTab, setActiveTab] = useState<StudioTabId>('profiles');
  const [step, setStep] = useState(0);
  const [profileName, setProfileName] = useState('');
  const [model, setModel] = useState('auto');
  const [skillsText, setSkillsText] = useState('deep-research, action-item-extraction');
  const [mcpsText, setMcpsText] = useState('filesystem, browser');
  const [soulMarkdown, setSoulMarkdown] = useState('# Agent Soul\nConcise, accurate, and local-first.');
  const [profiles, setProfiles] = useState<readonly IsolatedProfileSummary[]>([]);
  const [clis, setClis] = useState<readonly DetectedCliItem[]>([]);
  const [pairings, setPairings] = useState<readonly PairingItem[]>([]);
  const [skillName, setSkillName] = useState('custom-workflow');
  const [skillContent, setSkillContent] = useState('# Custom Workflow\nDescribe instructions here.');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetchGatewayHttpJson<{ readonly ok?: boolean; readonly profiles?: readonly IsolatedProfileSummary[] }>(
      '/api/profiles/isolated',
    ).then((res) => {
      if (res.ok && Array.isArray(res.data?.profiles)) setProfiles(res.data.profiles);
    });

    void fetchGatewayHttpJson<{ readonly ok?: boolean; readonly runtimes?: readonly DetectedCliItem[] }>(
      '/api/runtimes/clis',
    ).then((res) => {
      if (res.ok && Array.isArray(res.data?.runtimes)) setClis(res.data.runtimes);
    });

    void fetchGatewayHttpJson<{ readonly ok?: boolean; readonly requests?: readonly PairingItem[] }>(
      '/api/channels/pairing',
    ).then((res) => {
      if (res.ok && Array.isArray(res.data?.requests)) setPairings(res.data.requests);
    });
  }, []);

  const handleSaveProfile = async () => {
    const id = profileName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || `agent-${Date.now()}`;
    const res = await fetchGatewayHttpJson<{
      readonly ok?: boolean;
      readonly profiles?: readonly IsolatedProfileSummary[];
    }>('/api/profiles/isolated', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        name: profileName.trim() || id,
        model: model.trim() || 'auto',
        soulMarkdown,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        mcps: mcpsText.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    if (res.ok && Array.isArray(res.data?.profiles)) {
      setProfiles(res.data.profiles);
      setProfileName('');
      setStep(0);
      setSavedMsg(`Profile "${id}" created`);
      setTimeout(() => setSavedMsg(null), 2000);
    }
  };

  const handleSaveSkill = async () => {
    const res = await fetchGatewayHttpJson<{ readonly ok?: boolean }>('/api/skills/editor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: skillName, content: skillContent }),
    });
    if (res.ok) {
      setSavedMsg(`Saved skills/${skillName}/SKILL.md`);
      setTimeout(() => setSavedMsg(null), 2000);
    }
  };

  const handleDecidePairing = async (id: string, decision: 'approved' | 'revoked') => {
    const res = await fetchGatewayHttpJson<{ readonly ok?: boolean; readonly requests?: readonly PairingItem[] }>(
      '/api/channels/pairing/decide',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, decision }),
      },
    );
    if (res.ok && Array.isArray(res.data?.requests)) {
      setPairings(res.data.requests);
    }
  };

  const tabs: readonly {
    readonly id: StudioTabId;
    readonly label: string;
    readonly count?: number;
    readonly icon: React.ReactNode;
  }[] = [
    { id: 'profiles', label: 'Profiles', count: profiles.length, icon: <IconLayersSubtract size={13} /> },
    { id: 'skills', label: 'SKILL.md', icon: <IconFileCode size={13} /> },
    { id: 'pairing', label: 'DM Pairing', count: pairings.filter((p) => p.status === 'pending').length, icon: <IconUserShield size={13} /> },
    { id: 'clis', label: 'Local CLIs', count: clis.filter((c) => c.installed).length, icon: <IconTerminal2 size={13} /> },
  ];

  return (
    <div data-testid="onda-u4-agent-studio" className="mt-6 border-t border-zv-line-subtle pt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          className="inline-flex items-center gap-1 rounded-xl border border-zv-line bg-zv-sunken/75 p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`studio-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-zv-canvas text-zv-primary shadow-zv-sm'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 ? (
                  <span className="rounded-full bg-zv-sunken px-1.5 py-[1px] text-[10px] tabular-nums text-zv-secondary">
                    {tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {savedMsg ? (
          <span className="text-[11.5px] font-medium text-zv-primary">{savedMsg}</span>
        ) : null}
      </div>

      {activeTab === 'profiles' && (
        <div className="rounded-2xl border border-zv-line bg-zv-raised/55 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {WIZARD_STEPS.map((s, idx) => (
                <button
                  key={s.label}
                  type="button"
                  data-testid={`wizard-step-${idx}`}
                  onClick={() => setStep(idx)}
                  className={`inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    step === idx
                      ? 'bg-zv-primary text-zv-canvas'
                      : idx < step
                        ? 'bg-zv-sunken text-zv-primary'
                        : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {idx + 1}. {s.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-zv-muted tabular-nums">
              {step + 1} / {WIZARD_STEPS.length}
            </span>
          </div>

          <div>
            {step === 0 && (
              <input
                type="text"
                data-testid="wizard-profile-name-input"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder={WIZARD_STEPS[0].placeholder}
                className="w-full h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12.5px] text-zv-primary outline-none focus:border-zv-line-strong"
              />
            )}
            {step === 1 && (
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={WIZARD_STEPS[1].placeholder}
                className="w-full h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12.5px] text-zv-primary outline-none focus:border-zv-line-strong"
              />
            )}
            {step === 2 && (
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder={WIZARD_STEPS[2].placeholder}
                className="w-full h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12.5px] text-zv-primary outline-none focus:border-zv-line-strong"
              />
            )}
            {step === 3 && (
              <input
                type="text"
                value={mcpsText}
                onChange={(e) => setMcpsText(e.target.value)}
                placeholder={WIZARD_STEPS[3].placeholder}
                className="w-full h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12.5px] text-zv-primary outline-none focus:border-zv-line-strong"
              />
            )}
            {step === 4 && (
              <textarea
                rows={4}
                value={soulMarkdown}
                onChange={(e) => setSoulMarkdown(e.target.value)}
                className="w-full rounded-xl border border-zv-line bg-zv-canvas p-3 font-mono text-[11.5px] text-zv-primary outline-none focus:border-zv-line-strong resize-none"
              />
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-medium text-zv-muted hover:text-zv-primary disabled:opacity-35 cursor-pointer"
            >
              <IconChevronLeft size={13} />
              <span>{t('action.back')}</span>
            </button>
            {step < 4 ? (
              <button
                type="button"
                data-testid="wizard-next-btn"
                onClick={() => setStep((s) => Math.min(4, s + 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-3.5 text-[12px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                <span>{t('onboarding.shell.continueButton')}</span>
                <IconChevronRight size={13} />
              </button>
            ) : (
              <button
                type="button"
                data-testid="wizard-save-profile-btn"
                onClick={() => void handleSaveProfile()}
                style={{
                  background: 'var(--zv-alias-surface-inverse)',
                  color: 'var(--zv-alias-text-inverse)',
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium hover:opacity-90 cursor-pointer"
              >
                <IconCheck size={13} />
                <span>Create Profile</span>
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === 'skills' && (
        <div className="rounded-2xl border border-zv-line bg-zv-raised/55 p-4 space-y-3">
          <input
            type="text"
            data-testid="skill-editor-name-input"
            value={skillName}
            onChange={(e) => setSkillName(e.target.value)}
            placeholder="Skill slug (e.g. custom-workflow)"
            className="w-full h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-[12px] text-zv-primary outline-none focus:border-zv-line-strong"
          />
          <textarea
            rows={5}
            data-testid="skill-editor-content-input"
            value={skillContent}
            onChange={(e) => setSkillContent(e.target.value)}
            className="w-full rounded-xl border border-zv-line bg-zv-canvas p-3 font-mono text-[11.5px] text-zv-primary outline-none focus:border-zv-line-strong resize-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="skill-editor-save-btn"
              onClick={() => void handleSaveSkill()}
              style={{
                background: 'var(--zv-alias-surface-inverse)',
                color: 'var(--zv-alias-text-inverse)',
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium hover:opacity-90 cursor-pointer"
            >
              <IconCheck size={13} />
              <span>Save SKILL.md</span>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'pairing' && (
        <div className="rounded-2xl border border-zv-line bg-zv-raised/55 p-4 space-y-2">
          {pairings.length === 0 ? (
            <p className="m-0 py-4 text-center text-[12px] text-zv-muted">
              No pending external DM pairing requests.
            </p>
          ) : (
            pairings.map((item) => (
              <div
                key={item.id}
                data-testid={`pairing-row-${item.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zv-line-subtle bg-zv-canvas px-3 py-2 text-[12px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded-md bg-zv-sunken px-1.5 py-0.5 text-[10.5px] font-medium text-zv-secondary capitalize">
                    {item.channel}
                  </span>
                  <span className="truncate font-medium text-zv-primary">{item.senderLabel}</span>
                  <span className="font-mono text-[11px] text-zv-muted">{item.code}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDecidePairing(item.id, 'approved')}
                    style={{
                      background: 'var(--zv-alias-surface-inverse)',
                      color: 'var(--zv-alias-text-inverse)',
                    }}
                    className="h-7 rounded-lg px-2.5 text-[11px] font-medium hover:opacity-90 cursor-pointer"
                  >
                    {t('action.approve')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDecidePairing(item.id, 'revoked')}
                    className="h-7 rounded-lg border border-zv-line px-2.5 text-[11px] font-medium text-zv-muted hover:text-zv-primary cursor-pointer"
                  >
                    {t('settings.grants.revoke')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'clis' && (
        <div
          data-testid="detected-clis-list"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-2xl border border-zv-line bg-zv-raised/55 p-4"
        >
          {clis.map((cli) => (
            <div
              key={cli.id}
              title={cli.resolvedPath || 'Not found on PATH'}
              className="flex items-center justify-between gap-2 rounded-xl border border-zv-line-subtle bg-zv-canvas px-3 py-2"
            >
              <span className="font-mono text-[11.5px] font-medium text-zv-primary">{cli.command}</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  cli.installed ? 'bg-zv-success' : 'bg-zv-line-strong'
                }`}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
