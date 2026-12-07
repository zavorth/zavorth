import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { IconTopologyStar3, IconExternalLink } from '@tabler/icons-react';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  $filteredStarmapNodes,
  $pendingProposals,
  $starmapError,
  $starmapFilter,
  $starmapLoading,
  approveProposal,
  fetchPendingProposals,
  fetchStarmapGraph,
  rejectProposal,
  setNodeLifecycle,
  setStarmapFilter,
  type StarmapFilter,
  type StarmapLifecycle,
  type StarmapNode,
} from '@/core/starmap/starmapStore';

export interface StarmapPanelProps {
  readonly className?: string;
  readonly embedded?: boolean;
  readonly onOpenConstellation?: () => void;
}

export const StarmapPanel: React.FC<StarmapPanelProps> = ({
  className = '',
  embedded = false,
  onOpenConstellation,
}) => {
  const t = useTranslator();
  const filteredNodes = useStore($filteredStarmapNodes);
  const filter = useStore($starmapFilter);
  const pendingProposals = useStore($pendingProposals);
  const loading = useStore($starmapLoading);
  const error = useStore($starmapError);

  useEffect(() => {
    void fetchStarmapGraph();
    void fetchPendingProposals();
  }, []);

  const filters: readonly { id: StarmapFilter; label: string }[] = [
    { id: 'all', label: t('starmap.filterAll') },
    { id: 'active', label: t('starmap.filterActive') },
    { id: 'stale', label: t('starmap.filterStale') },
    { id: 'archived', label: t('starmap.filterArchived') },
  ];

  const getLifecycleLabel = (lifecycle: StarmapLifecycle): string => {
    switch (lifecycle) {
      case 'active':
        return t('starmap.lifecycleActive');
      case 'stale':
        return t('starmap.lifecycleStale');
      case 'archived':
        return t('starmap.lifecycleArchived');
    }
  };

  return (
    <div
      className={`flex flex-col text-zv-primary font-sans ${
        embedded
          ? 'rounded-2xl border border-zv-line/80 bg-zv-surface/55 overflow-hidden'
          : 'h-full p-6 bg-zv-canvas overflow-y-auto'
      } ${className}`.trim()}
      data-testid="starmap-panel"
    >
      {/* Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 ${
          embedded ? 'px-5 py-4 border-b border-zv-line/60' : 'pb-4 mb-6 border-b border-zv-line/60'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas text-zv-accent">
            <IconTopologyStar3 size={17} stroke={1.6} />
          </div>
          <div className="min-w-0">
            <h3 className="m-0 text-[13.5px] font-semibold tracking-tight text-zv-primary">
              {t('starmap.title')}
            </h3>
            <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
              {t('starmap.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenConstellation && (
            <button
              type="button"
              data-testid="starmap-open-constellation-btn"
              onClick={onOpenConstellation}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zv-line bg-zv-canvas px-3 text-xs font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconExternalLink size={13} />
              <span>{t('starmap.openConstellation')}</span>
            </button>
          )}

          {/* Filter Pills */}
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-zv-sunken border border-zv-line/70">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStarmapFilter(f.id)}
                className={`px-2.5 py-1 text-[11.5px] rounded-lg font-medium transition-colors cursor-pointer ${
                  filter === f.id
                    ? 'bg-zv-canvas text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                data-testid={`starmap-filter-${f.id}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={embedded ? 'p-4 flex flex-col gap-6' : 'flex flex-col gap-8'}>
        {error && (
          <div
            className="p-3 rounded-xl bg-zv-canvas/80 border border-zv-line text-xs text-zv-muted flex items-center gap-2"
            role="note"
          >
            <Icon name="chrome.info-circle" size={15} />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Pending Skill & Memory Proposals */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h4 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
              {t('learning.pendingTitle')}
            </h4>
            <span className="text-[11px] font-mono text-zv-muted">
              {t('starmap.pendingCount', { count: pendingProposals.length })}
            </span>
          </div>

          {pendingProposals.length === 0 ? (
            <div
              className="p-4 rounded-xl bg-zv-canvas/60 border border-dashed border-zv-line text-center text-xs text-zv-muted"
              data-testid="learning-empty-pending"
            >
              {t('learning.emptyPending')}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {pendingProposals.map((proposal) => (
                <div
                  key={proposal.id}
                  className="p-3.5 rounded-xl bg-zv-canvas border border-zv-line/80 flex flex-col gap-2"
                  data-testid={`learning-proposal-${proposal.id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-zv-sunken text-zv-muted shrink-0">
                        {proposal.type}
                      </span>
                      <span className="text-xs font-semibold text-zv-primary truncate">
                        {proposal.title}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-zv-muted shrink-0">
                      {t('learning.sourceSession', { id: proposal.sourceSessionId })}
                    </span>
                  </div>

                  <p className="m-0 text-xs text-zv-muted font-mono whitespace-pre-wrap line-clamp-3">
                    {proposal.content}
                  </p>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-zv-line/50">
                    <button
                      type="button"
                      onClick={() => void rejectProposal(proposal.id)}
                      className="px-3 py-1 text-xs font-medium rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      data-testid={`proposal-reject-${proposal.id}`}
                    >
                      {t('learning.rejectMutation')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void approveProposal(proposal.id)}
                      className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
                      data-testid={`proposal-approve-${proposal.id}`}
                    >
                      <Icon name="chrome.check" size={13} />
                      <span>{t('learning.approveMutation')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 2: Starmap Cognitive Nodes */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h4 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
              {t('starmap.nodesHeading')}
            </h4>
            <span className="text-[11px] font-mono text-zv-muted">
              {`${filteredNodes.length} ${t('starmap.nodesStat')}`}
            </span>
          </div>

          {loading && filteredNodes.length === 0 ? (
            <div className="p-6 rounded-xl bg-zv-canvas/60 border border-dashed border-zv-line text-center text-xs text-zv-muted">
              {t('common.loading')}
            </div>
          ) : filteredNodes.length === 0 ? (
            <div
              className="p-6 rounded-xl bg-zv-canvas/60 border border-dashed border-zv-line text-center text-xs text-zv-muted"
              data-testid="starmap-empty"
            >
              {t('starmap.emptyFilter', { filter })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredNodes.map((node: StarmapNode) => (
                <div
                  key={node.id}
                  className="p-3.5 rounded-xl bg-zv-canvas border border-zv-line/75 hover:border-zv-line transition-colors flex flex-col justify-between gap-2.5"
                  data-testid={`starmap-node-${node.id}`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-zv-sunken text-zv-muted">
                        {node.kind}
                      </span>
                      <span className="text-[10px] font-medium text-zv-muted">
                        {getLifecycleLabel(node.lifecycle)}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-zv-primary truncate" title={node.label}>
                      {node.label}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono text-zv-muted">
                      <span>{t('starmap.categoryTag', { category: node.category })}</span>
                      <span>·</span>
                      <span>{t('starmap.usesCount', { count: node.useCount })}</span>
                    </div>
                  </div>

                  {/* Non-destructive Lifecycle Actions */}
                  <div className="flex items-center justify-end pt-2 border-t border-zv-line/50">
                    {node.lifecycle === 'active' ? (
                      <button
                        type="button"
                        onClick={() => void setNodeLifecycle(node.id, 'archived')}
                        className="text-xs text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                        data-testid={`node-archive-${node.id}`}
                      >
                        {t('starmap.archiveAction')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void setNodeLifecycle(node.id, 'active')}
                        className="text-xs text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                        data-testid={`node-restore-${node.id}`}
                      >
                        {t('starmap.restoreAction')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
