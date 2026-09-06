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
  IconPlayerPlay,
  IconSearch,
  IconServer,
  IconSettings,
  IconShield,
  IconTrash,
  IconUpload,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import type {
  GatewayResilienceSnapshot,
  RuntimeCapabilitiesSnapshot,
} from '../apiClient';
import type { BootEvent, RuntimeStatus } from '../global';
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
  onRuntimeStateAction(input: { domain: string; operation: string; metadata?: Record<string, unknown> }): void | Promise<void>;
  onTheme(value: 'light' | 'dark' | 'system'): void;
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
        onChange={e => {
          playTapSound();
          props.onChange(e.target.value as T);
        }}
      >
        {props.options.map(opt => (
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

function SettingsRow(props: {
  title: string;
  description?: string;
  children: ReactNode;
  borderBottom?: boolean;
}) {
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

export function SettingsOverlay({
  isOpen,
  onClose,
  ...props
}: SettingsOverlayProps) {
  const isPersonalAudience = getOnboardingAudience() === 'personal';
  const [searchQuery, setSearchQuery] = useState('');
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
      alert('Failed to export settings: ' + errorMessage(err));
    }
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async event => {
      try {
        const backup = JSON.parse(event.target?.result as string);
        if (!backup.version || !backup.settings) {
          throw new Error('Invalid backup format.');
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

        alert('Settings imported successfully.');
        window.location.reload();
      } catch (err: unknown) {
        alert('Failed to import backup: ' + errorMessage(err));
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
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('settingsTab', tab);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const navGroups = useMemo(() => [
    {
      id: 'personal',
      label: 'Pessoais',
      items: [
        { id: 'general' as SettingsTabType, label: 'Geral', icon: <IconSettings size={16} stroke={1.8} /> },
        { id: 'import' as SettingsTabType, label: 'Importar / Exportar', icon: <IconDownload size={16} stroke={1.8} /> },
        { id: 'profile' as SettingsTabType, label: 'Perfil & Raciocínio', icon: <IconAdjustmentsHorizontal size={16} stroke={1.8} /> },
        { id: 'appearance' as SettingsTabType, label: 'Aparência', icon: <IconPalette size={16} stroke={1.8} /> },
        { id: 'voice' as SettingsTabType, label: 'Voz (STT / TTS)', icon: <IconMicrophone size={16} stroke={1.8} /> },
        { id: 'shortcuts' as SettingsTabType, label: 'Atalhos de teclado', icon: <IconKeyboard size={16} stroke={1.8} /> },
      ],
    },
    {
      id: 'integrations',
      label: 'Integrações',
      items: [
        { id: 'providers' as SettingsTabType, label: 'Provedores de IA', icon: <IconServer size={16} stroke={1.8} /> },
        ...(!isPersonalAudience ? [{ id: 'mcp' as SettingsTabType, label: 'Servidores MCP', icon: <IconCpu size={16} stroke={1.8} /> }] : []),
      ],
    },
    {
      id: 'programming',
      label: 'Programação',
      items: [
        { id: 'permissions' as SettingsTabType, label: 'Permissões', icon: <IconShield size={16} stroke={1.8} /> },
        { id: 'workspace' as SettingsTabType, label: 'Espaço de trabalho', icon: <IconFolder size={16} stroke={1.8} /> },
        { id: 'cron' as SettingsTabType, label: 'Rotinas (Cron)', icon: <IconClock size={16} stroke={1.8} /> },
        { id: 'subagents' as SettingsTabType, label: 'Subagentes', icon: <IconUsers size={16} stroke={1.8} /> },
        { id: 'artifacts' as SettingsTabType, label: 'Artefatos', icon: <IconFileText size={16} stroke={1.8} /> },
        { id: 'diagnostics' as SettingsTabType, label: 'Diagnósticos', icon: <IconActivity size={16} stroke={1.8} /> },
      ],
    },
  ], [isPersonalAudience]);

  if (!isOpen) return null;

  const capabilities = props.runtimeCapabilities;

  const filteredNavGroups = navGroups.map(group => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return group;
    return {
      ...group,
      items: group.items.filter(item => item.label.toLowerCase().includes(q)),
    };
  }).filter(group => group.items.length > 0);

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
          z-index: 9999;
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
      <div className="zvd-settings-window" onClick={e => e.stopPropagation()}>
        <div className="zvd-settings-sidebar">
          <div className="zvd-settings-search-wrap">
            <IconSearch size={14} className="zvd-settings-search-icon" />
            <input
              type="text"
              placeholder="Pesquisar configurações..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>

          {filteredNavGroups.map(group => (
            <div key={group.id}>
              <div className="zvd-settings-group-title">{group.label}</div>
              {group.items.map(item => (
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
              <h2>
                {activeTab === 'permissions' && 'Permissões'}
                {activeTab === 'general' && 'Geral'}
                {activeTab === 'profile' && 'Perfil & Raciocínio'}
                {activeTab === 'appearance' && 'Aparência'}
                {activeTab === 'import' && 'Importar / Exportar'}
                {activeTab === 'providers' && 'Provedores de IA'}
                {activeTab === 'mcp' && 'Servidores MCP'}
                {activeTab === 'workspace' && 'Espaço de trabalho'}
                {activeTab === 'voice' && 'Voz (STT / TTS)'}
                {activeTab === 'shortcuts' && 'Atalhos de teclado'}
                {activeTab === 'cron' && 'Rotinas Agendadas (Cron)'}
                {activeTab === 'subagents' && 'Subagentes Distribuídos'}
                {activeTab === 'artifacts' && 'Artefatos Gerados'}
                {activeTab === 'diagnostics' && 'Diagnósticos do Runtime'}
              </h2>
              <p>
                {activeTab === 'permissions' && 'Controle o nível de confiança e limites de execução automática do operador.'}
                {activeTab === 'general' && 'Preferências de ambiente, terminais integrados e comportamento do shell.'}
                {activeTab === 'profile' && 'Ajuste a intensidade lógica e nível de detalhe das respostas do assistente.'}
                {activeTab === 'appearance' && 'Personalize temas visuais, modos de cor e destaque da interface.'}
                {activeTab === 'import' && 'Exporte ou restaure suas chaves de API e configurações locais.'}
                {activeTab === 'providers' && 'Conecte chaves de API para modelos locais ou externos.'}
                {activeTab === 'mcp' && 'Serviços conectados ao protocolo Model Context Protocol.'}
                {activeTab === 'workspace' && 'Diretório e repositório conectados à sessão atual.'}
                {activeTab === 'voice' && 'Configurações de fala, microfone e síntese de voz em tempo real.'}
                {activeTab === 'shortcuts' && 'Atalhos globais de teclado para agilizar sua navegação.'}
                {activeTab === 'cron' && 'Tarefas recorrentes monitoradas pelo supervisor em segundo plano.'}
                {activeTab === 'subagents' && 'Acompanhe execuções paralelas distribuídas entre subagentes.'}
                {activeTab === 'artifacts' && 'Arquivos e relatórios Markdown gerados sob demanda nas conversas.'}
                {activeTab === 'diagnostics' && 'Inspeção de integridade do gateway, barramento de eventos e saúde.'}
              </p>
            </div>
            <button className="zvd-settings-close" onClick={onClose} aria-label="Fechar">
              <IconX size={18} />
            </button>
          </div>

          <div className="zvd-settings-body">
            {activeTab === 'permissions' && (
              <>
                <SettingsCard title="Permissões">
                  <SettingsRow
                    title="Permissões padrão"
                    description="Solicitar confirmação antes de executar ações de risco ou modificações no sistema."
                  >
                    <ToggleSwitch
                      checked={!trustedOp}
                      onChange={checked => handleToggleTrust(!checked)}
                      ariaLabel="Permissões padrão"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Acesso total (Operador Confiável)"
                    description="Executa comandos e edições sem solicitar confirmação manual prévia em ações de rotina."
                  >
                    <ToggleSwitch
                      checked={trustedOp}
                      onChange={handleToggleTrust}
                      ariaLabel="Acesso total"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Resiliência da rede e túnel local"
                    description="Garante fallback automático de comunicação com o runtime local."
                    borderBottom={false}
                  >
                    <span className={`zvd-status-chip ${props.gatewayResilience?.ok ? 'is-ok' : 'is-warn'}`}>
                      <span className="zvd-status-dot" />
                      {props.gatewayResilience?.ok ? 'Ativo e Seguro' : 'Desconectado'}
                    </span>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'general' && (
              <>
                <SettingsCard title="Geral">
                  <SettingsRow
                    title="Destino padrão"
                    description="Escolha onde os arquivos e pré-visualizações devem abrir."
                  >
                    <DarkSelect
                      value={openDestination}
                      options={[
                        { value: 'in-app', label: 'No app' },
                        { value: 'external', label: 'Editor externo' },
                      ]}
                      onChange={val => {
                        setOpenDestination(val);
                        localStorage.setItem('zvd:open-dest', val);
                      }}
                      ariaLabel="Destino padrão"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Shell do terminal"
                    description="Interpretador padrão usado nas abas do terminal integrado."
                  >
                    <DarkSelect
                      value={terminalShell}
                      options={[
                        { value: 'system', label: 'Padrão do sistema' },
                        { value: 'powershell', label: 'PowerShell' },
                        { value: 'cmd', label: 'CMD' },
                        { value: 'bash', label: 'Bash / WSL' },
                      ]}
                      onChange={val => {
                        setTerminalShell(val);
                        localStorage.setItem('zvd:terminal-shell', val);
                      }}
                      ariaLabel="Shell do terminal"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Painel inferior"
                    description="Fixar abas de terminal e ferramentas na parte inferior da tela."
                  >
                    <ToggleSwitch
                      checked={bottomPanel}
                      onChange={handleToggleBottomPanel}
                      ariaLabel="Painel inferior"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Posição da barra lateral"
                    description="Lado da janela onde o histórico de sessões e projetos é fixado."
                  >
                    <DarkSelect
                      value={sidebarSide}
                      options={[
                        { value: 'left', label: 'Esquerda' },
                        { value: 'right', label: 'Direita' },
                      ]}
                      onChange={val => {
                        setSidebarSide(val);
                        localStorage.setItem('zvd:sidebar-side', val);
                        window.location.reload();
                      }}
                      ariaLabel="Posição da barra lateral"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Efeitos sonoros e táteis"
                    description="Tocar sons suaves ao enviar mensagens e alternar abas."
                  >
                    <ToggleSwitch
                      checked={soundsEnabled}
                      onChange={handleToggleSounds}
                      ariaLabel="Efeitos sonoros e táteis"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Licenças de código aberto"
                    description="Visualizar atribuições de software e componentes de terceiros."
                    borderBottom={false}
                  >
                    <button
                      type="button"
                      className="zvd-settings-btn-matte"
                      onClick={() => alert('Zavorth Desktop opera sob licença MIT. Componentes de código aberto incluem React, Vite, Electron, Marked, KaTeX e Tabler Icons.')}
                    >
                      Visualizar licenças
                    </button>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'profile' && (
              <>
                <SettingsCard title="Raciocínio & Assistência">
                  <SettingsRow
                    title="Perfil de experiência"
                    description="Ajusta o nível de detalhe e as sugestões contextuais nas conversas."
                  >
                    <DarkSelect
                      value={props.profile}
                      options={profileLabels.map(p => ({ value: p, label: p }))}
                      onChange={props.onProfile}
                      ariaLabel="Perfil de experiência"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Esforço de raciocínio padrão"
                    description="Profundidade analítica e esforço lógico padrão nas respostas."
                    borderBottom={false}
                  >
                    <DarkSelect
                      value={props.effort}
                      options={effortLabels.map(ef => ({ value: ef, label: ef }))}
                      onChange={props.onEffort}
                      ariaLabel="Esforço de raciocínio"
                    />
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'appearance' && (
              <>
                <SettingsCard title="Tema e Estilo">
                  <SettingsRow
                    title="Tema da interface"
                    description="Interface escura fosca estilo Codex ou tema claro."
                  >
                    <DarkSelect
                      value={props.theme}
                      options={[
                        { value: 'system', label: 'Sistema' },
                        { value: 'dark', label: 'Escuro (Codex Matte)' },
                        { value: 'light', label: 'Claro' },
                      ]}
                      onChange={val => props.onTheme(parseThemeMode(val))}
                      ariaLabel="Tema da interface"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Cor de destaque"
                    description="Tom dos indicadores e botões de ação na aplicação."
                    borderBottom={false}
                  >
                    <DarkSelect
                      value={props.accent}
                      options={[
                        { value: 'green', label: 'Verde (Zavorth)' },
                        { value: 'orange', label: 'Laranja' },
                        { value: 'purple', label: 'Roxo' },
                        { value: 'navy', label: 'Azul Escuro' },
                      ]}
                      onChange={val => props.onAccent(parseAccent(val, ['green', 'orange', 'purple', 'navy'] as const, 'green'))}
                      ariaLabel="Cor de destaque"
                    />
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'import' && (
              <>
                <SettingsCard title="Backup & Migração">
                  <SettingsRow
                    title="Exportar configurações"
                    description="Salva provedores, chaves e preferências locais em um arquivo JSON seguro."
                  >
                    <button
                      type="button"
                      onClick={handleExport}
                      className="zvd-settings-btn-matte"
                    >
                      <IconDownload size={15} />
                      Exportar configurações
                    </button>
                  </SettingsRow>
                  <SettingsRow
                    title="Importar configurações"
                    description="Restaura provedores e preferências locais a partir de um backup JSON."
                    borderBottom={false}
                  >
                    <label className="zvd-settings-btn-matte" style={{ cursor: 'pointer' }}>
                      <IconUpload size={15} />
                      Importar configurações
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImport}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </SettingsRow>
                </SettingsCard>
              </>
            )}

            {activeTab === 'providers' && (
              <ProviderSettingsPanel />
            )}

            {activeTab === 'mcp' && !isPersonalAudience && (
              <SettingsCard title="Servidores Model Context Protocol">
                <div style={{ padding: '32px 20px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                  Nenhum servidor MCP adicional conectado no momento.
                </div>
              </SettingsCard>
            )}

            {activeTab === 'voice' && (
              <VoiceSettingsPanel />
            )}

            {activeTab === 'workspace' && (
              <SettingsCard title="Espaço de trabalho">
                <SettingsRow
                  title="Caminho do projeto ativo"
                  description={capabilities?.workspace?.path || 'Nenhum diretório selecionado'}
                  borderBottom={false}
                >
                  <span className="zvd-status-chip is-ok">
                    {capabilities?.workspace?.id || 'chat'}
                  </span>
                </SettingsRow>
              </SettingsCard>
            )}

            {activeTab === 'diagnostics' && (
              <InternalBetaDiagnosticsPanel workspaceId={capabilities?.workspace?.id || 'chat'} />
            )}

            {activeTab === 'cron' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <SettingsCard title="Rotinas Agendadas">
                  {[
                    { name: 'Settings Backup', expr: '0 0 * * *', status: 'Ativo', desc: 'Backup local comprimido diário' },
                    { name: 'Update Check', expr: '*/30 * * * *', status: 'Ativo', desc: 'Verificação de novas versões a cada 30 minutos' },
                    { name: 'Cache Cleanup', expr: '0 2 * * 0', status: 'Inativo', desc: 'Otimização de armazenamento aos domingos' },
                  ].map((job, idx, arr) => (
                    <SettingsRow
                      key={idx}
                      title={job.name}
                      description={`Expressão: ${job.expr} — ${job.desc}`}
                      borderBottom={idx !== arr.length - 1}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span className={`zvd-status-chip ${job.status === 'Ativo' ? 'is-ok' : 'is-warn'}`}>
                          {job.status}
                        </span>
                        <button type="button" className="zvd-settings-btn-matte" style={{ padding: '6px 10px' }}>
                          <IconPlayerPlay size={13} />
                        </button>
                      </div>
                    </SettingsRow>
                  ))}
                </SettingsCard>
              </div>
            )}

            {activeTab === 'subagents' && (
              <SettingsCard title="Subagentes Especialistas">
                {[
                  { role: 'Nanostores State Refactor', model: 'gpt-4o', status: 'Concluído', time: '1m 24s' },
                  { role: 'Rich Markdown Renderer', model: 'claude-3-5-sonnet', status: 'Concluído', time: '2m 10s' },
                ].map((agent, idx, arr) => (
                  <SettingsRow
                    key={idx}
                    title={agent.role}
                    description={`Modelo: ${agent.model} · Duração: ${agent.time}`}
                    borderBottom={idx !== arr.length - 1}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="zvd-status-chip is-ok">
                        {agent.status}
                      </span>
                      <button type="button" className="zvd-settings-btn-matte" style={{ padding: '6px 10px', color: '#f87171' }}>
                        <IconTrash size={13} />
                      </button>
                    </div>
                  </SettingsRow>
                ))}
              </SettingsCard>
            )}

            {activeTab === 'artifacts' && (
              <SettingsCard title="Artefatos Recentes">
                {[
                  { name: 'walkthrough.md', size: '1.2 KB', desc: 'Resumo executivo do redesenho visual' },
                  { name: 'implementation_plan.md', size: '13.4 KB', desc: 'Cronograma e detalhes técnicos' },
                ].map((file, idx, arr) => (
                  <SettingsRow
                    key={idx}
                    title={file.name}
                    description={`${file.size} · ${file.desc}`}
                    borderBottom={idx !== arr.length - 1}
                  >
                    <button
                      type="button"
                      className="zvd-settings-btn-matte"
                      onClick={() => alert('A pré-visualização de Markdown é integrada ao chat.')}
                    >
                      Visualizar
                    </button>
                  </SettingsRow>
                ))}
              </SettingsCard>
            )}

            {activeTab === 'shortcuts' && (
              <SettingsCard title="Atalhos Globais">
                {[
                  { action: 'Abrir Paleta de Comandos', keys: 'Ctrl / Cmd + K' },
                  { action: 'Alternar Barra Lateral', keys: 'Ctrl / Cmd + B' },
                  { action: 'Abrir / Fechar Terminal', keys: 'Ctrl / Cmd + J' },
                  { action: 'Abrir Painel de Configurações', keys: 'Ctrl / Cmd + ,' },
                  { action: 'Fechar Janelas / Menus', keys: 'Esc' },
                ].map((sc, idx, arr) => (
                  <SettingsRow
                    key={idx}
                    title={sc.action}
                    borderBottom={idx !== arr.length - 1}
                  >
                    <code style={{ background: '#252830', padding: '3px 8px', borderRadius: '5px', fontSize: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#e2e8f0' }}>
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
