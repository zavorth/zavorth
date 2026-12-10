import React, { useEffect, useState } from 'react';
import { IconPin, IconPinnedOff, IconLayoutDashboard } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import {
  $desktopWidgets,
  setDesktopWidgetPinned,
} from '@/core/prism/widgetsStore';
import { PrismBlockRenderer } from './prism/PrismBlockRenderer';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export interface PinnedWidgetsDashboardProps {
  readonly onSendIntent: (prompt: string) => void;
}

/**
 * React Desktop Pinned Widgets Dashboard grid backed by $desktopWidgets and
 * synchronized with the Gateway /api/surface/widgets store when online.
 */
export const PinnedWidgetsDashboard: React.FC<PinnedWidgetsDashboardProps> = ({
  onSendIntent,
}) => {
  const t = useTranslator();
  const [widgets, setWidgets] = useState<readonly DesktopWidgetSpec[]>(() =>
    Object.values($desktopWidgets.get()).filter((w) => w.pinned),
  );

  useEffect(() => {
    const unsub = $desktopWidgets.subscribe((all) => {
      setWidgets(Object.values(all).filter((w) => w.pinned));
    });
    void fetchGatewayHttpJson<{ readonly widgets?: readonly DesktopWidgetSpec[] }>(
      '/api/surface/widgets?pinned=true',
    ).then((res) => {
      if (res.ok && Array.isArray(res.data?.widgets) && res.data.widgets.length > 0) {
        const current = $desktopWidgets.get();
        const merged: Record<string, DesktopWidgetSpec> = { ...current };
        for (const remote of res.data.widgets) {
          if (!merged[remote.id]) {
            merged[remote.id] = { ...remote, pinned: true };
          }
        }
        $desktopWidgets.set(merged);
      }
    });
    return () => unsub();
  }, []);

  const togglePin = (widgetId: string, pinned: boolean): void => {
    setDesktopWidgetPinned(widgetId, pinned);
    void fetchGatewayHttpJson('/api/surface/widgets/pin', {
      method: 'POST',
      body: JSON.stringify({ widgetId, pinned }),
    });
  };

  if (widgets.length === 0) {
    return (
      <section
        data-testid="pinned-widgets-dashboard-empty"
        className="rounded-2xl border border-zv-line-subtle bg-zv-surface/60 p-4 text-center text-[12px] text-zv-muted"
      >
        <IconLayoutDashboard size={18} stroke={1.6} className="mx-auto mb-1.5 opacity-70" aria-hidden="true" />
        <span>No pinned widgets yet. Pin any PrismUI card to keep it on your dashboard.</span>
      </section>
    );
  }

  return (
    <section
      data-testid="pinned-widgets-dashboard"
      className="grid grid-cols-1 md:grid-cols-2 gap-3"
    >
      {widgets.map((widget) => (
        <article
          key={widget.id}
          data-testid={`pinned-widget-${widget.id}`}
          className="rounded-2xl border border-zv-line bg-zv-surface overflow-hidden flex flex-col"
        >
          <header className="flex items-center justify-between gap-2 border-b border-zv-line-subtle px-3.5 py-2">
            <span className="text-[12.5px] font-semibold text-zv-primary truncate">
              {widget.title}
            </span>
            <button
              type="button"
              onClick={() => togglePin(widget.id, !widget.pinned)}
              aria-label={widget.pinned ? t('prism.widget.unpin') : t('prism.widget.pin')}
              className="rounded-md p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
            >
              {widget.pinned ? (
                <IconPinnedOff size={14} stroke={1.8} aria-hidden="true" />
              ) : (
                <IconPin size={14} stroke={1.8} aria-hidden="true" />
              )}
            </button>
          </header>
          <div className="p-1">
            <PrismBlockRenderer widget={widget} onSendIntent={onSendIntent} />
          </div>
        </article>
      ))}
    </section>
  );
};
