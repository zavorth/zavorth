import React from 'react';
import { IconSparkles, IconLayersLinked, IconTerminal } from '@tabler/icons-react';

export interface PrismWidgetContract {
  readonly id: string;
  readonly title: string;
  readonly componentType: 'chart' | 'diff_viewer' | 'terminal_sandbox' | 'custom_macro';
  readonly payload: Record<string, unknown>;
}

interface ZavorthPrismEngineProps {
  readonly widgets: readonly PrismWidgetContract[];
  readonly onExecuteWidgetAction?: (widgetId: string, action: string, data: unknown) => void;
}

export const ZavorthPrismEngine: React.FC<ZavorthPrismEngineProps> = ({
  widgets,
  onExecuteWidgetAction,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
        <IconSparkles size={16} />
        <span>Zavorth Prism Reactive Widget Engine</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {widgets.map((widget) => (
          <div
            key={widget.id}
            className="p-4 rounded-2xl bg-[#0c1017] border border-white/6 shadow-lg hover:border-emerald-500/30 transition-all"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <IconLayersLinked size={16} className="text-emerald-400" />
                <h3 className="text-xs font-bold text-slate-100">{widget.title}</h3>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/4 text-slate-400 border border-white/6">
                {widget.componentType}
              </span>
            </div>

            <div className="p-3 bg-black/40 rounded-xl border border-white/4 text-xs font-mono text-slate-300">
              <pre className="overflow-x-auto custom-scrollbar">
                {JSON.stringify(widget.payload, null, 2)}
              </pre>
            </div>

            {onExecuteWidgetAction && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => onExecuteWidgetAction(widget.id, 'invoke', widget.payload)}
                  className="px-3 py-1 text-xs font-medium rounded-lg bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 transition-colors flex items-center gap-1.5"
                >
                  <IconTerminal size={13} />
                  Execute Macro
                </button>
              </div>
            )}
          </div>
        ))}

        {widgets.length === 0 && (
          <div className="col-span-full p-8 text-center rounded-2xl bg-[#0c1017]/40 border border-white/4 text-xs text-slate-500">
            No active Prism dynamic widgets in the current sandbox.
          </div>
        )}
      </div>
    </div>
  );
};
