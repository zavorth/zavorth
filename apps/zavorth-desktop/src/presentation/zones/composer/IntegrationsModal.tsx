import React, { useState, useMemo } from 'react';
import { IconSearch, IconX, IconPlus, IconCheck, IconExternalLink } from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $providersList,
  toggleProvider,
  type ModelOption,
} from '../../../core/providers/ProvidersBus';
import { openSettings } from '@/core/settings/SettingsBus';

export interface IntegrationsModalProps {
  readonly onClose: () => void;
  readonly onOpenManageModels?: () => void;
}

interface PopularProviderOption {
  readonly id: string;
  readonly name: string;
  readonly iconLetter: string;
  readonly defaultType: string;
}

const POPULAR_PROVIDERS: readonly PopularProviderOption[] = [
  { id: 'anthropic', name: 'Anthropic', iconLetter: 'A', defaultType: 'anthropic' },
  { id: 'openai', name: 'OpenAI', iconLetter: 'O', defaultType: 'openai' },
  { id: 'deepseek', name: 'DeepSeek', iconLetter: 'D', defaultType: 'openai' },
  { id: 'google', name: 'Google AI (Gemini)', iconLetter: 'G', defaultType: 'google' },
  { id: 'groq', name: 'Groq', iconLetter: 'Q', defaultType: 'openai' },
  { id: 'ollama', name: 'Ollama (Local)', iconLetter: 'L', defaultType: 'ollama' },
  { id: 'openrouter', name: 'OpenRouter', iconLetter: 'R', defaultType: 'openai' },
  { id: 'mistral', name: 'Mistral', iconLetter: 'M', defaultType: 'openai' },
  { id: 'together', name: 'Together AI', iconLetter: 'T', defaultType: 'openai' },
  { id: 'github', name: 'GitHub Models', iconLetter: 'H', defaultType: 'openai' },
];

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ onClose, onOpenManageModels }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [searchQuery, setSearchQuery] = useState('');

  const connectedProviders = useMemo(() => {
    return providers.filter((p) => p.enabled && !ALIAS_SUPPRESSION[p.id]);
  }, [providers]);

  const filteredConnected = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return connectedProviders;
    return connectedProviders.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [searchQuery, connectedProviders]);

  const filteredPopular = useMemo(() => {
    const connectedIds = new Set(connectedProviders.map((p) => p.id));
    const notConnected = POPULAR_PROVIDERS.filter((p) => !connectedIds.has(p.id));
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notConnected;
    return notConnected.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [searchQuery, connectedProviders]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrations-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-md animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[480px] max-w-[calc(100vw-32px)] max-h-[520px] bg-[#141416] border border-white/[0.08] rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-2 border-b border-white/[0.06]">
          <div className="flex flex-col">
            <h2 id="integrations-title" className="text-[14px] font-semibold text-zv-primary tracking-tight">
              {t('dialog.integrations.title')}
            </h2>
            <p className="text-[11px] text-zv-muted mt-0.5">
              {t('dialog.integrations.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Search input */}
        <div className="px-5 py-2.5 border-b border-white/[0.06] flex items-center gap-2">
          <IconSearch size={13} className="text-zv-muted shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dialog.integrations.search')}
            className="w-full bg-transparent border-none text-[12px] text-zv-primary placeholder-zv-muted/70 outline-none"
            autoFocus
          />
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-2 flex flex-col gap-3">
          {/* Connected section */}
          {filteredConnected.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="px-2 py-0.5 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                {t('dialog.integrations.connected')}
              </div>
              {filteredConnected.map((provider) => (
                <div
                  key={provider.id}
                  onClick={() => {
                    onClose();
                    openSettings('providers');
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-5 rounded-md bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[10px] font-semibold text-zv-primary shrink-0">
                      {provider.name.charAt(0)}
                    </div>
                    <span className="font-medium text-zv-primary truncate text-[12px]">{provider.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-zv-secondary border border-white/[0.06]">
                      {provider.type === 'ollama' ? t('dialog.integrations.local') : t('dialog.integrations.apiKey')}
                    </span>
                    <IconExternalLink size={12} className="text-zv-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Popular section */}
          {filteredPopular.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="px-2 py-0.5 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                {t('dialog.integrations.popular')}
              </div>
              {filteredPopular.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    toggleProvider(item.id, true);
                    onClose();
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-5 rounded-md bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-[10px] font-semibold text-zv-muted shrink-0">
                      {item.iconLetter}
                    </div>
                    <span className="font-normal text-zv-secondary truncate text-[12px]">{item.name}</span>
                  </div>
                  <button
                    type="button"
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors"
                  >
                    <IconPlus size={11} />
                    <span>{t('action.add')}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Custom Provider Button */}
          <div className="pt-1 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                onClose();
                openSettings('providers');
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-zv-secondary hover:text-zv-primary hover:bg-white/[0.04] transition-colors cursor-pointer text-[11.5px]"
            >
              <IconPlus size={12} />
              <span>{t('dialog.integrations.custom')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
