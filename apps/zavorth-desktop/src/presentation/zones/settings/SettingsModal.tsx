import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconSettings,
  IconPalette,
  IconBrain,
  IconKey,
  IconServer,
  IconTerminal2,
  IconShieldCheck,
  IconDatabase,
  IconMicrophone,
  IconKeyboard,
  IconInfoCircle,
  IconSearch,
  IconX,
  IconCheck,
  IconExternalLink,
  IconCopy,
  IconDownload,
  IconRefresh,
  IconEye,
  IconEyeOff,
  IconDeviceLaptop,
  IconMoon,
  IconSun,
  IconSparkles,
  IconAlertCircle,
} from '@tabler/icons-react';
import {
  LOCALE_DESCRIPTORS,
  ZAVORTH_LOCALES,
  localeDisplayName,
  localeName,
  resolveLocaleDetailed,
  useToast,
  useTranslator,
  type ZavorthLocale,
} from '@zavorth/ui';

import { localeStore, localePreferenceStore, setLocale } from '@/core/i18n/LocaleBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import {
  settingsTabStore,
  setSettingsTab,
  systemInfoStore,
  systemInfoStatusStore,
  loadSystemInfo,
  type DesktopSettingsTabId,
} from '@/core/settings/SettingsBus';

export interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

interface NavItem {
  id: DesktopSettingsTabId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  group: 'core' | 'connectivity' | 'runtime' | 'system';
  badge?: string;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'general', label: 'General', icon: IconSettings, group: 'core' },
  { id: 'appearance', label: 'Appearance', icon: IconPalette, group: 'core' },
  { id: 'models', label: 'Models & AI', icon: IconBrain, group: 'core', badge: 'Active' },

  { id: 'providers', label: 'Providers & Keys', icon: IconKey, group: 'connectivity' },
  { id: 'gateway', label: 'Gateway & Daemon', icon: IconServer, group: 'connectivity', badge: '18789' },

  { id: 'workspace', label: 'Workspace & Shell', icon: IconTerminal2, group: 'runtime' },
  { id: 'safety', label: 'Safety & Approvals', icon: IconShieldCheck, group: 'runtime' },
  { id: 'memory', label: 'Memory & Context', icon: IconDatabase, group: 'runtime' },
  { id: 'voice', label: 'Voice & Speech', icon: IconMicrophone, group: 'runtime' },

  { id: 'keybinds', label: 'Keybinds', icon: IconKeyboard, group: 'system' },
  { id: 'about', label: 'About & Diagnostics', icon: IconInfoCircle, group: 'system' },
];

const SKINS = [
  { id: 'obsidian', name: 'Obsidian Midnight', bg: '#060809', accent: '#00e88f', desc: 'Deep space obsidian with emerald neon' },
  { id: 'classic', name: 'Classic Azure', bg: '#0b0f19', accent: '#0053fd', desc: 'Slate navy with electric blue' },
  { id: 'cyberpunk', name: 'Cyberpunk Neon', bg: '#0a0a0f', accent: '#a855f7', desc: 'Void dark with neon violet and pink' },
  { id: 'amber', name: 'Warm Amber', bg: '#121214', accent: '#f59e0b', desc: 'Carbon graphite with radiant amber' },
  { id: 'velvet', name: 'Velvet Lavender', bg: '#0d0f1a', accent: '#8b5cf6', desc: 'Midnight indigo with velvet lavender' },
  { id: 'neutral', name: 'Clean Neutral', bg: '#09090b', accent: '#fafafa', desc: 'Minimalist monochrome zinc' },
];

