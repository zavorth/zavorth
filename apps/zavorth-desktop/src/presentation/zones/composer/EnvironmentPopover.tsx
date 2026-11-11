import React, { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconSearch,
  IconDeviceDesktop,
  IconUser,
  IconCloud,
  IconCheck,
  IconPlus,
} from '@tabler/icons-react';

export interface EnvironmentPopoverProps {
  readonly currentEnv: string;
  readonly onSelectEnv: (env: string) => void;
  readonly onClose: () => void;
}

export const EnvironmentPopover: React.FC<EnvironmentPopoverProps> = ({
  currentEnv,
  onSelectEnv,
  onClose,
}) => {
  const t = useTranslator();
  const [search, setSearch] = useState('');

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[320px] bg-zv-raised border border-zv-line rounded-2xl shadow-zv-xl p-2 z-50 flex flex-col gap-1 text-[12.5px] text-zv-primary select-none">
      {/* Search Bar */}
      <div className="h-8 px-2.5 rounded-lg bg-zv-raised border border-zv-line flex items-center gap-2 mb-1">
        <IconSearch size={13} className="text-zv-muted" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('composer.environment.search')}
          className="bg-transparent border-0 outline-none text-[12px] text-zv-primary placeholder-zv-muted w-full"
          autoFocus
        />
      </div>

      {/* Starred Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-zv-muted uppercase tracking-wider">
        {t('composer.environment.starred')}</div>
      <button
        onClick={() => {
          onSelectEnv('This computer');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconDeviceDesktop size={14} className="text-zv-secondary" />
          <span>{t('common.thisComputer')}</span>
        </div>
        {currentEnv === 'This computer' && (
          <IconCheck size={14} className="text-zv-accent" />
        )}
      </button>

      {/* Local Section */}
      <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold text-zv-muted uppercase tracking-wider border-t border-zv-line mt-1">
        {t('common.local')}</div>
      <button
        onClick={() => {
          onSelectEnv('programeai');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconUser size={14} className="text-zv-secondary" />
          <span>programeai</span>
        </div>
        {currentEnv === 'programeai' && (
          <IconCheck size={14} className="text-zv-accent" />
        )}
      </button>

      <button
        onClick={() => {
          onSelectEnv('quantbrasil');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconUser size={14} className="text-zv-secondary" />
          <span>quantbrasil</span>
        </div>
        {currentEnv === 'quantbrasil' && (
          <IconCheck size={14} className="text-zv-accent" />
        )}
      </button>

      {/* Cloud Section */}
      <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold text-zv-muted uppercase tracking-wider border-t border-zv-line mt-1">
        {t('common.cloud')}</div>
      <button
        onClick={() => {
          onSelectEnv('Auto');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex flex-col text-left">
          <span className="text-zv-primary">{t('common.auto')}</span>
          <span className="text-[10.5px] text-zv-muted">{t('composer.environment.willUseDefault')}</span>
        </div>
      </button>

      <button
        onClick={() => {
          onSelectEnv('Default');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconCloud size={14} className="text-zv-secondary" />
          <span>{t('common.default')}</span>
        </div>
      </button>

      <button
        onClick={() => {
          onSelectEnv('bambu-printer-mcp');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-zv-primary">
          <IconCloud size={14} className="text-zv-secondary" />
          <span>bambu-printer-mcp</span>
        </div>
      </button>

      {/* Footer: + New Environment */}
      <div className="pt-1 border-t border-zv-line mt-1">
        <button className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors text-left">
          <IconPlus size={14} />
          <span>{t('composer.environment.new')}</span>
        </button>
      </div>
    </div>
  );
};
