import React, { useEffect, useState } from 'react';
import { useTranslator, type MarketplaceItem } from '@zavorth/ui';
import { IconPlug, IconSettings, IconPlus } from '@tabler/icons-react';
import { desktopMarketplaceOperations } from '../../../core/marketplace/MarketplaceBus';

export interface ConnectorItem {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'needs-auth' | 'connecting' | 'failed' | 'disabled';
  readonly detail?: string;
  readonly enabledInSession: boolean;
  readonly item: MarketplaceItem;
}

export interface ConnectorsPopoverProps {
  readonly onClose: () => void;
  readonly onOpenSettings?: () => void;
}

export const ConnectorsPopover: React.FC<ConnectorsPopoverProps> = ({ onClose, onOpenSettings }) => {
  const t = useTranslator();
  const [connectors, setConnectors] = useState<readonly ConnectorItem[]>([]);

  useEffect(() => {
    let active = true;
    void desktopMarketplaceOperations.listPlugins().then((plugins) => {
      if (!active) return;
      setConnectors(
        plugins.map((plugin) => ({
          id: plugin.id,
          name: plugin.name,
          status: plugin.installed ? 'connected' : 'disabled',
          detail: plugin.description,
          enabledInSession: Boolean(plugin.installed),
          item: plugin,
        })),
      );
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleConnector = (id: string) => {
    const target = connectors.find((c) => c.id === id);
    if (!target) return;
    const nextEnabled = !target.enabledInSession;
    setConnectors((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, enabledInSession: nextEnabled, status: nextEnabled ? 'connected' : 'disabled' }
          : c,
      ),
    );
    void desktopMarketplaceOperations.togglePluginInstall(target.item, nextEnabled).catch((err: unknown) => {
      console.warn('[ConnectorsPopover] Failed to toggle plugin:', id, err);
    });
  };

  const getStatusPresentation = (c: ConnectorItem) => {
    if (!c.enabledInSession) {
      return {
        dotClass: 'bg-zv-overlay',
        text: 'Off in this session',
      };
    }
    if (c.status === 'connected') {
      return {
        dotClass: 'bg-zv-success-solid shadow-[0_0_6px_var(--zv-alias-glow-success-strong)]',
        text: 'Connected',
      };
    }
    if (c.status === 'needs-auth') {
      return {
        dotClass: 'bg-zv-warning-solid shadow-[0_0_6px_var(--zv-alias-glow-warning)]',
        text: c.detail ?? 'Needs sign-in',
      };
    }
    return {
      dotClass: 'bg-zv-danger-solid',
      text: 'Not connected',
    };
  };

  const activeCount = connectors.filter((c) => c.enabledInSession).length;

  return (
    <div
      role="dialog"
      aria-label={t('composer.connectors.title')}
      className="absolute bottom-full left-0 mb-2 w-[310px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-zv-line">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
          <IconPlug size={12} className="text-zv-secondary" />
          <span>{t('composer.commandMenu.connectors')}</span>
        </div>
        <span className="text-[10px] text-zv-muted font-mono">
          {activeCount}/{connectors.length} {t('common.active')}
        </span>
      </div>

      <div className="flex flex-col gap-0.5 pt-1 max-h-[260px] overflow-y-auto custom-scrollbar">
        {connectors.map((c) => {
          const status = getStatusPresentation(c);

          return (
            <div
              key={c.id}
              className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-zv-hover transition-colors"
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-[12.5px] text-zv-primary tracking-tight truncate">
                  {c.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
                  <span className="text-[10.5px] text-zv-muted truncate font-normal">
                    {status.text}
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={c.enabledInSession}
                onClick={() => toggleConnector(c.id)}
                className={`w-8 h-4.5 rounded-full transition-colors duration-150 relative cursor-pointer shrink-0 border ${
                  c.enabledInSession
                    ? 'bg-zv-accent-solid border-zv-line-accent'
                    : 'bg-zv-raised border-zv-line-strong'
                }`}
                title={`Toggle ${c.name} for this session`}
              >
                <div
                  className={`w-3.5 h-3.5 rounded-full bg-zv-inverse-surface shadow-zv-sm transition-transform duration-150 absolute top-[1px] ${
                    c.enabledInSession ? 'translate-x-[15px]' : 'translate-x-[1px]'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      <div className="border-t border-zv-line pt-1.5 px-2 pb-0.5 mt-0.5 flex items-center justify-between text-[11px] text-zv-muted">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings?.();
          }}
          className="flex items-center gap-1 text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
        >
          <IconSettings size={11} />
          <span>{t('composer.connectors.manage')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings?.();
          }}
          className="flex items-center gap-0.5 text-zv-accent hover:text-zv-accent transition-colors cursor-pointer font-medium"
        >
          <IconPlus size={11} />
          <span>{t('composer.connectors.addMcp')}</span>
        </button>
      </div>
    </div>
  );
};
