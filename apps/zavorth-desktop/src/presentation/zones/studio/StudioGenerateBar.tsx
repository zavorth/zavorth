import React, { useCallback, useState } from 'react';
import { useStore } from '@nanostores/react';
import { Button, useTranslator } from '@zavorth/ui';
import { $studioActiveTab } from '@/store/studio';
import { $studioGeneration, generateStudioDocument } from '@/store/studioDocument';

export interface StudioGenerateBarProps {
  readonly sessionId: string;
}

/**
 * The only way the pane asks for a design.
 *
 * The request goes to the Gateway, which owns the provider route. This
 * component never learns a model, a credential, or a base URL, and it shows the
 * named failure instead of inventing a document.
 */
export const StudioGenerateBar: React.FC<StudioGenerateBarProps> = ({ sessionId }) => {
  const t = useTranslator();
  const generation = useStore($studioGeneration);
  const [prompt, setPrompt] = useState('');

  const isRunning = generation.status === 'running';
  const canGenerate = Boolean(sessionId) && prompt.trim().length > 0 && !isRunning;

  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;
    try {
      const document = await generateStudioDocument({ sessionId, prompt });
      if (document) {
        $studioActiveTab.set('preview');
      }
    } catch {
      // The store keeps the named failure; the bar renders it below.
    }
  }, [canGenerate, prompt, sessionId]);

  return (
    <div data-testid="studio-generate-bar" className="shrink-0 border-b border-zv-line/60 bg-zv-canvas px-3 py-2.5">
      <div className="flex items-end gap-2 rounded-xl border border-zv-line/80 bg-zv-surface/65 px-2.5 py-2 transition-colors focus-within:border-zv-accent/60">
        <textarea
          data-testid="studio-generate-input"
          aria-label={t('studio.generate.label')}
          className="min-h-[32px] max-h-24 flex-1 resize-none bg-transparent text-xs leading-relaxed text-zv-primary placeholder-zv-muted outline-none disabled:opacity-60"
          placeholder={t('studio.generate.placeholder')}
          rows={1}
          disabled={!sessionId || isRunning}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault();
              void handleGenerate();
            }
          }}
        />
        <Button
          variant="primary"
          size="sm"
          loading={isRunning}
          disabled={!canGenerate}
          className="shrink-0 rounded-lg px-3 py-1 text-[11px] font-medium"
          onClick={() => {
            void handleGenerate();
          }}
        >
          {isRunning ? t('studio.generate.running') : t('studio.generate.action')}
        </Button>
      </div>

      {!sessionId && (
        <p className="pt-1.5 text-[11px] text-zv-muted">{t('studio.generate.noSession')}</p>
      )}

      {generation.status === 'error' && generation.sessionId === sessionId && (
        <p role="alert" className="pt-1.5 text-[11px] leading-relaxed text-zv-danger">
          {t('studio.generate.error', { error: generation.error.message })}
        </p>
      )}
    </div>
  );
};
