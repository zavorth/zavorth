import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  IconActivity,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconCpu,
  IconDownload,
  IconFileText,
  IconFolder,
  IconKeyboard,
  IconMicrophone,
  IconPalette,
  IconSearch,
  IconServer,
  IconSettings,
  IconShield,
  IconUpload,
  IconUsers,
  IconX,
} from '../icons';
import { t, useLocalization } from '../i18n';
import type { DesktopPanel } from '../slashCommands';
import type { GatewayResilienceSnapshot, RuntimeCapabilitiesSnapshot } from '../apiClient';
import type { BootEvent, RuntimeStatus } from '../../../../packages/code/cli/src/bus/global';
import { ProviderSettingsPanel } from '../panels/ProviderSettingsPanel';
import { InternalBetaDiagnosticsPanel } from '../panels/InternalBetaDiagnosticsPanel';
import { VoiceSettingsPanel } from '../panels/VoiceSettingsPanel';
import { effortLabels, profileLabels } from '../primitives/desktopPrimitives';
import { errorMessage } from '../lib/errors';
import { parseAccent, parseThemeMode } from '../lib/typeGuards';
import { playTapSound } from '../lib/haptics';
import { getOnboardingAudience } from '../onboarding/desktopOnboarding';
import { loadTrustedOperator, saveTrustedOperator } from '../trust/trustedOperator';

interface SettingsOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  accent: 'green' | 'orange' | 'purple' | 'navy';
  busy: boolean;
  effort: string;
  events: BootEvent[];
  nexusStatus: unknown;
  profile: string;
  runtimeCapabilities: RuntimeCapabilitiesSnapshot | null;
  gatewayResilience: GatewayResilienceSnapshot | null;
  status: RuntimeStatus;
  approvalsCount: number;
  theme: 'light' | 'dark' | 'system';
  onAccent(value: 'green' | 'orange' | 'purple' | 'navy'): void;
  onEffort(value: string): void;
  onProfile(value: string): void;
  onRepair(): void | Promise<void>;
  onGatewayResilienceAction(input: Record<string, unknown>): void | Promise<void>;
  onStart(): void | Promise<void>;
  onRuntimeStateAction(input: {
    domain: string;
    operation: string;
    metadata?: Record<string, unknown>;
  }): void | Promise<void>;
  onTheme(value: 'light' | 'dark' | 'system'): void;
  /** Navigate to a panel (used by empty states that live where the real data lives). */
  onPanel?(panel: DesktopPanel): void;
}

export type SettingsTabType =
  | 'general'
  | 'import'
  | 'profile'
  | 'appearance'
  | 'voice'
  | 'shortcuts'
  | 'providers'
  | 'mcp'
  | 'permissions'
  | 'workspace'
  | 'cron'
  | 'subagents'
  | 'artifacts'
  | 'diagnostics';

function ToggleSwitch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.ariaLabel}
      disabled={props.disabled}
      className={`zvd-settings-toggle ${props.checked ? 'is-checked' : ''}`}
      onClick={() => {
        playTapSound();
        props.onChange(!props.checked);
      }}
    >
      <span className="zvd-settings-toggle-thumb" />
    </button>
  );
}

