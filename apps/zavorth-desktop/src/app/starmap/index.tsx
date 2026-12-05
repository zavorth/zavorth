import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { IconAlertCircle, IconArrowLeft, IconRefresh, IconTopologyStar3 } from '@tabler/icons-react';
import {
  $starmapError,
  $starmapGraph,
  $starmapLoading,
  loadStarmapGraph,
} from '@/core/starmap/StarmapBus';
import type { StarmapGraph } from '@/core/starmap/StarmapContracts';
import { StarMap } from './star-map';

export interface StarmapViewProps {
  readonly onNavigateBack?: () => void;
  readonly embedded?: boolean;
  readonly className?: string;
}

export const StarmapView: React.FC<StarmapViewProps> = ({
  onNavigateBack,
  embedded = false,
  className,
}) => {
  const t = useTranslator();
  const graph = useStore($starmapGraph);
  const loading = useStore($starmapLoading);
  const error = useStore($starmapError);
  const [imported, setImported] = useState<StarmapGraph | null>(null);

  useEffect(() => {
    void loadStarmapGraph();
  }, []);

  useEffect(() => {
    setImported(null);
  }, [graph]);

  const shown = imported ?? graph;

  return (
    <div
      data-testid="starmap-view"
      className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none font-sans ${className || ''}`}
    >
      {!embedded && (
        <div className="h-11 px-4 border-b border-zv-line bg-zv-canvas flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-lg hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                title={t('action.back')}
                aria-label={t('action.back')}
              >
                <IconArrowLeft size={16} />
              </button>
            )}
            <IconTopologyStar3 size={15} className="text-zv-muted shrink-0" />
            <h1 className="text-[13px] font-semibold tracking-tight text-zv-primary truncate">
              {t('starmap.title')}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void loadStarmapGraph(true)}
            disabled={loading}
            title={t('starmap.openNav')}
            aria-label={t('starmap.openNav')}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-50"
          >
            <IconRefresh size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      )}

      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-zv-surface border border-zv-line flex items-center justify-center text-zv-muted">
            <IconAlertCircle size={18} />
          </div>
          <span className="text-xs text-zv-secondary max-w-md">{error}</span>
        </div>
      ) : !shown && loading ? (
        <div className="flex-1 flex items-center justify-center text-xs text-zv-muted">
          {t('common.loading')}
        </div>
      ) : shown && shown.nodes.length === 0 && !imported ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-zv-surface border border-zv-line flex items-center justify-center text-zv-muted">
            <IconTopologyStar3 size={18} />
          </div>
          <span className="text-sm font-medium text-zv-primary">{t('starmap.title')}</span>
        </div>
      ) : shown ? (
        <StarMap
          graph={shown}
          imported={imported !== null}
          onImport={setImported}
          onResetMap={() => setImported(null)}
        />
      ) : null}
    </div>
  );
};
