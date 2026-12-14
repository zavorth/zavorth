import React, { useRef } from 'react';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  useTranslator,
} from '@zavorth/ui';
import { normalizeComposerUrl } from '../../../core/composer/composerUrl';

export interface ComposerUrlDialogProps {
  readonly open: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onClose: () => void;
  readonly onSubmit: (url: string) => void;
}

/**
 * Adds a web page to the next turn as an `@url:` reference. The dialog stays
 * local to the composer: it validates an http(s) address and hands the text
 * back for insertion at the caret, so the textarea remains the source of truth.
 */
export const ComposerUrlDialog: React.FC<ComposerUrlDialogProps> = ({
  open,
  value,
  onChange,
  onClose,
  onSubmit,
}) => {
  const t = useTranslator();
  const inputRef = useRef<HTMLInputElement>(null);
  const url = normalizeComposerUrl(value);
  const showHint = value.trim().length > 0 && url === null;

  return (
    <Dialog open={open} onClose={onClose} initialFocusRef={inputRef} className="max-w-md">
      <DialogHeader>
        <DialogTitle>{t('codex.addSource.labelUrl')}</DialogTitle>
      </DialogHeader>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (url) onSubmit(url);
        }}
      >
        <DialogBody className="grid gap-1.5">
          <input
            ref={inputRef}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            data-testid="composer-url-input"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="https://"
            aria-label={t('codex.addSource.labelUrl')}
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-[13px] text-zv-primary outline-none focus:border-zv-accent"
          />
          {showHint && (
            <p className="text-[11px] text-zv-muted">{t('providers.modal.errorInvalidUrl')}</p>
          )}
        </DialogBody>
        <DialogFooter>
          <DialogClose className="px-2.5 py-1.5 rounded-lg text-[12.5px] text-zv-secondary hover:bg-zv-hover">
            {t('action.cancel')}
          </DialogClose>
          <button
            type="submit"
            data-testid="composer-url-submit"
            disabled={!url}
            className="px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium bg-zv-primary text-zv-canvas disabled:opacity-40"
          >
            {t('composer.commandMenu.add')}
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