function DarkSelect<T extends string>(props: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (val: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="zvd-settings-select-wrap">
      <select
        className="zvd-settings-select"
        value={props.value}
        aria-label={props.ariaLabel}
        onChange={(e) => {
          playTapSound();
          props.onChange(e.target.value as T);
        }}
      >
        {props.options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <IconChevronDown className="zvd-select-chevron" size={14} />
    </div>
  );
}

function SettingsCard(props: { title?: string; children: ReactNode }) {
  return (
    <div className="zvd-settings-card-group">
      {props.title && <div className="zvd-settings-group-heading">{props.title}</div>}
      <div className="zvd-settings-card-box">{props.children}</div>
    </div>
  );
}

function SettingsRow(props: { title: string; description?: string; children: ReactNode; borderBottom?: boolean }) {
  return (
    <div className={`zvd-settings-row ${props.borderBottom !== false ? 'has-border' : ''}`}>
      <div className="zvd-settings-row-info">
        <div className="zvd-settings-row-title">{props.title}</div>
        {props.description && <div className="zvd-settings-row-desc">{props.description}</div>}
      </div>
      <div className="zvd-settings-row-control">{props.children}</div>
    </div>
  );
}

export function SettingsOverlay({ isOpen, onClose, ...props }: SettingsOverlayProps) {
  const isPersonalAudience = getOnboardingAudience() === 'personal';
  const { locale } = useLocalization();
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [trustedOp, setTrustedOp] = useState(() => loadTrustedOperator());
  const [sidebarSide, setSidebarSide] = useState(() => localStorage.getItem('zvd:sidebar-side') || 'left');
  const [soundsEnabled, setSoundsEnabled] = useState(() => localStorage.getItem('zvd:sounds-enabled') !== 'false');
  const [bottomPanel, setBottomPanel] = useState(() => localStorage.getItem('zvd:bottom-panel') === 'true');
  const [openDestination, setOpenDestination] = useState(() => localStorage.getItem('zvd:open-dest') || 'in-app');
  const [terminalShell, setTerminalShell] = useState(() => localStorage.getItem('zvd:terminal-shell') || 'system');

  const handleToggleTrust = (enabled: boolean) => {
    setTrustedOp(enabled);
    saveTrustedOperator(null, enabled);
  };

  const handleToggleSounds = (enabled: boolean) => {
    setSoundsEnabled(enabled);
    localStorage.setItem('zvd:sounds-enabled', enabled ? 'true' : 'false');
  };

  const handleToggleBottomPanel = (enabled: boolean) => {
    setBottomPanel(enabled);
    localStorage.setItem('zvd:bottom-panel', enabled ? 'true' : 'false');
  };

  const handleExport = async () => {
    try {
      const res = await fetch('/api/v2/providers');
      const data = await res.json();
      const providers = data.data || [];

      const backup = {
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        settings: {
          theme: localStorage.getItem('zvd:theme') || 'system',
          accent: localStorage.getItem('zvd:accent') || 'green',
          profile: props.profile,
          effort: props.effort,
          trustedOperator: trustedOp,
        },
        providers: providers,
      };

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zavorth-config-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setNotice(t('settingsOverlay.exportFailed').replace('{error}', errorMessage(err)));
    }
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const backup = JSON.parse(event.target?.result as string);
        if (!backup.version || !backup.settings) {
          throw new Error(t('settingsOverlay.invalidBackup'));
        }

        if (backup.settings.theme) props.onTheme(backup.settings.theme);
        if (backup.settings.accent) props.onAccent(backup.settings.accent);
        if (backup.settings.profile) props.onProfile(backup.settings.profile);
        if (backup.settings.effort) props.onEffort(backup.settings.effort);
        if (typeof backup.settings.trustedOperator === 'boolean') {
          handleToggleTrust(backup.settings.trustedOperator);
        }

        if (Array.isArray(backup.providers)) {
          for (const prov of backup.providers) {
            await fetch('/api/v2/providers', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: prov.type,
                displayName: prov.displayName,
                baseUrl: prov.baseUrl,
                requiresApiKey: prov.requiresApiKey,
                apiKey: prov.apiKey,
                enabled: prov.enabled,
              }),
            });
          }
        }

        setNotice(t('settingsOverlay.importedOk'));
        window.location.reload();
      } catch (err: unknown) {
        setNotice(t('settingsOverlay.importFailed').replace('{error}', errorMessage(err)));
      }
    };
    reader.readAsText(file);
  };

  const allTabs: SettingsTabType[] = [
    'general',
    'import',
    'profile',
    'appearance',
    'voice',
    'shortcuts',
    'providers',
    ...(!isPersonalAudience ? (['mcp'] as SettingsTabType[]) : []),
    'permissions',
    'workspace',
    'cron',
    'subagents',
    'artifacts',
    'diagnostics',
  ];

  const readTabFromLocation = (): SettingsTabType => {
    try {
      const params = new URLSearchParams(window.location.search);
      const hash = window.location.hash.replace(/^#/, '');
      const raw = (params.get('settingsTab') || params.get('tab') || hash || '').trim().toLowerCase();
      if (raw === 'mcp' && isPersonalAudience) return 'general';
      if (allTabs.includes(raw as SettingsTabType)) return raw as SettingsTabType;
    } catch {
      // ignore
    }
    return 'permissions';
  };

  const [activeTab, setActiveTab] = useState<SettingsTabType>(() => (isOpen ? readTabFromLocation() : 'permissions'));

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(readTabFromLocation());
  }, [isOpen]);

  const selectTab = (tab: SettingsTabType) => {
    setActiveTab(tab);
    setNotice(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('settingsTab', tab);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const navGroups = useMemo(
    () => [
      {
        id: 'personal',
        label: t('settingsOverlay.group.personal'),
        items: [
          {
            id: 'general' as SettingsTabType,
            label: t('settingsOverlay.tab.general'),
            icon: <IconSettings size={16} stroke={1.8} />,
          },
          {
            id: 'import' as SettingsTabType,
            label: t('settingsOverlay.tab.import'),
            icon: <IconDownload size={16} stroke={1.8} />,
          },
          {
            id: 'profile' as SettingsTabType,
            label: t('settingsOverlay.tab.profile'),
            icon: <IconAdjustmentsHorizontal size={16} stroke={1.8} />,
          },
          {
            id: 'appearance' as SettingsTabType,
            label: t('settingsOverlay.tab.appearance'),
            icon: <IconPalette size={16} stroke={1.8} />,
          },
          {
            id: 'voice' as SettingsTabType,
            label: t('settingsOverlay.tab.voice'),
            icon: <IconMicrophone size={16} stroke={1.8} />,
          },
          {
            id: 'shortcuts' as SettingsTabType,
            label: t('settingsOverlay.tab.shortcuts'),
            icon: <IconKeyboard size={16} stroke={1.8} />,
          },
        ],
      },
      {
        id: 'integrations',
        label: t('settingsOverlay.group.integrations'),
        items: [
          {
            id: 'providers' as SettingsTabType,
            label: t('settingsOverlay.tab.providers'),
            icon: <IconServer size={16} stroke={1.8} />,
          },
          ...(!isPersonalAudience
            ? [
                {
                  id: 'mcp' as SettingsTabType,
                  label: t('settingsOverlay.tab.mcp'),
                  icon: <IconCpu size={16} stroke={1.8} />,
                },
              ]
            : []),
        ],
      },
      {
        id: 'programming',
        label: t('settingsOverlay.group.development'),
        items: [
          {
            id: 'permissions' as SettingsTabType,
            label: t('settingsOverlay.tab.permissions'),
            icon: <IconShield size={16} stroke={1.8} />,
          },
          {
            id: 'workspace' as SettingsTabType,
            label: t('settingsOverlay.tab.workspace'),
            icon: <IconFolder size={16} stroke={1.8} />,
          },
          {
            id: 'cron' as SettingsTabType,
            label: t('settingsOverlay.tab.cron'),
            icon: <IconClock size={16} stroke={1.8} />,
          },
          {
            id: 'subagents' as SettingsTabType,
            label: t('settingsOverlay.tab.subagents'),
            icon: <IconUsers size={16} stroke={1.8} />,
          },
          {
            id: 'artifacts' as SettingsTabType,
            label: t('settingsOverlay.tab.artifacts'),
            icon: <IconFileText size={16} stroke={1.8} />,
          },
          {
            id: 'diagnostics' as SettingsTabType,
            label: t('settingsOverlay.tab.diagnostics'),
            icon: <IconActivity size={16} stroke={1.8} />,
          },
        ],
      },
    ],
    [isPersonalAudience, locale],
  );

  if (!isOpen) return null;

  const capabilities = props.runtimeCapabilities;

  const tabMeta: Record<SettingsTabType, { title: string; desc: string }> = {
    general: { title: t('settingsOverlay.tab.general'), desc: t('settingsOverlay.desc.general') },
    import: { title: t('settingsOverlay.tab.import'), desc: t('settingsOverlay.desc.import') },
    profile: { title: t('settingsOverlay.tab.profile'), desc: t('settingsOverlay.desc.profile') },
    appearance: { title: t('settingsOverlay.tab.appearance'), desc: t('settingsOverlay.desc.appearance') },
    voice: { title: t('settingsOverlay.tab.voice'), desc: t('settingsOverlay.desc.voice') },
    shortcuts: { title: t('settingsOverlay.tab.shortcuts'), desc: t('settingsOverlay.desc.shortcuts') },
    providers: { title: t('settingsOverlay.tab.providers'), desc: t('settingsOverlay.desc.providers') },
    mcp: { title: t('settingsOverlay.tab.mcp'), desc: t('settingsOverlay.desc.mcp') },
    permissions: { title: t('settingsOverlay.tab.permissions'), desc: t('settingsOverlay.desc.permissions') },
    workspace: { title: t('settingsOverlay.tab.workspace'), desc: t('settingsOverlay.desc.workspace') },
    cron: { title: t('settingsOverlay.tab.cron'), desc: t('settingsOverlay.desc.cron') },
    subagents: { title: t('settingsOverlay.tab.subagents'), desc: t('settingsOverlay.desc.subagents') },
    artifacts: { title: t('settingsOverlay.tab.artifacts'), desc: t('settingsOverlay.desc.artifacts') },
    diagnostics: { title: t('settingsOverlay.tab.diagnostics'), desc: t('settingsOverlay.desc.diagnostics') },
  };

  const filteredNavGroups = navGroups
    .map((group) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return group;
      return {
        ...group,
        items: group.items.filter((item) => item.label.toLowerCase().includes(q)),
      };
    })
    .filter((group) => group.items.length > 0);

  return (
    <div className="zvd-settings-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <style>{`
        .zvd-settings-overlay {
          position: fixed;
          inset: 0;
          width: 100vw;
          height: 100vh;
          background: rgba(0, 0, 0, 0.72);
          backdrop-filter: blur(6px);
          -webkit-backdrop-filter: blur(6px);
          z-index: var(--zvd-z-modal);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #f3f4f6;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          animation: zvdSettingsFadeIn 180ms ease;
        }
        @keyframes zvdSettingsFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes zvdSettingsPopUp {
          from { opacity: 0; transform: scale(0.98) translateY(6px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .zvd-settings-notice {
          margin: 0 0 12px;
          padding: 10px 12px;
          border-radius: var(--zvd-radius-control);
          border: 1px solid var(--zvd-border);
          background: var(--zvd-accent-soft);
          color: var(--zvd-text);
          font-size: var(--zvd-text-md);
        }
        .zvd-settings-window {
          background: #111317;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 16px;
          width: 940px;
          max-width: 92vw;
          height: 80vh;
          max-height: 820px;
          display: flex;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.8);
          overflow: hidden;
          animation: zvdSettingsPopUp 220ms cubic-bezier(0.16, 1, 0.3, 1);
        }
        .zvd-settings-sidebar {
          width: 230px;
          background: #0d0f12;
          border-right: 1px solid rgba(255, 255, 255, 0.06);
          padding: 16px 10px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          overflow-y: auto;
          flex-shrink: 0;
          user-select: none;
        }
        .zvd-settings-search-wrap {
          position: relative;
          display: flex;
          align-items: center;
          padding: 0 4px 6px 4px;
        }
        .zvd-settings-search-wrap input {
          width: 100%;
          height: 32px;
          background: #16181d;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 8px;
          padding: 0 10px 0 30px;
          color: #f1f5f9;
          font-size: 12.5px;
          outline: none;
          transition: border-color 140ms ease;
        }
        .zvd-settings-search-wrap input:focus {
          border-color: #00e88f;
        }
        .zvd-settings-search-wrap input::placeholder {
          color: #64748b;
        }
        .zvd-settings-search-icon {
          position: absolute;
          left: 13px;
          color: #64748b;
          pointer-events: none;
        }
        .zvd-settings-group-title {
          font-size: 10.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #556070;
          padding: 10px 10px 4px 10px;
        }
        .zvd-settings-nav-btn {
          display: flex;
          align-items: center;
          gap: 10px;
          background: transparent;
          border: none;
          color: #8b99a8;
          padding: 8px 10px;
          border-radius: 8px;
          cursor: pointer;
          font-size: 13px;
          font-weight: 480;
          text-align: left;
          width: 100%;
          transition: all 120ms ease;
        }
        .zvd-settings-nav-btn:hover {
          background: rgba(255, 255, 255, 0.04);
          color: #f1f5f9;
        }
        .zvd-settings-nav-btn.is-active {
          background: rgba(255, 255, 255, 0.08);
          color: #ffffff !important;
          font-weight: 550;
        }
        .zvd-settings-nav-btn.is-active svg {
          color: #00e88f;
        }
        .zvd-settings-content {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-width: 0;
          background: #111317;
          overflow: hidden;
        }
        .zvd-settings-header {
          padding: 22px 28px 18px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          flex-shrink: 0;
        }
        .zvd-settings-header-text h2 {
          margin: 0;
          font-size: 20px;
          font-weight: 600;
          color: #f8fafc;
          letter-spacing: -0.02em;
        }
        .zvd-settings-header-text p {
          margin: 4px 0 0;
          font-size: 12.5px;
          color: #718096;
        }
        .zvd-settings-close {
          background: transparent;
          border: none;
          color: #8b99a8;
          cursor: pointer;
          padding: 5px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 140ms ease;
        }
        .zvd-settings-close:hover {
          background: rgba(255, 255, 255, 0.06);
          color: #ffffff;
        }
        .zvd-settings-body {
          flex: 1;
          overflow-y: auto;
          padding: 24px 28px 36px;
        }
        .zvd-settings-card-group {
          margin-bottom: 22px;
        }
        .zvd-settings-group-heading {
          font-size: 11px;
          font-weight: 680;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: #64748b;
          margin-bottom: 8px;
          padding-left: 2px;
        }
        .zvd-settings-card-box {
          background: #16181d;
          border: 1px solid rgba(255, 255, 255, 0.07);
          border-radius: 12px;
          overflow: hidden;
        }
        .zvd-settings-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 18px;
          gap: 16px;
        }
        .zvd-settings-row.has-border {
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        }
        .zvd-settings-row-info {
          flex: 1;
          min-width: 0;
        }
        .zvd-settings-row-title {
          font-size: 13.5px;
          font-weight: 550;
          color: #e2e8f0;
        }
        .zvd-settings-row-desc {
          font-size: 12px;
          color: #718096;
          margin-top: 3px;
          line-height: 1.45;
        }
        .zvd-settings-row-control {
          flex-shrink: 0;
          display: flex;
          align-items: center;
        }
        .zvd-settings-toggle {
          appearance: none;
          border: none;
          width: 40px;
          height: 22px;
          border-radius: 9999px;
          background: #252830;
          padding: 2px;
          cursor: pointer;
          display: flex;
          align-items: center;
          transition: background 160ms ease;
          outline: none;
          flex-shrink: 0;
        }
        .zvd-settings-toggle.is-checked {
          background: #00e88f;
        }
        .zvd-settings-toggle-thumb {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #ffffff;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
          transition: transform 160ms ease;
          pointer-events: none;
        }
        .zvd-settings-toggle.is-checked .zvd-settings-toggle-thumb {
          transform: translateX(18px);
        }
        .zvd-settings-select-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
        }
        .zvd-settings-select {
          appearance: none;
          -webkit-appearance: none;
          height: 32px;
          background: #1f2229;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px;
          padding: 0 28px 0 10px;
          color: #e2e8f0;
          font-size: 12.5px;
          font-weight: 500;
          outline: none;
          cursor: pointer;
          transition: border-color 140ms ease;
        }
        .zvd-settings-select:focus {
          border-color: #00e88f;
        }
        .zvd-settings-select option {
          background: #1a1c22;
          color: #e2e8f0;
        }
        .zvd-select-chevron {
          position: absolute;
          right: 8px;
          pointer-events: none;
          color: #718096;
        }
        .zvd-settings-btn-matte {
          appearance: none;
          height: 32px;
          padding: 0 14px;
          border-radius: 8px;
          background: #20232a;
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #e2e8f0;
          font-size: 12.5px;
          font-weight: 550;
          cursor: pointer;
          transition: all 140ms ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .zvd-settings-btn-matte:hover {
          background: #282c35;
          border-color: rgba(255, 255, 255, 0.16);
          color: #ffffff;
        }
        .zvd-status-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 12px;
          font-weight: 550;
        }
        .zvd-status-chip.is-ok {
          background: rgba(0, 232, 143, 0.1);
          color: #00e88f;
        }
        .zvd-status-chip.is-warn {
          background: rgba(239, 68, 68, 0.1);
          color: #f87171;
        }
        .zvd-status-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: currentColor;
        }
      `}</style>
      <div className="zvd-settings-window" onClick={(e) => e.stopPropagation()}>
        <div className="zvd-settings-sidebar">
          <div className="zvd-settings-search-wrap">
            <IconSearch size={14} className="zvd-settings-search-icon" />
            <input
              type="text"
              placeholder={t('settingsOverlay.search')}
              aria-label={t('settingsOverlay.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {filteredNavGroups.map((group) => (
            <div key={group.id}>
              <div className="zvd-settings-group-title">{group.label}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`zvd-settings-nav-btn ${activeTab === item.id ? 'is-active' : ''}`}
                  onClick={() => {
                    playTapSound();
                    selectTab(item.id);
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="zvd-settings-content">
          <div className="zvd-settings-header">
            <div className="zvd-settings-header-text">
              <h2>{tabMeta[activeTab].title}</h2>
              <p>{tabMeta[activeTab].desc}</p>
            </div>
            <button className="zvd-settings-close" onClick={onClose} aria-label={t('shell.close')}>
              <IconX size={18} />
            </button>
          </div>

          <div className="zvd-settings-body">
            {notice ? (
              <p className="zvd-settings-notice" role="status">
                {notice}
              </p>
            ) : null}
            {activeTab === 'permissions' && (
              <>
                <SettingsCard title={t('settingsOverlay.tab.permissions')}>
                  <SettingsRow
                    title={t('settingsOverlay.defaultPermissions')}
                    description={t('settingsOverlay.defaultPermissionsDesc')}
                  >
                    <ToggleSwitch
                      checked={!trustedOp}
                      onChange={(checked) => handleToggleTrust(!checked)}
                      ariaLabel={t('settingsOverlay.defaultPermissions')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.fullAccess')}
                    description={t('settingsOverlay.fullAccessDesc')}
                  >
                    <ToggleSwitch
                      checked={trustedOp}
                      onChange={handleToggleTrust}
                      ariaLabel={t('settingsOverlay.fullAccess')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.networkResilience')}
                    description={t('settingsOverlay.networkResilienceDesc')}
                    borderBottom={false}
                  >
                    <span className={`zvd-status-chip ${props.gatewayResilience?.ok ? 'is-ok' : 'is-warn'}`}>
                      <span className="zvd-status-dot" />
                      {props.gatewayResilience?.ok
                        ? t('settingsOverlay.statusConnected')
                        : t('settingsOverlay.statusDisconnected')}
                    </span>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'general' && (
              <>
                <SettingsCard title={t('settingsOverlay.tab.general')}>
                  <SettingsRow
                    title={t('settingsOverlay.openDestination')}
                    description={t('settingsOverlay.openDestinationDesc')}
                  >
                    <DarkSelect
                      value={openDestination}
                      options={[
                        { value: 'in-app', label: t('settingsOverlay.destInApp') },
                        { value: 'external', label: t('settingsOverlay.destExternal') },
                      ]}
                      onChange={(val) => {
                        setOpenDestination(val);
                        localStorage.setItem('zvd:open-dest', val);
                      }}
                      ariaLabel={t('settingsOverlay.openDestination')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.terminalShell')}
                    description={t('settingsOverlay.terminalShellDesc')}
                  >
                    <DarkSelect
                      value={terminalShell}
                      options={[
                        { value: 'system', label: t('settingsOverlay.terminalSystemDefault') },
                        { value: 'powershell', label: 'PowerShell' },
                        { value: 'cmd', label: 'CMD' },
                        { value: 'bash', label: 'Bash / WSL' },
                      ]}
                      onChange={(val) => {
                        setTerminalShell(val);
                        localStorage.setItem('zvd:terminal-shell', val);
                      }}
                      ariaLabel={t('settingsOverlay.terminalShell')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.bottomPanel')}
                    description={t('settingsOverlay.bottomPanelDesc')}
                  >
                    <ToggleSwitch
                      checked={bottomPanel}
                      onChange={handleToggleBottomPanel}
                      ariaLabel={t('settingsOverlay.bottomPanel')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.sidebarSide')}
                    description={t('settingsOverlay.sidebarSideDesc')}
                  >
                    <DarkSelect
                      value={sidebarSide}
                      options={[
                        { value: 'left', label: t('settingsOverlay.sideLeft') },
                        { value: 'right', label: t('settingsOverlay.sideRight') },
                      ]}
                      onChange={(val) => {
                        setSidebarSide(val);
                        localStorage.setItem('zvd:sidebar-side', val);
                        window.location.reload();
                      }}
                      ariaLabel={t('settingsOverlay.sidebarSide')}
                    />
                  </SettingsRow>
                  <SettingsRow title={t('settingsOverlay.sounds')} description={t('settingsOverlay.soundsDesc')}>
                    <ToggleSwitch
                      checked={soundsEnabled}
                      onChange={handleToggleSounds}
                      ariaLabel={t('settingsOverlay.sounds')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.openLicenses')}
                    description={t('settingsOverlay.openLicensesDesc')}
                    borderBottom={false}
                  >
                    <details className="zvd-settings-licenses">
                      <summary className="zvd-settings-btn-matte">{t('settingsOverlay.viewLicenses')}</summary>
                      <p>{t('settingsOverlay.licenseBody')}</p>
                    </details>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'profile' && (
              <>
                <SettingsCard title={t('settingsOverlay.reasoningCard')}>
                  <SettingsRow
                    title={t('settingsOverlay.experienceProfile')}
                    description={t('settingsOverlay.experienceProfileDesc')}
                  >
                    <DarkSelect
                      value={props.profile}
                      options={profileLabels.map((p) => ({ value: p, label: t(`profile.${p}`) }))}
                      onChange={props.onProfile}
                      ariaLabel={t('settingsOverlay.experienceProfile')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.defaultEffort')}
                    description={t('settingsOverlay.defaultEffortDesc')}
                    borderBottom={false}
                  >
                    <DarkSelect
                      value={props.effort}
                      options={effortLabels.map((ef) => ({ value: ef, label: t(`effort.${ef}`) }))}
                      onChange={props.onEffort}
                      ariaLabel={t('settingsOverlay.defaultEffort')}
                    />
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'appearance' && (
              <>
                <SettingsCard title={t('settingsOverlay.themeCard')}>
                  <SettingsRow title={t('settingsOverlay.uiTheme')} description={t('settingsOverlay.uiThemeDesc')}>
                    <DarkSelect
                      value={props.theme}
                      options={[
                        { value: 'system', label: t('theme.system') },
                        { value: 'dark', label: t('theme.dark') },
                        { value: 'light', label: t('theme.light') },
                      ]}
                      onChange={(val) => props.onTheme(parseThemeMode(val))}
                      ariaLabel={t('settingsOverlay.uiTheme')}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.accent')}
                    description={t('settingsOverlay.accentDesc')}
                    borderBottom={false}
                  >
                    <DarkSelect
                      value={props.accent}
                      options={[
                        { value: 'green', label: t('accent.green') },
                        { value: 'orange', label: t('accent.orange') },
                        { value: 'purple', label: t('accent.purple') },
                        { value: 'navy', label: t('accent.navy') },
                      ]}
                      onChange={(val) =>
                        props.onAccent(parseAccent(val, ['green', 'orange', 'purple', 'navy'] as const, 'green'))
                      }
                      ariaLabel={t('settingsOverlay.accent')}
                    />
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'import' && (
              <>
                <SettingsCard title={t('settingsOverlay.backupCard')}>
                  <SettingsRow
                    title={t('settingsOverlay.exportSettings')}
                    description={t('settingsOverlay.exportSettingsDesc')}
                  >
                    <button type="button" onClick={handleExport} className="zvd-settings-btn-matte">
                      <IconDownload size={15} />
                      {t('settingsOverlay.exportSettings')}
                    </button>
                  </SettingsRow>
                  <SettingsRow
                    title={t('settingsOverlay.importSettings')}
                    description={t('settingsOverlay.importSettingsDesc')}
                    borderBottom={false}
                  >
                    <label className="zvd-settings-btn-matte" style={{ cursor: 'pointer' }}>
                      <IconUpload size={15} />
                      {t('settingsOverlay.importSettings')}
                      <input type="file" accept=".json" onChange={handleImport} style={{ display: 'none' }} />
                    </label>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'providers' && <ProviderSettingsPanel />}

            {activeTab === 'mcp' && !isPersonalAudience && (
              <SettingsCard title={t('settingsOverlay.tab.mcp')}>
                <div style={{ padding: '32px 20px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                  {t('settingsOverlay.mcpEmpty')}
                </div>
              </SettingsCard>
            )}

            {activeTab === 'voice' && <VoiceSettingsPanel />}

            {activeTab === 'workspace' && (
              <SettingsCard title={t('settingsOverlay.tab.workspace')}>
                <SettingsRow
                  title={t('settingsOverlay.activeProjectPath')}
                  description={capabilities?.workspace?.path || t('settingsOverlay.noDirectory')}
                  borderBottom={false}
                >
                  <span className="zvd-status-chip is-ok">{capabilities?.workspace?.id || 'chat'}</span>
                </SettingsRow>
              </SettingsCard>
            )}

            {activeTab === 'diagnostics' && (
              <InternalBetaDiagnosticsPanel workspaceId={capabilities?.workspace?.id || 'chat'} />
            )}

            {activeTab === 'cron' && (
              <SettingsCard title={t('settingsOverlay.tab.cron')}>
                <SettingsRow title={t('settingsOverlay.cronEmpty')} borderBottom={false}>
                  <button
                    type="button"
                    className="zvd-settings-btn-matte"
                    onClick={() => props.onPanel?.('automations')}
                  >
                    {t('settingsOverlay.openAutomations')}
                  </button>
                </SettingsRow>
              </SettingsCard>
            )}

            {activeTab === 'subagents' && (
              <SettingsCard title={t('settingsOverlay.tab.subagents')}>
                <SettingsRow title={t('settingsOverlay.subagentsEmpty')} borderBottom={false}>
                  <button type="button" className="zvd-settings-btn-matte" onClick={() => props.onPanel?.('agents')}>
                    {t('settingsOverlay.openAgents')}
                  </button>
                </SettingsRow>
              </SettingsCard>
            )}

            {activeTab === 'artifacts' && (
              <SettingsCard title={t('settingsOverlay.tab.artifacts')}>
                <SettingsRow title={t('settingsOverlay.artifactsEmpty')} borderBottom={false}>
                  <button type="button" className="zvd-settings-btn-matte" onClick={() => props.onPanel?.('files')}>
                    {t('settingsOverlay.openFiles')}
                  </button>
                </SettingsRow>
              </SettingsCard>
            )}

            {activeTab === 'shortcuts' && (
              <SettingsCard title={t('settingsOverlay.shortcutsCard')}>
                {[
                  { action: t('settingsOverlay.shortcut.palette'), keys: 'Ctrl / Cmd + K' },
                  { action: t('settingsOverlay.shortcut.terminal'), keys: 'Ctrl / Cmd + J' },
                  { action: t('settingsOverlay.shortcut.settings'), keys: 'Ctrl / Cmd + ,' },
                  { action: t('settingsOverlay.shortcut.dismiss'), keys: 'Esc' },
                ].map((sc, idx, arr) => (
                  <SettingsRow key={idx} title={sc.action} borderBottom={idx !== arr.length - 1}>
                    <code
                      style={{
                        background: '#252830',
                        padding: '3px 8px',
                        borderRadius: '5px',
                        fontSize: '12px',
                        border: '1px solid rgba(255,255,255,0.1)',
                        color: '#e2e8f0',
                      }}
                    >
                      {sc.keys}
                    </code>
                  </SettingsRow>
                ))}
              </SettingsCard>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
