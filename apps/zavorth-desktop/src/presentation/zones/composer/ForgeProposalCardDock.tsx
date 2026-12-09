import React from 'react';
import { useStore } from '@nanostores/react';
import { IconArrowBackUp, IconCheck, IconEye, IconPuzzle, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $forgeProposals,
  approveForgeProposal,
  dismissForgeProposal,
  previewForgeProposalTab,
  rollbackForgeProposal,
} from '@/core/plugins/ForgeActionCardBridge';

export const ForgeProposalCardDock: React.FC = () => {
  const t = useTranslator();
  const proposals = useStore($forgeProposals);
  const visible = proposals.filter(
    (p) => p.status === 'pending' || p.status === 'applied',
  );

  if (visible.length === 0) return null;

  return (
    <div
      data-testid="forge-proposal-card-dock"
      className="flex flex-col gap-1.5 mb-2"
    >
      {visible.map((proposal) => {
        const isApplied = proposal.status === 'applied';
        return (
          <div
            key={proposal.id}
            data-testid={`forge-proposal-card-${proposal.id}`}
            className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-zv-line bg-zv-raised/85 backdrop-blur-md text-[11.5px]"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <IconPuzzle size={14} className="text-zv-accent shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-zv-primary truncate">{proposal.title}</div>
                <div className="text-[10.5px] text-zv-muted truncate">
                  {proposal.description}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isApplied ? (
                <button
                  type="button"
                  data-testid={`forge-proposal-apply-${proposal.id}`}
                  onClick={() => void approveForgeProposal(proposal.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-accent text-white text-[11px] font-medium hover:opacity-90 cursor-pointer"
                >
                  <IconCheck size={11} />
                  <span>{t('action.apply')}</span>
                </button>
              ) : (
                <>
                  {(proposal.uiEntryPath || proposal.previewPlugin) && (
                    <button
                      type="button"
                      data-testid={`forge-proposal-preview-${proposal.id}`}
                      onClick={() => previewForgeProposalTab(proposal.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-accent text-white text-[11px] font-medium hover:opacity-90 cursor-pointer"
                    >
                      <IconEye size={11} />
                      <span>{t('action.open')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`forge-proposal-rollback-${proposal.id}`}
                    onClick={() => rollbackForgeProposal(proposal.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zv-line bg-zv-canvas hover:bg-zv-hover text-zv-primary text-[11px] font-medium cursor-pointer"
                  >
                    <IconArrowBackUp size={11} />
                    <span>{t('changes.revert')}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                data-testid={`forge-proposal-dismiss-${proposal.id}`}
                onClick={() => dismissForgeProposal(proposal.id)}
                className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.dismiss')}
                title={t('action.dismiss')}
              >
                <IconX size={12} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
