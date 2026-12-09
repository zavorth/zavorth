import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconArrowLeft, IconSearch } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $desktopPluginKernelSnapshots,
  desktopPluginKernel,
} from '@/core/plugins/DesktopPluginKernel';
import { loadDesktopRuntimePlugins } from '@/core/plugins/DesktopPluginRuntimeLoader';
import { setPluginEnabledInProfile } from '@/core/plugins/DesktopPluginProfileStore';
import {
  $backendKernelSnapshot,
  refreshBackendKernelSnapshot,
  reloadBackendKernelPluginFromUi,
  toggleBackendKernelPluginFromUi,
} from '@/core/plugins/BackendKernelSyncBridge';

export interface PluginKernelManagerPanelProps {
  readonly onNavigateBack?: () => void;
  readonly className?: string;
}

export const PluginKernelManagerPanel: React.FC<PluginKernelManagerPanelProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const plugins = useStore($desktopPluginKernelSnapshots);
  const backendSnapshot = useStore($backendKernelSnapshot);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    void refreshBackendKernelSnapshot();
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredDesktopPlugins = useMemo(
    () =>
      normalizedQuery
        ? plugins.filter(
            (p) =>
              p.name.toLowerCase().includes(normalizedQuery) ||
              p.id.toLowerCase().includes(normalizedQuery),
          )
        : plugins,
    [normalizedQuery, plugins],
  );
  const filteredBackendPlugins = useMemo(() => {
    const list = backendSnapshot?.plugins ?? [];
    return normalizedQuery
      ? list.filter(
          (p) =>
            p.name.toLowerCase().includes(normalizedQuery) ||
            p.id.toLowerCase().includes(normalizedQuery),
        )
      : list;
  }, [backendSnapshot, normalizedQuery]);

  const desktopActiveCount = useMemo(
    () => plugins.filter((p) => p.state === 'active').length,
    [plugins],
  );
  const failedCount = useMemo(
    () =>
      plugins.filter((p) => p.state === 'failed').length +
      (backendSnapshot?.plugins.filter((p) => p.state === 'failed').length ?? 0),
    [backendSnapshot, plugins],
  );

  return (
    <div
      data-testid="plugin-kernel-manager-panel"
      className={`flex flex-col min-h-0 text-zv-primary select-none ${className}`}
    >
      {/* Clean Top Bar */}
      <div
        data-testid="plugin-kernel-health-summary"
        className="flex flex-wrap items-center justify-between gap-3 pb-3.5"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1 rounded-lg hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconArrowLeft size={14} />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-zv-primary">
              <span>Plugin Kernel</span>
              <span className="text-[11.5px] font-normal text-zv-muted">
                {desktopActiveCount}/{plugins.length} enabled
                {backendSnapshot
                  ? ` · Backend: ${backendSnapshot.activeCount}/${backendSnapshot.totalPlugins}`
                  : ''}
                {failedCount > 0 ? ` · Failed: ${failedCount}` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex items-center">
            <IconSearch size={13} className="absolute left-2.5 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              data-testid="plugin-kernel-search-input"
              placeholder={t('marketplace.searchPlaceholder')}
              aria-label={t('marketplace.searchPlaceholder')}
              className="pl-8 pr-3 py-1.5 rounded-lg border border-zv-line/60 bg-zv-canvas text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-accent w-52 transition-colors"
            />
          </div>
          <button
            type="button"
            data-testid="plugin-kernel-rescan-btn"
            onClick={() => {
              void loadDesktopRuntimePlugins();
              void refreshBackendKernelSnapshot();
            }}
            className="text-[12px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('action.reload')}
          </button>
        </div>
      </div>

      {/* Clean Hairline List */}
      <div className="flex-1 overflow-y-auto divide-y divide-zv-line/35 border-t border-zv-line/40">
        {filteredDesktopPlugins.map((plugin) => {
          const isActive = plugin.state === 'active';
          return (
            <div
              key={plugin.id}
              data-testid={`kernel-plugin-row-${plugin.id}`}
              className="group py-3 flex items-center justify-between gap-4 hover:bg-zv-hover/30 px-1.5 -mx-1.5 rounded-lg transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`size-1.5 rounded-full shrink-0 ${
                      isActive
                        ? 'bg-zv-success-solid'
                        : plugin.state === 'failed'
                          ? 'bg-zv-danger'
                          : 'bg-zv-muted/60'
                    }`}
                  />
                  <span className="text-[13px] font-medium text-zv-primary truncate">
                    {plugin.name}
                  </span>
                  <span className="text-[11px] font-mono text-zv-muted/80 truncate hidden sm:inline">
                    {plugin.id}
                  </span>
                  <span className="text-[11px] font-mono text-zv-muted/80 shrink-0">
                    {plugin.state}
                  </span>
                </div>
                {plugin.description && (
                  <p className="m-0 mt-0.5 pl-4 text-[11.5px] text-zv-muted truncate">
                    {plugin.description}
                  </p>
                )}
                {plugin.lastError && (
                  <p className="m-0 mt-0.5 pl-4 text-[11px] font-mono text-zv-danger truncate">
                    {plugin.lastError}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0 text-[11.5px]">
                <button
                  type="button"
                  data-testid={`kernel-plugin-toggle-${plugin.id}`}
                  onClick={() => {
                    const nextEnabled = !isActive;
                    if (nextEnabled) {
                      desktopPluginKernel.enable(plugin.id);
                    } else {
                      desktopPluginKernel.disable(plugin.id);
                    }
                    void setPluginEnabledInProfile(plugin.id, nextEnabled);
                  }}
                  className="text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                  aria-label={isActive ? t('action.hide') : t('action.start')}
                >
                  {isActive ? t('schedule.pause') : t('action.start')}
                </button>
                <button
                  type="button"
                  data-testid={`kernel-plugin-reload-${plugin.id}`}
                  onClick={() => desktopPluginKernel.reload(plugin.id)}
                  className="text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  aria-label={t('action.reload')}
                >
                  {t('action.reload')}
                </button>
              </div>
            </div>
          );
        })}

        {backendSnapshot && filteredBackendPlugins.length > 0 && (
          <div data-testid="backend-kernel-section" className="pt-4 mt-2 space-y-1">
            <div className="flex items-center justify-between pb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                Backend Kernel
              </span>
              <span className="text-[11px] text-zv-muted">
                {backendSnapshot.activeCount}/{backendSnapshot.totalPlugins} enabled
              </span>
            </div>
            <div className="divide-y divide-zv-line/35">
              {filteredBackendPlugins.map((plugin) => {
                const isActive = plugin.state === 'active';
                return (
                  <div
                    key={plugin.id}
                    data-testid={`backend-kernel-plugin-row-${plugin.id}`}
                    className="py-3 flex items-center justify-between gap-4 hover:bg-zv-hover/30 px-1.5 -mx-1.5 rounded-lg transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`size-1.5 rounded-full shrink-0 ${
                            isActive
                              ? 'bg-zv-success-solid'
                              : plugin.state === 'failed'
                                ? 'bg-zv-danger'
                                : 'bg-zv-muted/60'
                          }`}
                        />
                        <span className="text-[13px] font-medium text-zv-primary truncate">
                          {plugin.name}
                        </span>
                        <span className="text-[11px] font-mono text-zv-muted/80 truncate hidden sm:inline">
                          {plugin.id}
                        </span>
                        <span className="text-[11px] font-mono text-zv-muted/80 shrink-0">
                          {plugin.state}
                        </span>
                      </div>
                      {plugin.providedServices.length > 0 && (
                        <p className="m-0 mt-0.5 pl-4 text-[11px] font-mono text-zv-muted truncate">
                          {plugin.providedServices.join(', ')}
                        </p>
                      )}
                      {plugin.lastError && (
                        <p className="m-0 mt-0.5 pl-4 text-[11px] font-mono text-zv-danger truncate">
                          {plugin.lastError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-[11.5px]">
                      <button
                        type="button"
                        data-testid={`backend-kernel-plugin-toggle-${plugin.id}`}
                        onClick={() => void toggleBackendKernelPluginFromUi(plugin.id, !isActive)}
                        className="text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                        aria-label={isActive ? t('action.hide') : t('action.start')}
                      >
                        {isActive ? t('schedule.pause') : t('action.start')}
                      </button>
                      <button
                        type="button"
                        data-testid={`backend-kernel-plugin-reload-${plugin.id}`}
                        onClick={() => void reloadBackendKernelPluginFromUi(plugin.id)}
                        className="text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                        aria-label={t('action.reload')}
                      >
                        {t('action.reload')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