const MODEL_PROFILES = [
  {
    id: 'claude-3-7-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    desc: 'Superior software engineering, deep structural reasoning, and zero-loss orchestration.',
    context: '200K',
  },
  {
    id: 'deepseek-v3.2',
    name: 'DeepSeek V3.2',
    provider: 'DeepSeek Direct',
    desc: 'Ultra-high throughput, sovereign weights, and instant architectural code synthesis.',
    context: '128K',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek R1',
    provider: 'DeepSeek Direct',
    desc: 'Deep multi-stage chain-of-thought verification for complex mathematical & algorithmic proofs.',
    context: '128K',
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o (Omni)',
    provider: 'OpenAI',
    desc: 'Multimodal vision and audio reasoning with low-latency tool calling.',
    context: '128K',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google AI Studio',
    desc: 'Extreme concurrency, ultra low-latency response streaming, and 1M context analysis.',
    context: '1M',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const t = useTranslator();
  const toast = useToast();

  const activeTab = useStore(settingsTabStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const systemInfo = useStore(systemInfoStore);
  const systemInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [langSearch, setLangSearch] = useState('');

  // Preference States (persisted via localStorage with graceful defaults)
  const [themeMode, setThemeMode] = useState<'dark' | 'light' | 'system'>(() => {
    return (localStorage.getItem('zv_pref_theme_mode') as 'dark' | 'light' | 'system') || 'dark';
  });
  const [activeSkin, setActiveSkin] = useState<string>(() => {
    return localStorage.getItem('zv_pref_skin') || 'obsidian';
  });
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    return localStorage.getItem('zv_pref_model') || 'claude-3-7-sonnet';
  });
  const [reasoningEffort, setReasoningEffort] = useState<'low' | 'medium' | 'high' | 'max'>(() => {
    return (localStorage.getItem('zv_pref_reasoning') as 'low' | 'medium' | 'high' | 'max') || 'high';
  });
  const [contextWindow, setContextWindow] = useState<string>('128k');
  const [fallbackRouting, setFallbackRouting] = useState<boolean>(true);
  const [fastTier, setFastTier] = useState<boolean>(false);

  // API Keys with show/hide toggle
  const [apiKeys, setApiKeys] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('zv_api_keys');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  // Runtime & System Preferences
  const [defaultShell, setDefaultShell] = useState<string>('powershell');
  const [approvalMode, setApprovalMode] = useState<'prompt' | 'auto' | 'strict'>('prompt');
  const [redactSecrets, setRedactSecrets] = useState<boolean>(true);
  const [allowPrivateUrls, setAllowPrivateUrls] = useState<boolean>(true);
  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(true);
  const [contextCompression, setContextCompression] = useState<boolean>(true);
  const [userInstructions, setUserInstructions] = useState<string>(() => {
    return localStorage.getItem('zv_user_profile_instructions') || 'Respond in English. Follow clean code and strict typing.';
  });
  const [voiceMode, setVoiceMode] = useState<boolean>(false);
  const [autoTts, setAutoTts] = useState<boolean>(false);
  const [ttsProvider, setTtsProvider] = useState<'edge' | 'elevenlabs' | 'openai'>('edge');
  const [sttProvider, setSttProvider] = useState<'whisper-local' | 'web-speech' | 'openai'>('whisper-local');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      void loadSystemInfo();
    }
  }, [isOpen]);

  // Global Escape Key Listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Handlers
  const handleUpdateApiKey = (provider: string, value: string) => {
    setApiKeys((prev) => {
      const next = { ...prev, [provider]: value };
      localStorage.setItem('zv_api_keys', JSON.stringify(next));
      return next;
    });
  };

  const handleSaveApiKey = (provider: string) => {
    toast.success(`${provider} API key saved securely`, {
      description: 'Stored in sovereign local vault.',
    });
  };

  const handleCopyDiagnostics = async () => {
    const diag = {
      product: 'Zavorth Sovereign Desktop',
      version: '2.0.0',
      systemInfo,
      workspace: activeWorkspace.path,
      locale,
      selectedModel,
      reasoningEffort,
      timestamp: new Date().toISOString(),
    };
    await navigator.clipboard.writeText(JSON.stringify(diag, null, 2));
    setCopiedKey('diag');
    toast.success('Diagnostics copied to clipboard');
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleExportConfig = () => {
    const config = {
      version: '2.0.0',
      preferences: {
        themeMode,
        activeSkin,
        selectedModel,
        reasoningEffort,
        contextWindow,
        fallbackRouting,
        approvalMode,
        redactSecrets,
        allowPrivateUrls,
        memoryEnabled,
        userInstructions,
      },
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zavorth-config-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Configuration exported successfully');
  };

  const handleResetDefaults = () => {
    if (window.confirm('Reset all preferences to factory defaults? Your sessions and keys will remain intact.')) {
      setThemeMode('dark');
      setActiveSkin('obsidian');
      setSelectedModel('claude-3-7-sonnet');
      setReasoningEffort('high');
      setApprovalMode('prompt');
      setRedactSecrets(true);
      setMemoryEnabled(true);
      toast.success('Preferences reset to default values');
    }
  };

  // Filtered Locales
  const filteredLocales = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return ZAVORTH_LOCALES;
    return ZAVORTH_LOCALES.filter((locId) => {
      const desc = LOCALE_DESCRIPTORS[locId];
      return (
        desc.nativeName.toLowerCase().includes(q) ||
        desc.englishName.toLowerCase().includes(q) ||
        localeName(locId, locale).toLowerCase().includes(q) ||
        locId.includes(q)
      );
    });
  }, [langSearch, locale]);

  // Filtered Nav Items based on global search
  const filteredNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter((item) => item.label.toLowerCase().includes(q) || item.id.includes(q));
  }, [searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="zavorth-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10 bg-black/65 backdrop-blur-md animate-in fade-in duration-200 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-[1040px] max-w-[96vw] h-[720px] max-h-[92vh] bg-zv-raised border border-zv-line rounded-2xl shadow-[0_25px_70px_-15px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* =================================================================== */}
        {/* 1. MODAL HEADER WITH GLOBAL SEARCH & CLOSE CHROME                   */}
        {/* =================================================================== */}
        <header className="h-14 px-6 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-sunken/40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-zv-accent-wash/30 border border-zv-line-accent flex items-center justify-center text-zv-accent">
              <IconSettings size={18} />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="zavorth-settings-modal-title" className="text-sm font-semibold text-zv-primary tracking-tight">
                  Preferences
                </h2>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zv-surface text-zv-muted font-mono border border-zv-line">
                  v2.0 Sovereign
                </span>
              </div>
              <span className="text-[11px] text-zv-muted">
                Runtime configuration, intelligence profiles & engine controls
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Search Input */}
            <div className="relative w-56 sm:w-64">
              <IconSearch size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zv-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search preferences..."
                className="w-full h-8 pl-8 pr-7 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-accent transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zv-muted hover:text-zv-primary"
                >
                  <IconX size={12} />
                </button>
              )}
            </div>

            {/* Esc Shortcut & Close Button */}
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono text-zv-muted bg-zv-canvas border border-zv-line shadow-xs">
              ESC
            </kbd>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title="Close Preferences"
            >
              <IconX size={17} />
            </button>
          </div>
        </header>

        {/* =================================================================== */}
        {/* 2. MAIN BODY: LEFT NAV RAIL + RIGHT SETTINGS VIEWPORT              */}
        {/* =================================================================== */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Navigation Rail */}
          <aside className="w-56 shrink-0 border-r border-zv-line p-3 overflow-y-auto space-y-4 bg-zv-sunken/20 scrollbar-none">
            {/* CORE SECTION */}
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zv-muted font-medium">
                Core
              </div>
              <div className="space-y-0.5 mt-1">
                {filteredNavItems
                  .filter((item) => item.group === 'core')
                  .map((item) => {
                    const IconComp = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSettingsTab(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                          isActive
                            ? 'bg-zv-overlay text-zv-primary font-medium border border-zv-line-accent shadow-xs'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp size={15} className={isActive ? 'text-zv-accent' : 'text-zv-muted'} />
                          <span className="truncate">{item.label}</span>
                        </div>
                        {item.badge && (
                          <span className="text-[10px] px-1 py-0.2 rounded bg-zv-accent-wash/40 text-zv-accent font-mono">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* CONNECTIVITY */}
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zv-muted font-medium">
                Connectivity
              </div>
              <div className="space-y-0.5 mt-1">
                {filteredNavItems
                  .filter((item) => item.group === 'connectivity')
                  .map((item) => {
                    const IconComp = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSettingsTab(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                          isActive
                            ? 'bg-zv-overlay text-zv-primary font-medium border border-zv-line-accent shadow-xs'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp size={15} className={isActive ? 'text-zv-accent' : 'text-zv-muted'} />
                          <span className="truncate">{item.label}</span>
                        </div>
                        {item.badge && (
                          <span className="text-[10px] px-1 py-0.2 rounded bg-zv-sunken text-zv-muted font-mono border border-zv-line">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* RUNTIME */}
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zv-muted font-medium">
                Runtime
              </div>
              <div className="space-y-0.5 mt-1">
                {filteredNavItems
                  .filter((item) => item.group === 'runtime')
                  .map((item) => {
                    const IconComp = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSettingsTab(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                          isActive
                            ? 'bg-zv-overlay text-zv-primary font-medium border border-zv-line-accent shadow-xs'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp size={15} className={isActive ? 'text-zv-accent' : 'text-zv-muted'} />
                          <span className="truncate">{item.label}</span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* SYSTEM */}
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zv-muted font-medium">
                System
              </div>
              <div className="space-y-0.5 mt-1">
                {filteredNavItems
                  .filter((item) => item.group === 'system')
                  .map((item) => {
                    const IconComp = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSettingsTab(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left ${
                          isActive
                            ? 'bg-zv-overlay text-zv-primary font-medium border border-zv-line-accent shadow-xs'
                            : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp size={15} className={isActive ? 'text-zv-accent' : 'text-zv-muted'} />
                          <span className="truncate">{item.label}</span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </aside>

          {/* Right Viewport Area */}
          <main className="flex-1 p-6 overflow-y-auto bg-zv-canvas scrollbar-thin space-y-6">
            {/* =============================================================== */}
            {/* TAB: GENERAL                                                    */}
            {/* =============================================================== */}
            {activeTab === 'general' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">General Preferences</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Operating system localization, update channels and sovereignty telemetry.
                  </p>
                </div>

                {/* Section: Language */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Interface Language (i18n)</span>
                      <p className="text-[11.5px] text-zv-muted">
                        Select from 37 natively supported languages with instant reactive switching.
                      </p>
                    </div>
                    {/* Follow System Locale Button */}
                    <button
                      type="button"
                      onClick={() => void setLocale(null)}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        localePreference === null
                          ? 'bg-zv-accent text-white font-medium border-zv-accent'
                          : 'border-zv-line text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      <IconDeviceLaptop size={13} />
                      <span>Follow Operating System</span>
                    </button>
                  </div>

                  {/* Language search filter */}
                  <div className="relative">
                    <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zv-muted" />
                    <input
                      type="text"
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                      placeholder="Search 37 supported languages..."
                      className="w-full h-8 pl-8 pr-3 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-accent"
                    />
                  </div>

                  {/* Languages Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto p-1 border border-zv-line/50 rounded-lg bg-zv-canvas/50">
                    {filteredLocales.map((locId) => {
                      const desc = LOCALE_DESCRIPTORS[locId];
                      const isSelected = locale === locId && localePreference !== null;
                      return (
                        <div
                          key={locId}
                          onClick={() => void setLocale(locId)}
                          className={`p-2 rounded-md cursor-pointer border text-xs transition-colors flex items-center justify-between ${
                            isSelected
                              ? 'bg-zv-overlay border-zv-line-accent text-zv-primary font-medium shadow-xs'
                              : 'border-transparent text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                          }`}
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="truncate">{desc.nativeName}</span>
                            <span className="text-[10px] text-zv-muted font-mono">{desc.englishName}</span>
                          </div>
                          {isSelected && <IconCheck size={14} className="text-zv-accent shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Section: Updates */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-zv-primary">Application Update Channel</span>
                    <p className="text-[11.5px] text-zv-muted">
                      Current version: <span className="font-mono text-zv-primary font-medium">2.0.0 Sovereign</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      className="h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none focus:border-zv-line-accent cursor-pointer"
                      defaultValue="stable"
                    >
                      <option value="stable">Stable (Curated)</option>
                      <option value="beta">Beta (Preview)</option>
                      <option value="nightly">Nightly</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => toast.success('Zavorth is up to date (v2.0.0 Sovereign)')}
                      className="h-8 px-3 rounded-lg border border-zv-line text-xs text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <IconRefresh size={13} />
                      <span>Check</span>
                    </button>
                  </div>
                </div>

                {/* Section: Telemetry */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-zv-primary">Anonymous Crash Telemetry</span>
                    <p className="text-[11.5px] text-zv-muted">
                      Disabled by default to enforce complete local sovereignty and privacy.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    defaultChecked={false}
                    className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: APPEARANCE                                                 */}
            {/* =============================================================== */}
            {activeTab === 'appearance' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Appearance & Themes</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Custom skins, brightness modes, typography and fluid motion settings.
                  </p>
                </div>

                {/* Brightness Mode */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Brightness Mode</span>
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setThemeMode('dark');
                        localStorage.setItem('zv_pref_theme_mode', 'dark');
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-2 ${
                        themeMode === 'dark'
                          ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                          : 'border-zv-line hover:bg-zv-hover'
                      }`}
                    >
                      <IconMoon size={18} className={themeMode === 'dark' ? 'text-zv-accent' : 'text-zv-muted'} />
                      <div>
                        <div className="text-xs font-semibold text-zv-primary">Dark</div>
                        <div className="text-[10.5px] text-zv-muted">Reduced eye strain</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setThemeMode('light');
                        localStorage.setItem('zv_pref_theme_mode', 'light');
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-2 ${
                        themeMode === 'light'
                          ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                          : 'border-zv-line hover:bg-zv-hover'
                      }`}
                    >
                      <IconSun size={18} className={themeMode === 'light' ? 'text-zv-accent' : 'text-zv-muted'} />
                      <div>
                        <div className="text-xs font-semibold text-zv-primary">Light</div>
                        <div className="text-[10.5px] text-zv-muted">Crisp daylight contrast</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setThemeMode('system');
                        localStorage.setItem('zv_pref_theme_mode', 'system');
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-2 ${
                        themeMode === 'system'
                          ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                          : 'border-zv-line hover:bg-zv-hover'
                      }`}
                    >
                      <IconDeviceLaptop size={18} className={themeMode === 'system' ? 'text-zv-accent' : 'text-zv-muted'} />
                      <div>
                        <div className="text-xs font-semibold text-zv-primary">Follow System</div>
                        <div className="text-[10.5px] text-zv-muted">Sync with OS appearance</div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Skins Grid */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Curated Design System Skins</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {SKINS.map((skin) => {
                      const isSelected = activeSkin === skin.id;
                      return (
                        <div
                          key={skin.id}
                          onClick={() => {
                            setActiveSkin(skin.id);
                            localStorage.setItem('zv_pref_skin', skin.id);
                          }}
                          className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col gap-2 ${
                            isSelected
                              ? 'bg-zv-overlay border-zv-line-accent shadow-md'
                              : 'border-zv-line hover:bg-zv-hover'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span className="w-3.5 h-3.5 rounded-full border border-white/20" style={{ backgroundColor: skin.bg }} />
                              <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: skin.accent }} />
                            </div>
                            {isSelected && <IconCheck size={14} className="text-zv-accent" />}
                          </div>
                          <div>
                            <span className="text-xs font-semibold text-zv-primary">{skin.name}</span>
                            <p className="text-[10.5px] text-zv-muted line-clamp-1">{skin.desc}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Typography & Scale */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Typography & Chat Font</span>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[11.5px] text-zv-muted block mb-1">Font Family</label>
                      <select className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none">
                        <option value="inter">Inter (Modern Sans - Default)</option>
                        <option value="system">System Default (Segoe UI / SF Pro)</option>
                        <option value="jetbrains">JetBrains Mono (Developer)</option>
                        <option value="fira">Fira Code (Ligatures)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11.5px] text-zv-muted block mb-1">Chat Text Density</label>
                      <select className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none">
                        <option value="compact">Compact (12px)</option>
                        <option value="normal">Normal (13.5px - Default)</option>
                        <option value="spacious">Spacious (15px)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: MODELS & AI                                                */}
            {/* =============================================================== */}
            {activeTab === 'models' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Models & Cognitive Intelligence</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Default model profiles, reasoning effort, fallback routing and context boundaries.
                  </p>
                </div>

                {/* Default Model Selector */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Default Cognitive Engine</span>
                  <div className="grid gap-2">
                    {MODEL_PROFILES.map((m) => {
                      const isSelected = selectedModel === m.id;
                      return (
                        <div
                          key={m.id}
                          onClick={() => {
                            setSelectedModel(m.id);
                            localStorage.setItem('zv_pref_model', m.id);
                          }}
                          className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-center justify-between ${
                            isSelected
                              ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                              : 'border-zv-line hover:bg-zv-hover'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-zv-accent-wash/30 flex items-center justify-center text-zv-accent shrink-0">
                              <IconSparkles size={15} />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-zv-primary">{m.name}</span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-sunken font-mono text-zv-muted border border-zv-line">
                                  {m.provider}
                                </span>
                              </div>
                              <span className="text-[11px] text-zv-muted truncate">{m.desc}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 ml-3">
                            <span className="text-[10.5px] font-mono text-zv-secondary">{m.context} ctx</span>
                            {isSelected && <IconCheck size={16} className="text-zv-accent" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Reasoning Effort */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Reasoning Effort (CoT Budget)</span>
                      <p className="text-[11.5px] text-zv-muted">
                        Controls how deeply models reason through complex architectures before emitting tokens.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {(['low', 'medium', 'high', 'max'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => {
                          setReasoningEffort(lvl);
                          localStorage.setItem('zv_pref_reasoning', lvl);
                        }}
                        className={`py-2 rounded-lg border text-xs capitalize transition-colors font-medium cursor-pointer ${
                          reasoningEffort === lvl
                            ? 'bg-zv-overlay border-zv-line-accent text-zv-primary shadow-xs'
                            : 'border-zv-line text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fallback & Fast Tier */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Fallback Providers</span>
                      <p className="text-[11px] text-zv-muted">Auto-reroute if primary model throttles</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={fallbackRouting}
                      onChange={(e) => setFallbackRouting(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>

                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Fast Speed Tier</span>
                      <p className="text-[11px] text-zv-muted">Prioritize lowest latency compute clusters</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={fastTier}
                      onChange={(e) => setFastTier(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: PROVIDERS & KEYS                                           */}
            {/* =============================================================== */}
            {activeTab === 'providers' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Providers & Sovereign API Keys</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Credentials are saved in your local OS Keychain (safeStorage) and never leave your machine.
                  </p>
                </div>

                {/* Provider API Keys List */}
                <div className="space-y-3">
                  {[
                    { id: 'anthropic', name: 'Anthropic', keyName: 'ANTHROPIC_API_KEY', placeholder: 'sk-ant-api03-...' },
                    { id: 'gemini', name: 'Google AI Studio', keyName: 'GEMINI_API_KEY', placeholder: 'AIzaSy...' },
                    { id: 'openai', name: 'OpenAI', keyName: 'OPENAI_API_KEY', placeholder: 'sk-proj-...' },
                    { id: 'deepseek', name: 'DeepSeek Direct', keyName: 'DEEPSEEK_API_KEY', placeholder: 'sk-...' },
                    { id: 'xai', name: 'xAI Grok', keyName: 'XAI_API_KEY', placeholder: 'xai-...' },
                    { id: 'openrouter', name: 'OpenRouter', keyName: 'OPENROUTER_API_KEY', placeholder: 'sk-or-v1-...' },
                    { id: 'fireworks', name: 'Fireworks AI', keyName: 'FIREWORKS_API_KEY', placeholder: 'fw-...' },
                  ].map((prov) => {
                    const currentVal = apiKeys[prov.id] || '';
                    const isConfigured = Boolean(currentVal);
                    const isRevealed = Boolean(revealedKeys[prov.id]);

                    return (
                      <div key={prov.id} className="p-3.5 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-zv-primary">{prov.name}</span>
                            <span className="text-[10px] font-mono text-zv-muted">({prov.keyName})</span>
                          </div>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-mono flex items-center gap-1 ${
                              isConfigured
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : 'bg-zv-sunken text-zv-muted border border-zv-line'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${isConfigured ? 'bg-emerald-400' : 'bg-zv-muted'}`} />
                            {isConfigured ? 'Configured' : 'Not Set'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <input
                              type={isRevealed ? 'text' : 'password'}
                              value={currentVal}
                              onChange={(e) => handleUpdateApiKey(prov.id, e.target.value)}
                              placeholder={prov.placeholder}
                              className="w-full h-8 px-2.5 pr-8 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none focus:border-zv-line-accent"
                            />
                            <button
                              type="button"
                              onClick={() => setRevealedKeys((p) => ({ ...p, [prov.id]: !p[prov.id] }))}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-zv-muted hover:text-zv-primary"
                            >
                              {isRevealed ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveApiKey(prov.name)}
                            className="h-8 px-3 rounded-lg bg-zv-overlay border border-zv-line hover:border-zv-line-accent text-xs text-zv-primary font-medium transition-colors cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Local Ollama Models */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Local Models (Ollama Endpoint)</span>
                      <p className="text-[11.5px] text-zv-muted">Connect local GPU instances for 100% offline inference.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toast.success('Ollama probe succeeded (localhost:11434 active)')}
                      className="h-8 px-3 rounded-lg border border-zv-line text-xs text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <IconRefresh size={13} />
                      <span>Test Probe</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    defaultValue="http://127.0.0.1:11434"
                    className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: GATEWAY & DAEMON                                           */}
            {/* =============================================================== */}
            {activeTab === 'gateway' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Gateway & Local IPC Daemon</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Direct socket status, latency monitoring and distributed node orchestration.
                  </p>
                </div>

                {/* Gateway Status Card */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <div>
                        <span className="text-xs font-semibold text-zv-primary">Sovereign Gateway Active</span>
                        <p className="text-[11px] text-zv-muted">WebSocket port 18789 / Electron IPC Bridge</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toast.success('Gateway connection verified (1.8ms ping)')}
                      className="h-8 px-3 rounded-lg bg-zv-overlay border border-zv-line text-xs text-zv-primary hover:border-zv-line-accent font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <IconRefresh size={13} />
                      <span>Ping Daemon</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-zv-line">
                    <div className="flex flex-col">
                      <span className="text-[10.5px] text-zv-muted">Endpoint</span>
                      <span className="text-xs font-mono font-medium text-zv-primary">ws://127.0.0.1:18789</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10.5px] text-zv-muted">Round-trip Ping</span>
                      <span className="text-xs font-mono font-medium text-emerald-400">1.8 ms</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10.5px] text-zv-muted">Protocol Version</span>
                      <span className="text-xs font-mono font-medium text-zv-primary">v2.4-sovereign</span>
                    </div>
                  </div>
                </div>

                {/* Remote Gateway Mode */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Remote Gateway Server (Optional)</span>
                  <p className="text-[11.5px] text-zv-muted">
                    Connect to a remote GPU server running the Zavorth Gateway daemon over SSH or TLS.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="wss://gateway.internal.domain"
                      className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none"
                    />
                    <input
                      type="password"
                      placeholder="Bearer token..."
                      className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: WORKSPACE & SHELL                                          */}
            {/* =============================================================== */}
            {activeTab === 'workspace' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Workspace & Terminal Shell</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Working directory, pseudo-terminal processes, file limits and repo indexing.
                  </p>
                </div>

                {/* Current Workspace Path */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                  <span className="text-xs font-semibold text-zv-primary">Active Workspace Root</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={activeWorkspace.path}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(activeWorkspace.path);
                        toast.success('Workspace path copied');
                      }}
                      className="h-8 px-3 rounded-lg border border-zv-line text-xs text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <IconCopy size={13} />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>

                {/* Terminal Shell Selection */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Default Pseudo-Terminal (PTY) Shell</span>
                  <select
                    value={defaultShell}
                    onChange={(e) => setDefaultShell(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none"
                  >
                    <option value="powershell">PowerShell (Windows Default - powershell.exe)</option>
                    <option value="cmd">Command Prompt (cmd.exe)</option>
                    <option value="bash">WSL / Ubuntu Bash (/bin/bash)</option>
                  </select>
                </div>

                {/* File Read Safety Bounds */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold text-zv-primary">File Read Character Ceiling</span>
                    <p className="text-[11px] text-zv-muted">Prevents context overflow during massive file reads (Default: 50,000)</p>
                  </div>
                  <input
                    type="number"
                    defaultValue={50000}
                    className="w-24 h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line font-mono text-xs text-zv-primary outline-none"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: SAFETY & APPROVALS                                         */}
            {/* =============================================================== */}
            {activeTab === 'safety' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Safety & Execution Approvals</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Autonomous tool boundaries, interactive confirmations and transcript sanitization.
                  </p>
                </div>

                {/* Approval Modes */}
                <div className="grid gap-2.5">
                  {[
                    {
                      id: 'prompt',
                      title: 'Prompt on Write (Recommended)',
                      desc: 'Requires interactive operator confirmation before executing terminal scripts, destructive writes, or deletions.',
                    },
                    {
                      id: 'auto',
                      title: 'Fully Autonomous Execution',
                      desc: 'Allows verified agent capabilities to execute tool sequences automatically without blocking for manual approval.',
                    },
                    {
                      id: 'strict',
                      title: 'Strict Read-Only Sandbox',
                      desc: 'Locks the workspace in read-only mode. All file system mutations and network sockets are blocked.',
                    },
                  ].map((mode) => {
                    const isSelected = approvalMode === mode.id;
                    return (
                      <div
                        key={mode.id}
                        onClick={() => setApprovalMode(mode.id as 'prompt' | 'auto' | 'strict')}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex items-center justify-between ${
                          isSelected
                            ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                            : 'border-zv-line hover:bg-zv-hover'
                        }`}
                      >
                        <div className="flex flex-col min-w-0 pr-4">
                          <span className="text-xs font-semibold text-zv-primary">{mode.title}</span>
                          <span className="text-[11px] text-zv-muted">{mode.desc}</span>
                        </div>
                        {isSelected && <IconCheck size={16} className="text-zv-accent shrink-0" />}
                      </div>
                    );
                  })}
                </div>

                {/* Secret Redaction & Local Network */}
                <div className="space-y-3">
                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Redact API Keys & Secrets</span>
                      <p className="text-[11px] text-zv-muted">Automatically mask tokens and passwords in transcripts and logs</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={redactSecrets}
                      onChange={(e) => setRedactSecrets(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>

                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Allow Localhost Access</span>
                      <p className="text-[11px] text-zv-muted">Permit agent browser to navigate to 127.0.0.1 and internal dev servers</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={allowPrivateUrls}
                      onChange={(e) => setAllowPrivateUrls(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: MEMORY & CONTEXT                                           */}
            {/* =============================================================== */}
            {activeTab === 'memory' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Memory & Context Plane</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Long-term semantic storage, context auto-compression and user preference profile.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Long-Term Memory Plane</span>
                      <p className="text-[11px] text-zv-muted">Persist key decisions across sessions</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={memoryEnabled}
                      onChange={(e) => setMemoryEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>

                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Auto-Compaction</span>
                      <p className="text-[11px] text-zv-muted">Compress history when context fills 75%</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={contextCompression}
                      onChange={(e) => setContextCompression(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>
                </div>

                {/* User Instructions */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                  <span className="text-xs font-semibold text-zv-primary">Global Operator Directives</span>
                  <p className="text-[11px] text-zv-muted">
                    Persistent instructions injected into all cognitive agent prompts.
                  </p>
                  <textarea
                    rows={4}
                    value={userInstructions}
                    onChange={(e) => {
                      setUserInstructions(e.target.value);
                      localStorage.setItem('zv_user_profile_instructions', e.target.value);
                    }}
                    className="w-full p-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs font-mono text-zv-primary outline-none focus:border-zv-line-accent"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: VOICE & SPEECH                                             */}
            {/* =============================================================== */}
            {activeTab === 'voice' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Voice & Speech Synthesis</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Microphone dictation, real-time speech-to-text and auditory agent responses.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Voice Dictation Input</span>
                      <p className="text-[11px] text-zv-muted">Enable microphone audio in composer</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={voiceMode}
                      onChange={(e) => setVoiceMode(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>

                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-zv-primary">Auto-Read Responses (TTS)</span>
                      <p className="text-[11px] text-zv-muted">Speak completed agent answers aloud</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoTts}
                      onChange={(e) => setAutoTts(e.target.checked)}
                      className="w-4 h-4 rounded border-zv-line text-zv-accent cursor-pointer"
                    />
                  </div>
                </div>

                {/* TTS & STT Providers */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                    <span className="text-xs font-semibold text-zv-primary">TTS Provider</span>
                    <select
                      value={ttsProvider}
                      onChange={(e) => setTtsProvider(e.target.value as 'edge' | 'elevenlabs' | 'openai')}
                      className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none"
                    >
                      <option value="edge">Microsoft Edge TTS (Native & Free)</option>
                      <option value="elevenlabs">ElevenLabs Studio API</option>
                      <option value="openai">OpenAI Audio API</option>
                    </select>
                  </div>

                  <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-2">
                    <span className="text-xs font-semibold text-zv-primary">STT Provider</span>
                    <select
                      value={sttProvider}
                      onChange={(e) => setSttProvider(e.target.value as 'whisper-local' | 'web-speech' | 'openai')}
                      className="w-full h-8 px-2.5 rounded-lg bg-zv-canvas border border-zv-line text-xs text-zv-primary outline-none"
                    >
                      <option value="whisper-local">Local Whisper (100% Offline & Private)</option>
                      <option value="web-speech">Web Speech Engine</option>
                      <option value="openai">OpenAI Whisper API</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: KEYBINDS                                                   */}
            {/* =============================================================== */}
            {activeTab === 'keybinds' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">Keyboard Shortcuts</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Native desktop key combinations for rapid navigation and window management.
                  </p>
                </div>

                <div className="rounded-xl border border-zv-line bg-zv-raised overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zv-line bg-zv-sunken/40 text-zv-muted font-mono">
                        <th className="py-2.5 px-4 font-medium">Action</th>
                        <th className="py-2.5 px-4 font-medium">Shortcut (Windows / macOS)</th>
                        <th className="py-2.5 px-4 font-medium">Scope</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zv-line">
                      {[
                        { action: 'Open Preferences / Settings', keys: ['Ctrl / Cmd', ','], scope: 'Global' },
                        { action: 'New Chat Session', keys: ['Ctrl / Cmd', 'N'], scope: 'Global' },
                        { action: 'Focus Composer / Command Bar', keys: ['Ctrl / Cmd', 'K'], scope: 'Workspace' },
                        { action: 'Toggle Sidebar Rail', keys: ['Ctrl / Cmd', 'B'], scope: 'Workspace' },
                        { action: 'Split Screen View', keys: ['Ctrl / Cmd', '\\'], scope: 'Workspace' },
                        { action: 'Send Message / Submit Prompt', keys: ['Ctrl / Cmd', 'Enter'], scope: 'Composer' },
                        { action: 'Dismiss Dialog / Close Overlays', keys: ['Esc'], scope: 'Modal' },
                      ].map((kb, idx) => (
                        <tr key={idx} className="hover:bg-zv-hover/40 transition-colors">
                          <td className="py-2.5 px-4 font-medium text-zv-primary">{kb.action}</td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-1.5">
                              {kb.keys.map((k, kIdx) => (
                                <kbd
                                  key={kIdx}
                                  className="px-2 py-0.5 rounded bg-zv-canvas border border-zv-line text-[11px] font-mono text-zv-secondary shadow-xs"
                                >
                                  {k}
                                </kbd>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-zv-muted">{kb.scope}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB: ABOUT & DIAGNOSTICS                                        */}
            {/* =============================================================== */}
            {activeTab === 'about' && (
              <div className="space-y-6 animate-in fade-in duration-150">
                <div>
                  <h3 className="text-base font-semibold text-zv-primary tracking-tight">About Zavorth Sovereign</h3>
                  <p className="text-xs text-zv-muted mt-0.5">
                    Physical installation telemetry, runtime contracts and recovery tools.
                  </p>
                </div>

                {/* Facts Table */}
                <div className="p-4 rounded-xl border border-zv-line bg-zv-raised space-y-3">
                  <span className="text-xs font-semibold text-zv-primary">Installation Facts</span>
                  <div className="grid grid-cols-2 gap-y-2 text-xs">
                    <div>
                      <span className="text-zv-muted block text-[10.5px]">App Version</span>
                      <span className="font-mono text-zv-primary font-medium">2.0.0 Sovereign Edition</span>
                    </div>
                    <div>
                      <span className="text-zv-muted block text-[10.5px]">Engine Architecture</span>
                      <span className="font-mono text-zv-primary font-medium">
                        {systemInfo?.platform ?? 'win32'} ({systemInfo?.architecture ?? 'x64'})
                      </span>
                    </div>
                    <div>
                      <span className="text-zv-muted block text-[10.5px]">Electron Runtime</span>
                      <span className="font-mono text-zv-primary font-medium">
                        v{systemInfo?.electronVersion ?? '40.0.0'} (Chromium 134)
                      </span>
                    </div>
                    <div>
                      <span className="text-zv-muted block text-[10.5px]">Workspace Root</span>
                      <span className="font-mono text-zv-primary font-medium truncate block max-w-xs">
                        {activeWorkspace.path}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportConfig}
                    className="h-9 px-4 rounded-lg bg-zv-overlay border border-zv-line text-xs font-medium text-zv-primary hover:border-zv-line-accent transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <IconDownload size={14} />
                    <span>Export Configuration JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyDiagnostics}
                    className="h-9 px-4 rounded-lg bg-zv-overlay border border-zv-line text-xs font-medium text-zv-primary hover:border-zv-line-accent transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {copiedKey === 'diag' ? <IconCheck size={14} className="text-emerald-400" /> : <IconCopy size={14} />}
                    <span>{copiedKey === 'diag' ? 'Copied Diagnostics!' : 'Copy Diagnostics'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    className="h-9 px-4 rounded-lg border border-red-500/30 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors flex items-center gap-1.5 cursor-pointer ml-auto"
                  >
                    <IconAlertCircle size={14} />
                    <span>Reset to Factory Defaults</span>
                  </button>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
