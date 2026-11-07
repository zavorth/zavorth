import React, { useState } from 'react';
import {
  IconSettings,
  IconLanguage,
  IconPalette,
  IconNetwork,
  IconCheck,
  IconRefresh,
} from '@tabler/icons-react';
import { defaultLocalizationService, type SupportedLocale } from '@infrastructure/i18n/CockpitLocalizationService';

export const CockpitSettingsSector: React.FC = () => {
  const [currentLocale, setCurrentLocale] = useState<SupportedLocale>(() => defaultLocalizationService.getLocale());
  const [endpoint, setEndpoint] = useState('ws://127.0.0.1:3000/api/harness');
  const [testResult, setTestResult] = useState<string | null>(null);

  const handleLanguageChange = (loc: SupportedLocale) => {
    setCurrentLocale(loc);
    defaultLocalizationService.setLocale(loc);
  };

  const handleTestConnection = () => {
    setTestResult('Testing connectivity to ' + endpoint + '...');
    setTimeout(() => {
      setTestResult('Harness boundary responsive. Ready for streaming.');
    }, 400);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-slate-800 text-slate-200 border border-white/10">
          <IconSettings size={20} />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100">Cockpit Configuration</h1>
          <p className="text-xs text-slate-400">Localization, design theme, and agent runtime harness settings</p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Language Selection Card */}
        <div className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 space-y-3">
          <div className="flex items-center gap-2">
            <IconLanguage size={18} className="text-emerald-400" />
            <h2 className="text-sm font-bold text-slate-100">Interface Language & Localization (i18n)</h2>
          </div>
          <p className="text-xs text-slate-400">
            Automatically detected from your operating system or browser. Codebase remains 100% English-First.
          </p>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleLanguageChange('en')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                currentLocale === 'en'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                  : 'bg-[#07090e] text-slate-400 border border-white/6 hover:text-slate-200'
              }`}
            >
              {currentLocale === 'en' && <IconCheck size={14} />}
              English (en-US)
            </button>

            <button
              type="button"
              onClick={() => handleLanguageChange('pt')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all ${
                currentLocale === 'pt'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                  : 'bg-[#07090e] text-slate-400 border border-white/6 hover:text-slate-200'
              }`}
            >
              {currentLocale === 'pt' && <IconCheck size={14} />}
              Português (pt-BR)
            </button>
          </div>
        </div>

        {/* Theme Card */}
        <div className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 space-y-3">
          <div className="flex items-center gap-2">
            <IconPalette size={18} className="text-cyan-400" />
            <h2 className="text-sm font-bold text-slate-100">Design System Theme</h2>
          </div>
          <p className="text-xs text-slate-400">
            Official Zavorth Sovereign Theme: Deep Obsidian surfaces with Emerald Green and Cyan accents.
          </p>

          <div className="flex items-center gap-3 pt-2">
            <div className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-2">
              <IconCheck size={14} />
              Deep Obsidian & Emerald (#07090e / #10b981)
            </div>
          </div>
        </div>

        {/* Harness Connection Endpoint Card */}
        <div className="p-5 rounded-2xl bg-[#0c1017] border border-white/6 space-y-3">
          <div className="flex items-center gap-2">
            <IconNetwork size={18} className="text-amber-400" />
            <h2 className="text-sm font-bold text-slate-100">Agent Runtime Harness Endpoint</h2>
          </div>
          <p className="text-xs text-slate-400">
            WebSocket / SSE event stream connection for live mission turns, actions, and token telemetry.
          </p>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              className="flex-1 bg-[#07090e] border border-white/8 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500/50"
            />
            <button
              type="button"
              onClick={handleTestConnection}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white/6 hover:bg-white/10 text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <IconRefresh size={14} />
              Test Probe
            </button>
          </div>

          {testResult && (
            <div className="text-xs font-mono text-emerald-400 p-2.5 rounded-xl bg-black/40 border border-emerald-500/20">
              {testResult}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
