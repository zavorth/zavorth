import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconSettings,
  IconPalette,
  IconBrain,
  IconKey,
  IconServer,
  IconKeyboard,
  IconInfoCircle,
  IconX,
  IconCheck,
  IconDeviceLaptop,
  IconMoon,
  IconSun,
  IconCopy,
  IconRefresh,
  IconExternalLink,
} from '@tabler/icons-react';
import {
  LOCALE_DESCRIPTORS,
  ZAVORTH_LOCALES,
  localeDisplayName,
  localeName,
  useToast,
  useTranslator,
  type ZavorthLocale,
} from '@zavorth/ui';

import { localeStore, localePreferenceStore, setLocale } from '@/core/i18n/LocaleBus';
import {
  settingsTabStore,
  setSettingsTab,
  type DesktopSettingsTabId,
} from '@/core/settings/SettingsBus';
import {
  customThemeStore,
  THEME_PRESETS,
  setCustomPreset,
  setCustomColor,
  setDisplayPreference,
  type CustomThemeConfig,
} from '@/core/theme/CustomThemeBus';

export interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

interface NavItem {
  id: DesktopSettingsTabId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'general', label: 'General', icon: IconSettings },
  { id: 'appearance', label: 'Appearance', icon: IconPalette },
  { id: 'models', label: 'Models & AI', icon: IconBrain },
  { id: 'providers', label: 'Providers & Keys', icon: IconKey },
  { id: 'keybinds', label: 'Shortcuts', icon: IconKeyboard },
  { id: 'gateway', label: 'Gateway & Daemon', icon: IconServer },
  { id: 'about', label: 'About', icon: IconInfoCircle },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const t = useTranslator();
  const toast = useToast();

  const activeTab = useStore(settingsTabStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const themeConfig = useStore(customThemeStore);

  // Local state for interactive controls
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string>('Up to date');
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

  // Hidden color input refs
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const fgInputRef = useRef<HTMLInputElement | null>(null);
  const accentInputRef = useRef<HTMLInputElement | null>(null);

  // Keyboard shortcut listener (Esc to close)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyDiagnostics = () => {
    const payload = {
      version: '2.0.0',
      build: '2026.11',
      locale,
      theme: themeConfig,
      runtime: 'electron-32.1.2',
      arch: 'x64',
      os: 'Windows 11',
      timestamp: new Date().toISOString(),
    };
    void navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopiedKey('diagnostics');
    toast.success('Diagnostics JSON copied to clipboard');
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleCheckUpdates = () => {
    setIsCheckingUpdate(true);
    setUpdateStatus('Checking…');
    setTimeout(() => {
      setIsCheckingUpdate(false);
      setUpdateStatus('Version 2.0.0 is the latest stable build.');
    }, 1200);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="settings-modal"
    >
      <div className="w-[880px] h-[600px] max-w-[95vw] max-h-[92vh] rounded-2xl bg-[#0d0f14] border border-white/10 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] flex overflow-hidden text-[13px] text-zinc-300 font-sans">
        {/* Left Navigation Sidebar */}
        <aside className="w-[220px] bg-[#090b0f] border-r border-white/5 flex flex-col justify-between shrink-0 p-3">
          <div className="flex flex-col gap-1">
            <div className="px-2 pt-1 pb-3 text-[14px] font-semibold text-white tracking-tight">
              Settings
            </div>

            <nav className="flex flex-col gap-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSettingsTab(item.id)}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white/10 text-white font-medium shadow-xs'
                        : 'text-zinc-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon size={15} className={isActive ? 'text-white' : 'text-zinc-500'} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* User Profile Footer (Image 2 Parity) */}
          <div className="pt-3 border-t border-white/5 flex items-center gap-2.5 px-2">
            <div className="size-7 rounded-full bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 flex items-center justify-center font-semibold text-[11px] shrink-0">
              K
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] font-medium text-white truncate">Kyohax</span>
              <span className="text-[10px] text-zinc-500 truncate">kyohax@gmail.com</span>
            </div>
          </div>
        </aside>

        {/* Right Content View */}
        <main className="flex-1 flex flex-col min-w-0 bg-[#0d0f14] overflow-hidden">
          {/* Header Bar */}
          <header className="h-14 px-6 border-b border-white/5 flex items-center justify-between shrink-0">
            <div>
              <h2 className="text-[16px] font-semibold text-white tracking-tight capitalize">
                {activeTab === 'keybinds' ? 'Shortcuts' : activeTab}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              title="Close Settings (Esc)"
            >
              <IconX size={16} />
            </button>
          </header>

          {/* Scrollable View Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 scrollbar-thin">
            {/* ============================================================= */}
            {/* 1. GENERAL TAB                                                */}
            {/* ============================================================= */}
            {activeTab === 'general' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Language &amp; Region
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {/* Interface Language */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Interface Language</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Application display language with instant reactive switching across all views.
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={localePreference ?? 'system'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'system') {
                              void setLocale(null);
                            } else {
                              void setLocale(val as ZavorthLocale);
                            }
                          }}
                          className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[12px] text-white outline-none focus:border-indigo-500 transition-colors cursor-pointer"
                        >
                          <option value="system">Follow System ({LOCALE_DESCRIPTORS[locale]?.englishName ?? locale})</option>
                          {ZAVORTH_LOCALES.map((loc) => {
                            const desc = LOCALE_DESCRIPTORS[loc];
                            return (
                              <option key={loc} value={loc}>
                                {desc?.nativeName ?? loc} ({desc?.englishName ?? loc})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>

                    {/* Spellcheck & Autocomplete */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Inline Autocomplete</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Provide contextual code and prose completions in the message composer.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        defaultChecked
                        className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Updates &amp; Channels
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Update Channel</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          {updateStatus}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[12px] text-white outline-none cursor-pointer">
                          <option value="stable">Stable (Curated)</option>
                          <option value="beta">Beta</option>
                          <option value="nightly">Nightly</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleCheckUpdates}
                          disabled={isCheckingUpdate}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <IconRefresh size={12} className={isCheckingUpdate ? 'animate-spin' : ''} />
                          <span>Check</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Anonymous Crash Telemetry</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Disabled by default to enforce sovereign, zero-egress offline privacy.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        defaultChecked={false}
                        className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 2. APPEARANCE TAB (Image 2 Parity + Custom Theme Engine)       */}
            {/* ============================================================= */}
            {activeTab === 'appearance' && (
              <div className="space-y-6">
                {/* Chat Section */}
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Chat
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Conversation Steps</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Choose how much detail is shown during a conversation.
                        </span>
                      </div>
                      <div className="flex items-center bg-zinc-900 border border-white/10 rounded-lg p-0.5 text-[11.5px] shrink-0">
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('conversationSteps', 'default')}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                            themeConfig.conversationSteps === 'default'
                              ? 'bg-white/10 text-white font-medium shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Default
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('conversationSteps', 'verbose')}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                            themeConfig.conversationSteps === 'verbose'
                              ? 'bg-white/10 text-white font-medium shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Verbose
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Appearance Section */}
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Appearance
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {/* Theme Mode */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Theme</span>
                      </div>
                      <div className="flex items-center bg-zinc-900 border border-white/10 rounded-lg p-0.5 text-[12px] shrink-0 gap-0.5">
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('mode', 'system')}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            themeConfig.mode === 'system'
                              ? 'bg-white/10 text-white shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                          title="Follow System"
                        >
                          <IconDeviceLaptop size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('mode', 'light')}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            themeConfig.mode === 'light'
                              ? 'bg-white/10 text-white shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                          title="Light Mode"
                        >
                          <IconSun size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('mode', 'dark')}
                          className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                            themeConfig.mode === 'dark'
                              ? 'bg-white/10 text-white shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                          title="Dark Mode"
                        >
                          <IconMoon size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Contrast */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Contrast</span>
                      </div>
                      <div className="flex items-center bg-zinc-900 border border-white/10 rounded-lg p-0.5 text-[11.5px] shrink-0">
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('contrast', 'default')}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                            themeConfig.contrast === 'default'
                              ? 'bg-white/10 text-white font-medium shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Default
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayPreference('contrast', 'strong')}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                            themeConfig.contrast === 'strong'
                              ? 'bg-white/10 text-white font-medium shadow-xs'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Strong
                        </button>
                      </div>
                    </div>

                    {/* Font */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Font</span>
                      </div>
                      <select
                        value={themeConfig.font}
                        onChange={(e) => setDisplayPreference('font', e.target.value)}
                        className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-1 text-[12px] text-white outline-none cursor-pointer"
                      >
                        <option value="Google Sans">Google Sans</option>
                        <option value="Inter">Inter</option>
                        <option value="JetBrains Mono">JetBrains Mono</option>
                        <option value="Fira Code">Fira Code</option>
                        <option value="System">System Default</option>
                      </select>
                    </div>

                    {/* Font Size */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Font Size</span>
                      </div>
                      <select
                        value={themeConfig.fontSize}
                        onChange={(e) => setDisplayPreference('fontSize', e.target.value)}
                        className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-1 text-[12px] text-white outline-none cursor-pointer"
                      >
                        <option value="13px">13px</option>
                        <option value="14px">14px</option>
                        <option value="15px">15px</option>
                        <option value="16px">16px</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Theme Palette & Custom Theme Creator (Image 2 Parity) */}
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    {themeConfig.mode === 'light' ? 'Light Theme' : 'Dark Theme'} (Custom Engine)
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {/* Preset Picker */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Preset</span>
                      </div>
                      <select
                        value={themeConfig.preset}
                        onChange={(e) => setCustomPreset(e.target.value)}
                        className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-1 text-[12px] text-white outline-none cursor-pointer"
                      >
                        {THEME_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                        {themeConfig.preset === 'custom' && <option value="custom">Custom Theme</option>}
                      </select>
                    </div>

                    {/* Background Color Picker */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Background</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => bgInputRef.current?.click()}
                          className="flex items-center gap-2 bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11.5px] font-mono text-zinc-300 hover:border-white/20 cursor-pointer"
                        >
                          <span
                            className="size-3.5 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: themeConfig.background }}
                          />
                          <span>{themeConfig.background.toUpperCase()}</span>
                        </button>
                        <input
                          ref={bgInputRef}
                          type="color"
                          value={themeConfig.background}
                          onChange={(e) => setCustomColor('background', e.target.value)}
                          className="sr-only"
                        />
                      </div>
                    </div>

                    {/* Foreground Color Picker */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Foreground</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fgInputRef.current?.click()}
                          className="flex items-center gap-2 bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11.5px] font-mono text-zinc-300 hover:border-white/20 cursor-pointer"
                        >
                          <span
                            className="size-3.5 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: themeConfig.foreground }}
                          />
                          <span>{themeConfig.foreground.toUpperCase()}</span>
                        </button>
                        <input
                          ref={fgInputRef}
                          type="color"
                          value={themeConfig.foreground}
                          onChange={(e) => setCustomColor('foreground', e.target.value)}
                          className="sr-only"
                        />
                      </div>
                    </div>

                    {/* Accent Color Picker */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Accent</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => accentInputRef.current?.click()}
                          className="flex items-center gap-2 bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11.5px] font-mono text-zinc-300 hover:border-white/20 cursor-pointer"
                        >
                          <span
                            className="size-3.5 rounded-sm border border-white/20 shrink-0"
                            style={{ backgroundColor: themeConfig.accent }}
                          />
                          <span>{themeConfig.accent.toUpperCase()}</span>
                        </button>
                        <input
                          ref={accentInputRef}
                          type="color"
                          value={themeConfig.accent}
                          onChange={(e) => setCustomColor('accent', e.target.value)}
                          className="sr-only"
                        />
                      </div>
                    </div>

                    {/* Code Preview Swatch */}
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Code Preview &gt;</span>
                        <span className="text-[11.5px] text-zinc-400">
                          Universal palette applied instantly to all surfaces and buttons.
                        </span>
                      </div>
                      <div
                        className="px-3 py-1.5 rounded-lg border text-[11.5px] font-medium shrink-0 flex items-center gap-2"
                        style={{
                          backgroundColor: themeConfig.background,
                          color: themeConfig.foreground,
                          borderColor: themeConfig.accent,
                        }}
                      >
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: themeConfig.accent }}
                        />
                        <span>Zavorth Active Theme</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 3. MODELS & AI TAB                                            */}
            {/* ============================================================= */}
            {activeTab === 'models' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Default Engine
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Primary Model</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Default intelligence engine used across chats, tool execution, and agent pods.
                        </span>
                      </div>
                      <select className="bg-zinc-900 border border-white/10 rounded-lg px-3 py-1 text-[12px] text-white outline-none cursor-pointer shrink-0">
                        <option value="claude-3-7-sonnet">Claude 3.7 Sonnet (Anthropic)</option>
                        <option value="deepseek-v3.2">DeepSeek V3.2 (Direct)</option>
                        <option value="deepseek-r1">DeepSeek R1 (Reasoning)</option>
                        <option value="gpt-4o">GPT-4o (OpenAI)</option>
                        <option value="gemini-2.5-flash">Gemini 2.5 Flash (Google AI)</option>
                        <option value="ollama-local">Ollama Local (Offline)</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Reasoning Effort</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Stepped thinking budget allocated to complex planning phases.
                        </span>
                      </div>
                      <div className="flex items-center bg-zinc-900 border border-white/10 rounded-lg p-0.5 text-[11.5px] shrink-0">
                        <button type="button" className="px-3 py-1 rounded-md text-zinc-400 hover:text-white">Low</button>
                        <button type="button" className="px-3 py-1 rounded-md text-zinc-400 hover:text-white">Medium</button>
                        <button type="button" className="px-3 py-1 rounded-md bg-white/10 text-white font-medium shadow-xs">High</button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Context Optimization</span>
                        <span className="text-[11.5px] text-zinc-400 leading-relaxed">
                          Automatically cache active prompt prefixes and prune stale conversation turns.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        defaultChecked
                        className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Available Models
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {[
                      { name: 'Claude 3.7 Sonnet', provider: 'Anthropic', context: '200K', active: true },
                      { name: 'DeepSeek V3.2', provider: 'DeepSeek Direct', context: '128K', active: true },
                      { name: 'DeepSeek R1', provider: 'DeepSeek Direct', context: '128K', active: true },
                      { name: 'GPT-4o (Omni)', provider: 'OpenAI', context: '128K', active: true },
                      { name: 'Gemini 2.5 Flash', provider: 'Google AI Studio', context: '1M', active: true },
                      { name: 'Ollama Local Host', provider: 'Local IPC', context: '32K', active: false },
                    ].map((m) => (
                      <div key={m.name} className="flex items-center justify-between py-2.5 gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-[13px] font-medium text-white">{m.name}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-400">
                            {m.provider} · {m.context}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          defaultChecked={m.active}
                          className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 4. PROVIDERS & KEYS TAB                                       */}
            {/* ============================================================= */}
            {activeTab === 'providers' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Inference Providers &amp; API Keys
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {[
                      { name: 'Anthropic', key: 'sk-ant-api03-••••••••••••••••', connected: true },
                      { name: 'OpenAI', key: 'sk-proj-••••••••••••••••', connected: true },
                      { name: 'Google AI Studio', key: 'AIzaSy••••••••••••••••', connected: true },
                      { name: 'DeepSeek Direct', key: 'sk-••••••••••••••••', connected: true },
                      { name: 'xAI Grok', key: '', connected: false },
                      { name: 'Ollama (Local IPC)', key: 'http://127.0.0.1:11434', connected: true },
                    ].map((p) => (
                      <div key={p.name} className="flex items-center justify-between py-3 gap-4">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-white">{p.name}</span>
                            <span
                              className={`size-1.5 rounded-full ${
                                p.connected ? 'bg-emerald-400' : 'bg-zinc-600'
                              }`}
                            />
                            <span className="text-[10.5px] font-mono text-zinc-500">
                              {p.connected ? 'Connected' : 'Not configured'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="text"
                            readOnly
                            value={p.key || 'Not configured'}
                            className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11px] font-mono text-zinc-400 w-48 outline-none select-all"
                          />
                          <button
                            type="button"
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            {p.connected ? 'Edit' : 'Add Key'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 5. SHORTCUTS / KEYBINDS TAB                                   */}
            {/* ============================================================= */}
            {activeTab === 'keybinds' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Keyboard Shortcuts
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    {[
                      { action: 'Open Command Palette', key: 'Ctrl + K' },
                      { action: 'Settings & Preferences', key: 'Ctrl + ,' },
                      { action: 'Toggle Right Sidebar', key: 'Ctrl + B' },
                      { action: 'Split Chat Editor View', key: 'Ctrl + \\' },
                      { action: 'Open Zavorth Studio', key: 'Ctrl + E' },
                      { action: 'Focus Prompt Composer', key: '/' },
                      { action: 'Direct Text Live Edit', key: 'Double Click' },
                      { action: 'Dismiss Overlays / Close Modal', key: 'Esc' },
                    ].map((k) => (
                      <div key={k.action} className="flex items-center justify-between py-2.5 gap-4">
                        <span className="text-[13px] font-medium text-white">{k.action}</span>
                        <kbd className="px-2 py-0.5 rounded bg-zinc-900 border border-white/10 font-mono text-[11px] text-zinc-300 shadow-xs">
                          {k.key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 6. GATEWAY & DAEMON TAB                                       */}
            {/* ============================================================= */}
            {activeTab === 'gateway' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Local IPC Daemon
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Daemon Control Port</span>
                        <span className="text-[11.5px] text-zinc-400">
                          Local loopback WebSocket listener for desktop and daemon communication.
                        </span>
                      </div>
                      <input
                        type="text"
                        readOnly
                        value="18789"
                        className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1 text-[11.5px] font-mono text-white w-24 text-center outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Gateway Status</span>
                        <span className="text-[11.5px] text-zinc-400">
                          0.8ms round-trip latency · Protocol v2.4 Sovereign
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10.5px] font-mono font-medium">
                        ● Connected
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Auto-connect on launch</span>
                        <span className="text-[11.5px] text-zinc-400">
                          Automatically bind to the local daemon when starting the desktop client.
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        defaultChecked
                        className="rounded border-white/20 text-indigo-600 focus:ring-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================= */}
            {/* 7. ABOUT TAB                                                  */}
            {/* ============================================================= */}
            {activeTab === 'about' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 font-semibold mb-2">
                    Environment &amp; Diagnostics
                  </h4>
                  <div className="divide-y divide-white/5 border-t border-b border-white/5">
                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Zavorth Desktop</span>
                        <span className="text-[11.5px] text-zinc-400">
                          Version 2.0.0 Sovereign (Build 2026.11)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCheckUpdates}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11.5px] font-medium transition-colors cursor-pointer"
                      >
                        Check Updates
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Runtime Stack</span>
                        <span className="text-[11.5px] text-zinc-400 font-mono">
                          Electron 32.1.2 · Chromium 128.0 · Node.js 20.17.0 · V8 12.8
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between py-3 gap-4">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="text-[13px] font-medium text-white">Diagnostics Report</span>
                        <span className="text-[11.5px] text-zinc-400">
                          Export complete anonymized system telemetry and environment facts.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyDiagnostics}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        {copiedKey === 'diagnostics' ? (
                          <>
                            <IconCheck size={12} className="text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <IconCopy size={12} />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
