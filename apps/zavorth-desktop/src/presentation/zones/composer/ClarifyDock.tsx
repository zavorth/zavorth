import React, { useState, useEffect, useCallback } from 'react';
import { IconHelpCircle, IconCheck, IconCornerDownLeft, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface ClarifyDockProps {
  readonly id: string;
  readonly question: string;
  readonly options: readonly string[];
  readonly multiSelect?: boolean;
  readonly onSubmit: (answer: string | readonly string[]) => void;
  readonly onSkip?: () => void;
}

export const ClarifyDock: React.FC<ClarifyDockProps> = ({
  id,
  question,
  options,
  multiSelect = false,
  onSubmit,
  onSkip,
}) => {
  const t = useTranslator();
  const [selectedIndices, setSelectedIndices] = useState<readonly number[]>([]);
  const [customText, setCustomText] = useState('');

  const toggleOption = useCallback(
    (index: number) => {
      if (multiSelect) {
        setSelectedIndices((prev) =>
          prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
        );
      } else {
        setSelectedIndices([index]);
      }
    },
    [multiSelect],
  );

  const handleSubmit = useCallback(() => {
    const trimmedCustom = customText.trim();
    if (trimmedCustom) {
      onSubmit(trimmedCustom);
      return;
    }
    if (selectedIndices.length === 0) return;
    if (multiSelect) {
      const selectedValues = selectedIndices
        .map((i) => options[i])
        .filter((val): val is string => typeof val === 'string');
      onSubmit(selectedValues);
    } else {
      const firstIndex = selectedIndices[0];
      const selectedVal = firstIndex !== undefined ? options[firstIndex] : undefined;
      if (selectedVal) {
        onSubmit(selectedVal);
      }
    }
  }, [customText, multiSelect, onSubmit, options, selectedIndices]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const num = parseInt(e.key, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= options.length && num <= 9) {
        e.preventDefault();
        const index = num - 1;
        toggleOption(index);
        if (!multiSelect) {
          const chosen = options[index];
          if (chosen) onSubmit(chosen);
        }
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onSkip?.();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleSubmit, multiSelect, onSkip, onSubmit, options, toggleOption]);

  const canSubmit = selectedIndices.length > 0 || Boolean(customText.trim());

  return (
    <div
      role="dialog"
      aria-label={question}
      data-testid="clarify-dock"
      data-request-id={id}
      className="modal-surface border border-zv-line rounded-2xl p-3 shadow-zv-xl animate-in fade-in duration-150 flex flex-col gap-2.5 select-none"
    >
      <div className="flex flex-col gap-1 w-full">
        <div className="flex items-start gap-2 w-full">
          <IconHelpCircle size={16} className="text-zv-primary shrink-0 mt-0.5" />
          <span className="font-medium text-[13px] text-zv-primary leading-snug break-words flex-1">
            {question}
          </span>
        </div>
        <span className="text-[10.5px] font-mono text-zv-muted pl-6">
          {t('composer.clarify.shortcutHint')}
        </span>
      </div>

      {options.length > 0 && (
        <div className="flex flex-col gap-1 max-h-[160px] overflow-y-auto custom-scrollbar">
          {options.map((option, idx) => {
            const isSelected = selectedIndices.includes(idx);
            const shortcutNum = idx + 1;
            return (
              <button
                key={`${idx}-${option}`}
                type="button"
                data-testid="clarify-option-item"
                onClick={() => {
                  toggleOption(idx);
                  if (!multiSelect) onSubmit(option);
                }}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer text-[12px] ${
                  isSelected
                    ? 'border-zv-accent-solid bg-zv-raised text-zv-primary font-medium'
                    : 'border-zv-line bg-zv-canvas text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {shortcutNum <= 9 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zv-raised text-zv-muted border border-zv-line">
                      {shortcutNum}
                    </span>
                  )}
                  <span className="truncate">{option}</span>
                </div>
                {isSelected && <IconCheck size={13} className="text-zv-primary shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        <input
          type="text"
          data-testid="clarify-custom-input"
          value={customText}
          onChange={(e) => {
            setCustomText(e.target.value);
            if (e.target.value.trim() && selectedIndices.length > 0) {
              setSelectedIndices([]);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onSkip?.();
            }
          }}
          placeholder={t('composer.clarify.customPlaceholder')}
          className="flex-1 bg-zv-canvas border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-[12px] text-zv-primary placeholder-zv-muted outline-none"
        />

        <button
          type="button"
          data-testid="clarify-submit-btn"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
        >
          <IconCornerDownLeft size={13} />
          <span>{t('composer.clarify.submit')}</span>
        </button>

        {onSkip && (
          <button
            type="button"
            data-testid="clarify-skip-btn"
            onClick={onSkip}
            aria-label={t('composer.clarify.skip')}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
          >
            <IconX size={13} />
          </button>
        )}
      </div>
    </div>
  );
};
