import React from 'react';
import { IconCheck, IconChecks, IconSparkles, IconUser, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { MarginaliaNote } from '@/core/studio/marginalia/MarginaliaTypes';
import {
  applyMarginaliaProposal,
  rejectMarginaliaProposal,
  resolveMarginaliaNote,
} from '@/core/studio/marginalia/studioMarginaliaStore';

export interface MarginaliaCardProps {
  readonly note: MarginaliaNote;
  readonly isActive?: boolean;
  readonly onSelect?: () => void;
}

export const MarginaliaCard: React.FC<MarginaliaCardProps> = ({
  note,
  isActive = false,
  onSelect,
}) => {
  const t = useTranslator();

  const handleApply = (e: React.MouseEvent): void => {
    e.stopPropagation();
    applyMarginaliaProposal(note.id);
  };

  const handleReject = (e: React.MouseEvent): void => {
    e.stopPropagation();
    rejectMarginaliaProposal(note.id);
  };

  const handleResolve = (e: React.MouseEvent): void => {
    e.stopPropagation();
    resolveMarginaliaNote(note.id);
  };

  const isZavorth = note.author === 'zavorth';
  const isApplied = note.status === 'applied';
  const isRejected = note.status === 'rejected';
  const isResolved = note.status === 'resolved';

  return (
    <div
      onClick={onSelect}
      data-testid={`marginalia-card-${note.id}`}
      className={`group relative rounded-xl border transition-all cursor-pointer p-3 text-xs ${
        isActive
          ? 'border-zv-line-info bg-zv-raised shadow-sm'
          : 'border-zv-line bg-zv-surface hover:border-zv-line-strong'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div
            className={`flex size-5 items-center justify-center rounded-md ${
              isZavorth
                ? 'bg-zv-info-soft text-zv-info border border-zv-line-info/30'
                : 'bg-zv-sunken text-zv-secondary'
            }`}
          >
            {isZavorth ? <IconSparkles size={12} /> : <IconUser size={12} />}
          </div>
          <span className="font-medium text-zv-primary">
            {isZavorth ? 'Zavorth' : t('studio.marginalia.authorYou')}
          </span>
          <span className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
            {note.anchor.elementTag}
          </span>
        </div>

        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider border ${
            isApplied
              ? 'border-zv-line-success/30 bg-zv-success-soft text-zv-success'
              : isRejected
                ? 'border-zv-line-danger/30 bg-zv-danger-soft text-zv-danger'
                : isResolved
                  ? 'border-zv-line bg-zv-sunken text-zv-muted'
                  : 'border-zv-line-info/30 bg-zv-info-soft text-zv-info'
          }`}
        >
          {isApplied
            ? t('studio.marginalia.statusApplied')
            : isRejected
              ? t('studio.marginalia.statusRejected')
              : isResolved
                ? t('studio.marginalia.statusResolved')
                : t('studio.marginalia.statusProposed')}
        </span>
      </div>

      <p className="mt-2 text-zv-secondary leading-relaxed">{note.content}</p>

      {note.proposal && (
        <div className="mt-2.5 space-y-1.5 rounded-lg border border-zv-line bg-zv-code p-2 font-mono text-[10px]">
          <div className="text-[9px] text-zv-muted uppercase tracking-wider">
            {note.proposal.summary}
          </div>
          <div className="rounded border border-zv-line-danger/20 bg-zv-danger-soft p-1.5 text-zv-danger">
            <span className="font-bold mr-1">-</span>
            {note.proposal.beforeHtml}
          </div>
          <div className="rounded border border-zv-line-success/20 bg-zv-success-soft p-1.5 text-zv-success">
            <span className="font-bold mr-1">+</span>
            {note.proposal.afterHtml}
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-zv-line pt-2">
        {note.proposal && note.status === 'open' && (
          <>
            <button
              type="button"
              onClick={handleReject}
              title={t('studio.marginalia.reject')}
              className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-sunken px-2 py-1 text-[11px] text-zv-secondary hover:bg-zv-danger-soft hover:text-zv-danger transition-colors cursor-pointer"
            >
              <IconX size={12} />
              <span>{t('studio.marginalia.reject')}</span>
            </button>
            <button
              type="button"
              onClick={handleApply}
              title={t('studio.marginalia.accept')}
              className="inline-flex items-center gap-1 rounded-lg bg-zv-success-solid px-2.5 py-1 text-[11px] font-medium text-zv-accent-contrast shadow-xs hover:opacity-90 transition-opacity cursor-pointer"
            >
              <IconCheck size={12} />
              <span>{t('studio.marginalia.accept')}</span>
            </button>
          </>
        )}

        {(!note.proposal || isApplied) && !isResolved && (
          <button
            type="button"
            onClick={handleResolve}
            title={t('studio.marginalia.resolve')}
            className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-sunken px-2 py-1 text-[11px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <IconChecks size={12} />
            <span>{t('studio.marginalia.resolve')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
