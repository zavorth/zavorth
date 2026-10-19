import {
  createComponent,
  createMemo,
  createSignal,
  For,
  Show,
  type Component,
  type JSX,
} from 'solid-js';
import { useI18n } from '../context/i18n';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { InlineSandboxFrame } from './inline-sandbox-frame';
import type { PrismWidgetSpec } from '../primitives/prism';

export interface DashboardSurfaceProps {
  readonly widgets?: readonly PrismWidgetSpec[] | PrismWidgetSpec[];
  readonly onUnpin?: (widgetId: string) => void;
  readonly onRefresh?: (widgetId?: string) => void;
  readonly class?: string;
}

export const DashboardSurface: Component<DashboardSurfaceProps> = (props) => {
  const i18n = useI18n();
  const [internalWidgets, setInternalWidgets] = createSignal<PrismWidgetSpec[]>(
    props.widgets ? [...props.widgets] : [],
  );
  const [refreshEpoch, setRefreshEpoch] = createSignal<number>(Date.now());

  const activeWidgets = createMemo(() => {
    if (props.widgets !== undefined) {
      return props.widgets;
    }
    return internalWidgets();
  });

  const pinnedWidgets = createMemo(() =>
    activeWidgets().filter((w) => w.pin !== false),
  );

  const handleUnpin = (widgetId: string) => {
    props.onUnpin?.(widgetId);
    setInternalWidgets((prev) => prev.filter((w) => w.widgetId !== widgetId));
  };

  const handleRefresh = (widgetId?: string) => {
    setRefreshEpoch(Date.now());
    props.onRefresh?.(widgetId);
  };

  return (
    <div
      class={`flex flex-col w-full h-full min-h-0 bg-surface-base text-text-base select-none ${props.class || ''}`}
      data-component="dashboard-surface"
    >
      {/* Dashboard Global Header Chrome */}
      <header class="flex items-center justify-between px-6 py-4 border-b border-border-weak bg-surface-subtle/80 backdrop-blur-xs">
        <div class="flex items-center gap-3">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-accent/10 text-accent">
            <Icon name="layout-dashboard" class="w-5 h-5" />
          </div>
          <div>
            <h1 class="text-16-semibold text-text-strong tracking-tight">
              {i18n.t('ui.dashboard.title')}
            </h1>
            <p class="text-12-regular text-text-weak">
              {i18n.t('ui.dashboard.pinnedCount', { count: pinnedWidgets().length })}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <IconButton
            icon="arrow-clockwise"
            tooltip={i18n.t('ui.dashboard.refresh')}
            onClick={() => handleRefresh()}
            class="w-8 h-8 text-text-weak hover:text-text-base hover:bg-surface-raised transition-colors"
          />
        </div>
      </header>

      {/* Dashboard Body Area */}
      <main class="flex-1 overflow-y-auto p-6">
        <Show
          when={pinnedWidgets().length > 0}
          fallback={
            <div class="flex flex-col items-center justify-center py-24 text-center">
              <div class="flex items-center justify-center w-16 h-16 mb-4 rounded-2xl bg-surface-raised border border-border-weak text-text-weak">
                <Icon name="layout-dashboard" class="w-8 h-8 opacity-40" />
              </div>
              <h2 class="text-15-semibold text-text-strong mb-1">
                {i18n.t('ui.dashboard.emptyTitle')}
              </h2>
              <p class="text-13-regular text-text-weak max-w-sm">
                {i18n.t('ui.dashboard.emptyDescription')}
              </p>
            </div>
          }
        >
          {/* Responsive Multi-column Grid */}
          <div
            class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
            data-testid="dashboard-grid"
          >
            <For each={pinnedWidgets()}>
              {(widget) => {
                const widgetId = widget.widgetId || `widget_${Date.now()}`;
                return (
                  <div
                    class="flex flex-col rounded-xl border border-border-weak bg-surface-subtle overflow-hidden shadow-xs hover:border-border-base transition-all duration-150"
                    data-widget-id={widgetId}
                  >
                    {/* Widget Card Header */}
                    <div class="flex items-center justify-between px-3 py-2 border-b border-border-weak bg-surface-base/90">
                      <div class="flex items-center gap-2 min-w-0">
                        <Icon name="layout-dashboard" class="w-3.5 h-3.5 text-accent shrink-0" />
                        <span class="text-12-medium text-text-strong truncate">
                          {widget.title}
                        </span>
                        <Show when={widget.template}>
                          <span class="text-10-regular px-1.5 py-0.2 rounded bg-surface-raised text-text-weak shrink-0 uppercase tracking-wider">
                            {widget.template}
                          </span>
                        </Show>
                      </div>

                      <div class="flex items-center gap-1 shrink-0">
                        <IconButton
                          icon="arrow-clockwise"
                          tooltip={i18n.t('ui.dashboard.refresh')}
                          onClick={() => handleRefresh(widgetId)}
                          class="w-6 h-6 text-text-weak hover:text-text-base"
                        />
                        <IconButton
                          icon="close"
                          tooltip={i18n.t('ui.dashboard.unpin')}
                          onClick={() => handleUnpin(widgetId)}
                          class="w-6 h-6 text-text-weak hover:text-negative transition-colors"
                        />
                      </div>
                    </div>

                    {/* Frame Container */}
                    <div class="relative w-full overflow-hidden bg-surface-base">
                      {createComponent(InlineSandboxFrame, {
                        get title() {
                          return widget.title;
                        },
                        get widgetCode() {
                          return widget.widget_code;
                        },
                        get template() {
                          return widget.template;
                        },
                        get size() {
                          return (widget.size ?? 'compact') as "inline" | "compact" | "expanded" | "sm" | "md" | "lg" | "xl" | "full";
                        },
                        get report() {
                          return widget.report;
                        },
                        get widgetId() {
                          return widgetId;
                        },
                        get sessionId() {
                          return widget.sessionId ?? 'session_dashboard';
                        },
                        get capabilities() {
                          return widget.capabilities;
                        },
                        pin: true,
                        onPinToggle: (pinned: boolean) => {
                          if (!pinned) {
                            handleUnpin(widgetId);
                          }
                        },
                      })}
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </main>
    </div>
  );
};
