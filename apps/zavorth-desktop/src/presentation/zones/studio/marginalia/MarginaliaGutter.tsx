import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconMessagePlus, IconSparkles, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $activeAnchor,
  $activeMarginaliaId,
  $marginaliaNotes,
  addMarginaliaNote,
} from '@/core/studio/marginalia/studioMarginaliaStore';
import { MarginaliaCard } from './MarginaliaCard';

export interface MarginaliaGutterProps {
  readonly fullWidth?: boolean;
}

export const MarginaliaGutter: React.FC<MarginaliaGutterProps> = ({ fullWidth = false }) => {
  const notes = useStore($marginaliaNotes);
  const activeAnchor = useStore($activeAnchor);
  const activeId = useStore($activeMarginaliaId);
  const t = useTranslator();

  const [composerText, setComposerText] = useState('');
  const [isComposing, setIsComposing] = useState(false);

  const handleAddNote = (): void => {
    if (!composerText.trim()) return;
    const anchor = activeAnchor ?? {
      targetSelector: 'body',
      elementTag: 'CANVAS',
      textSnippet: 'Document Canvas',
      revision: 1,
    };

    addMarginaliaNote(anchor, composerText.trim(), 'user');
    setComposerText('');
    setIsComposing(false);
  };

  return (
    <aside
      data-testid="marginalia-gutter"
      className={`flex flex-col bg-zv-canvas overflow-hidden ${
        fullWidth
          ? 'flex-1 w-full p-5 max-w-2xl mx-auto'
          : 'w-72 shrink-0 border-l border-zv-line p-3'
      }`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-zv-line">
        <div className="flex items-center gap-2">
          <IconMessagePlus size={15} className="text-zv-info" />
          <span className="font-semibold text-xs text-zv-primary">
            {t('studio.marginalia.title')}
          </span>
          <span className="rounded-full bg-zv-info-soft px-1.5 py-0.5 font-mono text-[10px] text-zv-info">
            {notes.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsComposing((prev) => !prev)}
          className="rounded-lg border border-zv-line bg-zv-raised px-2 py-1 text-[11px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          {isComposing ? <IconX size={12} /> : <span>{t('studio.marginalia.addNote')}</span>}
        </button>
      </div>

      {isComposing && (
        <div className="mt-3 rounded-xl border border-zv-line-info bg-zv-raised p-2.5 shadow-sm">
          <div className="flex items-center gap-1.5 mb-2 text-[10px] font-mono text-zv-info">
            <IconSparkles size={12} />
            <span className="truncate">
              {activeAnchor
                ? `${activeAnchor.elementTag} (${activeAnchor.targetSelector})`
                : t('studio.marginalia.wholeCanvas')}
            </span>
          </div>
          <textarea
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            placeholder={t('studio.marginalia.notePlaceholder')}
            rows={3}
            className="w-full resize-none rounded-lg border border-zv-line bg-zv-sunken p-2 text-xs text-zv-primary placeholder-zv-muted focus:border-zv-line-info focus:outline-none"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsComposing(false)}
              className="px-2 py-1 text-[11px] text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="button"
              onClick={handleAddNote}
              disabled={!composerText.trim()}
              className="rounded-lg bg-zv-accent-solid px-3 py-1 text-[11px] font-medium text-zv-accent-contrast shadow-xs hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {t('studio.marginalia.saveNote')}
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-center text-zv-muted text-xs p-4">
            <IconMessagePlus size={28} className="text-zv-disabled mb-2" />
            <p className="font-medium text-zv-secondary">{t('studio.marginalia.emptyTitle')}</p>
            <p className="text-[11px] text-zv-muted mt-1">
              {t('studio.marginalia.emptyBody')}
            </p>
          </div>
        ) : (
          notes.map((note) => (
            <MarginaliaCard
              key={note.id}
              note={note}
              isActive={activeId === note.id}
            />
          ))
        )}
      </div>
    </aside>
  );
};
