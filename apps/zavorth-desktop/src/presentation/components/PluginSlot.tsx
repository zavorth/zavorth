import React from 'react';
import { useStore } from '@nanostores/react';
import { IconPuzzle, IconRefresh, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $activePluginTabId,
  $pluginSlots,
  $pluginTabs,
  closePluginTab,
  type ZavorthPluginSlotName,
} from '@/core/plugins/PluginSlotRegistry';
import { loadDesktopRuntimePlugins } from '@/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

interface PluginSlotErrorBoundaryProps {
  readonly pluginId: string;
  readonly children: React.ReactNode;
}

interface PluginSlotErrorBoundaryState {
  readonly hasError: boolean;
}

export class PluginSlotErrorBoundary extends React.Component<
  PluginSlotErrorBoundaryProps,
  PluginSlotErrorBoundaryState
> {
  public constructor(props: PluginSlotErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  public static getDerivedStateFromError(): PluginSlotErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error): void {
    rendererLogger.error(`[PluginSlotErrorBoundary] Plugin "${this.props.pluginId}" crashed:`, error);
  }

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <span
          data-testid={`plugin-error-fallback-${this.props.pluginId}`}
          className="inline-flex items-center px-1.5 py-0.5 rounded bg-zv-danger-soft text-zv-danger text-[10px] font-mono"
        >
          {this.props.pluginId}
        </span>
      );
    }
    return this.props.children;
  }
}

export interface PluginSlotProps {
  readonly name: ZavorthPluginSlotName;
}

export const PluginSlot: React.FC<PluginSlotProps> = ({ name }) => {
  const slots = useStore($pluginSlots);
  const matching = slots.filter((entry) => entry.slot === name);
  if (matching.length === 0) return null;
  return (
    <>
      {matching.map((entry) => (
        <PluginSlotErrorBoundary key={entry.id} pluginId={entry.pluginId || entry.id}>
          {entry.render()}
        </PluginSlotErrorBoundary>
      ))}
    </>
  );
};

export const PluginTabHost: React.FC = () => {
  const t = useTranslator();
  const activeTabId = useStore($activePluginTabId);
  const tabs = useStore($pluginTabs);
  const activeTab = activeTabId ? tabs.find((tab) => tab.id === activeTabId) : null;

  if (!activeTab) return null;

  return (
    <div
      data-testid={`plugin-tab-host-${activeTab.id}`}
      className="fixed inset-4 z-50 flex flex-col rounded-2xl border border-zv-line bg-zv-canvas shadow-2xl overflow-hidden"
    >
      <div className="h-10 px-3.5 bg-zv-raised/80 border-b border-zv-line flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <IconPuzzle size={14} className="text-zv-accent shrink-0" />
          <span className="text-[12.5px] font-semibold text-zv-primary truncate">
            {activeTab.title}
          </span>
          <span className="text-[10.5px] font-mono text-zv-muted truncate">
            {activeTab.pluginId}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="plugin-tab-reload-btn"
            onClick={() => void loadDesktopRuntimePlugins()}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title={t('action.reload')}
            aria-label={t('action.reload')}
          >
            <IconRefresh size={13} />
          </button>
          <button
            type="button"
            data-testid="plugin-tab-close-btn"
            onClick={() => closePluginTab()}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title={t('action.close')}
            aria-label={t('action.close')}
          >
            <IconX size={13} />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <PluginSlotErrorBoundary pluginId={activeTab.pluginId}>
          {activeTab.render()}
        </PluginSlotErrorBoundary>
      </div>
    </div>
  );
};
