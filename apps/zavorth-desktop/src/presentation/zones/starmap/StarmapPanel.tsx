import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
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
}

export const StarmapPanel: React.FC<StarmapPanelProps> = ({ className = '' }) => {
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
      className={`flex flex-col h-full p-6 bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-sans overflow-y-auto ${className}`.trim()}
      data-testid="starmap-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-4 mb-6 border-b border-black/10 dark:border-white/[0.07]">
        <div className="flex items-center gap-3">
          <Icon name="chrome.sparkles" size={20} className="text-[var(--zv-alias-text-muted)]" />
          <div>
            <h1 className="text-base font-semibold tracking-tight">{t('starmap.title')}</h1>
            <p className="text-xs text-[var(--zv-alias-text-muted)]">
              Long-term cognitive memory graph & autonomous skill proposals
            </p>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStarmapFilter(f.id)}
              className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors focus:outline-none ${
                filter === f.id
                  ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-sm'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
              data-testid={`starmap-filter-${f.id}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          className="mb-6 p-3 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 text-xs text-[var(--zv-alias-text-muted)] flex items-center gap-2"
          role="note"
        >
          <Icon name="chrome.info-circle" size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Content Layout */}
      <div className="flex flex-col gap-8">
        {/* Section 1: Pending Skill & Memory Proposals */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
              {t('learning.pendingTitle')}
            </h2>
            <span className="text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
              {pendingProposals.length} pending
            </span>
          </div>

          {pendingProposals.length === 0 ? (
            <div
              className="p-4 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5 text-xs text-[var(--zv-alias-text-muted)]"
              data-testid="learning-empty-pending"
            >
              {t('learning.emptyPending')}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {pendingProposals.map((proposal) => (
                <div
                  key={proposal.id}
                  className="p-4 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/10 dark:border-white/10 flex flex-col gap-2.5"
                  data-testid={`learning-proposal-${proposal.id}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-black/5 dark:bg-white/5 text-[var(--zv-alias-text-muted)]">
                        {proposal.type}
                      </span>
                      <h3 className="text-xs font-semibold text-[var(--zv-alias-text-primary)]">
                        {proposal.title}
                      </h3>
                    </div>
                    <span className="text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
                      {t('learning.sourceSession', { id: proposal.sourceSessionId })}
                    </span>
                  </div>

                  <p className="text-xs text-[var(--zv-alias-text-muted)] font-mono whitespace-pre-wrap line-clamp-3">
                    {proposal.content}
                  </p>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                    <button
                      type="button"
                      onClick={() => void rejectProposal(proposal.id)}
                      className="px-3 py-1 text-xs font-medium rounded-lg text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                      data-testid={`proposal-reject-${proposal.id}`}
                    >
                      {t('learning.rejectMutation')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void approveProposal(proposal.id)}
                      className="flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg bg-[var(--zv-alias-surface-canvas)] hover:bg-black/5 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-[var(--zv-alias-text-primary)] transition-colors"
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
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
              {t('starmap.title')} Nodes
            </h2>
            <span className="text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
              {filteredNodes.length} {t('starmap.nodesStat')}
            </span>
          </div>

          {filteredNodes.length === 0 ? (
            <div
              className="p-8 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5 text-center text-xs text-[var(--zv-alias-text-muted)]"
              data-testid="starmap-empty"
            >
              No nodes match current filter ({filter})
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredNodes.map((node: StarmapNode) => (
                <div
                  key={node.id}
                  className="p-3.5 rounded-xl bg-[var(--zv-alias-surface-raised)] border border-black/5 dark:border-white/5 hover:border-black/15 dark:hover:border-white/15 transition-all flex flex-col justify-between gap-3"
                  data-testid={`starmap-node-${node.id}`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/5 text-[var(--zv-alias-text-muted)]">
                        {node.kind}
                      </span>
                      <span className="text-[10px] font-medium text-[var(--zv-alias-text-muted)]">
                        {getLifecycleLabel(node.lifecycle)}
                      </span>
                    </div>

                    <h4 className="text-xs font-semibold text-[var(--zv-alias-text-primary)] truncate" title={node.label}>
                      {node.label}
                    </h4>

                    <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
                      <span>cat: {node.category}</span>
                      <span>•</span>
                      <span>uses: {node.useCount}</span>
                    </div>
                  </div>

                  {/* Non-destructive Lifecycle Actions */}
                  <div className="flex items-center justify-end pt-2 border-t border-black/5 dark:border-white/5">
                    {node.lifecycle === 'active' ? (
                      <button
                        type="button"
                        onClick={() => void setNodeLifecycle(node.id, 'archived')}
                        className="text-xs text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] transition-colors"
                        data-testid={`node-archive-${node.id}`}
                      >
                        {t('starmap.archiveAction')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void setNodeLifecycle(node.id, 'active')}
                        className="text-xs text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] transition-colors"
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
