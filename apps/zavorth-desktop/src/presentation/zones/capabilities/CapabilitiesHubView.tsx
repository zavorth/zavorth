import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconBroadcast,
  IconPlug,
  IconPuzzle,
  IconQrcode,
  IconRefresh,
  IconSearch,
  IconServer,
  IconSparkles,
  IconTool,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $capabilitiesHub,
  $channelQrPairing,
  closeChannelQrPairing,
  loadCapabilitiesHub,
  requestChannelQrPairing,
  toggleUnifiedCapability,
  type CapabilityKind,
  type UnifiedCapabilityItem,
} from '@/core/capabilities/CapabilitiesHubBus';

export interface CapabilitiesHubViewProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

type CapabilitiesFilter = 'all' | CapabilityKind;

function renderKindIcon(kind: CapabilityKind): React.ReactNode {
  switch (kind) {
    case 'skill':
      return <IconSparkles size={15} />;
    case 'plugin':
      return <IconPuzzle size={15} />;
    case 'mcp':
      return <IconServer size={15} />;
    case 'toolset':
      return <IconTool size={15} />;
    case 'channel':
      return <IconBroadcast size={15} />;
  }
}

export const CapabilitiesHubView: React.FC<CapabilitiesHubViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const hub = useStore($capabilitiesHub);
  const qrModal = useStore($channelQrPairing);
  const [filter, setFilter] = useState<CapabilitiesFilter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    void loadCapabilitiesHub();
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hub.items.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [hub.items, filter, query]);

  const counts = useMemo(() => {
    const map: Record<CapabilitiesFilter, number> = {
      all: hub.items.length,
      skill: 0,
      plugin: 0,
      mcp: 0,
      toolset: 0,
      channel: 0,
    };
    for (const item of hub.items) {
      map[item.kind] += 1;
    }
    return map;
  }, [hub.items]);

  const tabs: readonly { readonly id: CapabilitiesFilter; readonly label: string }[] = [
    { id: 'all', label: t('blocoC.capabilities.all') },
    { id: 'skill', label: t('blocoC.capabilities.skills') },
    { id: 'plugin', label: t('blocoC.capabilities.plugins') },
    { id: 'mcp', label: t('blocoC.capabilities.mcps') },
    { id: 'toolset', label: t('blocoC.capabilities.toolsets') },
    { id: 'channel', label: t('blocoC.capabilities.channels') },
  ];

  return (
    <div
      data-testid="capabilities-hub-view"
      className={`flex-1 flex flex-col min-h-0 bg-zv-canvas text-zv-primary overflow-hidden ${className}`}
    >
      {/* Header */}
      <header className="px-6 py-4 border-b border-zv-line flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onNavigateBack ? (
            <button
              type="button"
              onClick={onNavigateBack}
              className="h-8 w-8 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover flex items-center justify-center text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
              title={t('action.back')}
              aria-label={t('action.back')}
            >
              <IconArrowLeft size={16} />
            </button>
          ) : null}
          <div className="min-w-0">
            <h1 className="text-[16px] font-semibold text-zv-primary tracking-tight truncate">
              {t('blocoC.capabilities.title')}
            </h1>
            <p className="text-[12px] text-zv-muted truncate">
              {t('blocoC.capabilities.subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadCapabilitiesHub()}
          disabled={hub.loading}
          className="h-8 px-3 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover text-[12px] font-medium text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <IconRefresh size={13} className={hub.loading ? 'animate-spin' : ''} />
          <span>{t('blocoC.usage.refresh')}</span>
        </button>
      </header>

      {/* Filter & Search Bar */}
      <div className="px-6 py-3 border-b border-zv-line bg-zv-raised/30 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`capabilities-tab-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer border ${
                  active
                    ? 'bg-zv-accent-soft border-zv-line-accent text-zv-accent'
                    : 'bg-zv-raised border-zv-line text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                }`}
              >
                {tab.label}{' '}
                <span className="opacity-70 text-[11px] ml-0.5">{counts[tab.id]}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <IconSearch
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('blocoC.capabilities.searchPlaceholder')}
            data-testid="capabilities-search-input"
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-[12.5px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
          />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5 scrollbar-thin">
        {hub.error ? (
          <div className="mb-4 rounded-lg border border-zv-line-strong bg-zv-raised px-4 py-3 text-[12.5px] text-zv-secondary flex items-center justify-between gap-3">
            <span>{hub.error}</span>
          </div>
        ) : null}

        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-zv-muted gap-2">
            <IconPlug size={28} className="opacity-50" />
            <p className="text-[13px]">{t('blocoC.capabilities.empty')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredItems.map((item: UnifiedCapabilityItem) => {
              const isBusy = hub.pendingToggleIds.includes(item.id);
              return (
                <div
                  key={`${item.kind}-${item.id}`}
                  data-testid={`capability-card-${item.kind}-${item.id}`}
                  className="rounded-xl border border-zv-line bg-zv-raised p-4 flex flex-col justify-between gap-3 hover:border-zv-line-strong transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-accent shrink-0">
                        {renderKindIcon(item.kind)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-zv-primary truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] uppercase tracking-wider text-zv-muted">
                          {item.kind} · {item.status}
                        </div>
                      </div>
                    </div>

                    {item.kind !== 'channel' ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.enabled}
                        disabled={isBusy}
                        onClick={() => void toggleUnifiedCapability(item)}
                        className={`w-9 h-5 rounded-full transition-colors relative shrink-0 cursor-pointer disabled:opacity-50 ${
                          item.enabled ? 'bg-zv-accent-solid' : 'bg-zv-overlay'
                        }`}
                      >
                        <span
                          className={`block w-3.5 h-3.5 rounded-full bg-zv-canvas transition-transform ${
                            item.enabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    ) : null}
                  </div>

                  {item.description ? (
                    <p className="text-[12px] text-zv-secondary line-clamp-2">{item.description}</p>
                  ) : null}

                  {item.kind === 'channel' && item.supportsQrPairing ? (
                    <div className="pt-1 flex items-center justify-end">
                      <button
                        type="button"
                        data-testid={`channel-pair-qr-${item.id}`}
                        onClick={() => void requestChannelQrPairing(item.id, item.name)}
                        className="h-7 px-2.5 rounded-lg border border-zv-line-accent bg-zv-accent-soft text-zv-accent hover:bg-zv-accent-solid hover:text-zv-accent-contrast text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <IconQrcode size={13} />
                        <span>{t('blocoC.capabilities.pairQr')}</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Real QR Code Pairing Modal */}
      {qrModal ? (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="channel-qr-pairing-modal"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-raised shadow-2xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <IconQrcode size={18} className="text-zv-accent shrink-0" />
                <h2 className="text-[14px] font-semibold text-zv-primary truncate">
                  {t('blocoC.capabilities.qrTitle')} · {qrModal.channelName}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeChannelQrPairing}
                aria-label={t('blocoC.capabilities.qrClose')}
                className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="rounded-xl border border-zv-line bg-zv-sunken p-5 flex flex-col items-center justify-center text-center min-h-[220px] gap-3">
              {qrModal.loading ? (
                <p className="text-[12.5px] text-zv-secondary">{t('blocoC.capabilities.qrLoading')}</p>
              ) : qrModal.error ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[12.5px] font-medium text-zv-danger">
                    {t('blocoC.capabilities.qrError')}
                  </p>
                  <p className="text-[11.5px] text-zv-muted font-mono">{qrModal.error}</p>
                </div>
              ) : qrModal.qrDataUrl ? (
                <>
                  <img
                    src={qrModal.qrDataUrl}
                    alt={qrModal.channelName}
                    className="w-48 h-48 rounded-lg bg-white p-2 object-contain"
                  />
                  <p className="text-[12px] text-zv-secondary">{t('blocoC.capabilities.qrAwaitingScan')}</p>
                </>
              ) : qrModal.qrText ? (
                <>
                  <pre className="text-[9px] leading-none font-mono bg-zv-canvas p-3 rounded-lg border border-zv-line overflow-x-auto max-w-full">
                    {qrModal.qrText}
                  </pre>
                  <p className="text-[12px] text-zv-secondary">{t('blocoC.capabilities.qrAwaitingScan')}</p>
                </>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[12.5px] text-zv-secondary">
                    {qrModal.summary || t('blocoC.capabilities.qrUnavailable')}
                  </p>
                  {qrModal.status ? (
                    <span className="text-[11px] font-mono text-zv-muted">{qrModal.status}</span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void requestChannelQrPairing(qrModal.channelId, qrModal.channelName)}
                className="h-8 px-3 rounded-lg border border-zv-line bg-zv-sunken hover:bg-zv-hover text-[12px] text-zv-primary inline-flex items-center gap-1.5 cursor-pointer"
              >
                <IconRefresh size={13} />
                <span>{t('blocoC.capabilities.qrRefresh')}</span>
              </button>
              <button
                type="button"
                onClick={closeChannelQrPairing}
                className="h-8 px-3.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast text-[12px] font-medium cursor-pointer"
              >
                {t('blocoC.capabilities.qrClose')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
