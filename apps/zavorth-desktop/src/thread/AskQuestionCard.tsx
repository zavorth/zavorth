import { useState, useId } from 'react';
import { Button } from '../primitives/ui';
import { t } from '../i18n';
import type { AskQuestionAnswer, AskQuestionModel } from './askQuestionModel';

export interface AskQuestionCardProps {
  question: AskQuestionModel;
  busy?: boolean;
  onAnswer(answer: AskQuestionAnswer): void | Promise<void>;
}

export function AskQuestionCard({ question, busy = false, onAnswer }: AskQuestionCardProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => question.answer?.selectedOptionIds || []);
  const [writeIn, setWriteIn] = useState<string>(() => question.answer?.writeInText || '');
  const [answered, setAnswered] = useState<boolean>(() => Boolean(question.answer));
  const writeInInputId = useId();

  const isMulti = Boolean(question.isMultiSelect);
  const allowWriteIn = question.allowWriteIn !== false;
  const allowSkip = question.allowSkip !== false;

  const toggleOption = (id: string) => {
    if (answered || busy) return;
    if (isMulti) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    } else {
      setSelectedIds((prev) => (prev.includes(id) ? [] : [id]));
    }
  };

  const handleSkip = () => {
    if (answered || busy) return;
    const answer: AskQuestionAnswer = {
      questionId: question.id,
      selectedOptionIds: [],
      skipped: true,
      answeredAt: new Date().toISOString(),
    };
    setAnswered(true);
    void onAnswer(answer);
  };

  const handleSubmit = () => {
    if (answered || busy) return;
    if (selectedIds.length === 0 && !writeIn.trim()) return;

    const answer: AskQuestionAnswer = {
      questionId: question.id,
      selectedOptionIds: selectedIds,
      writeInText: writeIn.trim() || undefined,
      skipped: false,
      answeredAt: new Date().toISOString(),
    };
    setAnswered(true);
    void onAnswer(answer);
  };

  if (answered) {
    const skipped = question.answer?.skipped ?? (selectedIds.length === 0 && !writeIn);
    return (
      <div
        className="zvd-ask-question-card zvd-ask-question-card--answered"
        role="region"
        aria-label={question.question}
        style={{
          backgroundColor: '#0d1117',
          border: '1px solid #21262d',
          borderRadius: '8px',
          padding: '12px 16px',
          marginBottom: '12px',
          color: '#8b949e',
          fontSize: '13px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ color: '#00e88f', fontWeight: 600 }}>✓ {t('thread.questionAnswered')}</span>
          <span style={{ fontSize: '11px', color: '#6e7681' }}>#{question.id.slice(0, 6)}</span>
        </div>
        <p style={{ margin: '0 0 6px 0', color: '#c9d1d9', fontWeight: 500 }}>{question.question}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {skipped ? (
            <span style={{ fontStyle: 'italic', color: '#8b949e' }}>{t('thread.questionSkipped')}</span>
          ) : (
            <>
              {selectedIds.map((id) => {
                const opt = question.options.find((o) => o.id === id);
                return (
                  <span
                    key={id}
                    style={{
                      backgroundColor: 'rgba(0, 232, 143, 0.1)',
                      border: '1px solid rgba(0, 232, 143, 0.3)',
                      color: '#00e88f',
                      borderRadius: '4px',
                      padding: '2px 8px',
                      fontSize: '11px',
                    }}
                  >
                    {opt?.label || id}
                  </span>
                );
              })}
              {writeIn ? (
                <span
                  style={{
                    backgroundColor: '#161b22',
                    border: '1px solid #30363d',
                    color: '#f0f6fc',
                    borderRadius: '4px',
                    padding: '2px 8px',
                    fontSize: '11px',
                  }}
                >
                  "{writeIn}"
                </span>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="zvd-ask-question-card"
      role="region"
      aria-label={question.question}
      style={{
        backgroundColor: '#0d1117',
        border: '1px solid #30363d',
        borderRadius: '8px',
        padding: '16px',
        marginBottom: '12px',
        color: '#e6edf3',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            backgroundColor: 'rgba(0, 232, 143, 0.15)',
            color: '#00e88f',
            fontSize: '12px',
            fontWeight: 700,
          }}
        >
          ?
        </span>
        <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#8b949e' }}>
          {isMulti ? t('thread.questionMultiSelect') : t('thread.questionSingleSelect')}
        </span>
      </div>

      <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: 600, color: '#f0f6fc', lineHeight: 1.4 }}>
        {question.question}
      </h4>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
        {question.options.map((option) => {
          const isSelected = selectedIds.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              disabled={busy}
              onClick={() => toggleOption(option.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: '6px',
                border: `1px solid ${isSelected ? '#00e88f' : '#21262d'}`,
                backgroundColor: isSelected ? 'rgba(0, 232, 143, 0.08)' : '#161b22',
                color: isSelected ? '#00e88f' : '#c9d1d9',
                cursor: busy ? 'not-allowed' : 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: isMulti ? '3px' : '50%',
                    border: `1px solid ${isSelected ? '#00e88f' : '#484f58'}`,
                    backgroundColor: isSelected ? '#00e88f' : 'transparent',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    color: '#0d1117',
                    fontWeight: 900,
                  }}
                >
                  {isSelected ? '✓' : ''}
                </span>
                <span style={{ fontSize: '13px', fontWeight: isSelected ? 600 : 400 }}>{option.label}</span>
              </div>
              {option.hint ? (
                <span style={{ fontSize: '11px', color: '#8b949e' }}>{option.hint}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {allowWriteIn ? (
        <div style={{ marginBottom: '12px' }}>
          <label
            htmlFor={writeInInputId}
            style={{ display: 'block', fontSize: '11px', color: '#8b949e', marginBottom: '4px' }}
          >
            {t('thread.questionWriteInLabel')}
          </label>
          <input
            id={writeInInputId}
            type="text"
            disabled={busy}
            value={writeIn}
            onChange={(e) => setWriteIn(e.target.value)}
            placeholder={t('thread.questionWriteInPlaceholder')}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 10px',
              backgroundColor: '#161b22',
              border: '1px solid #30363d',
              borderRadius: '6px',
              color: '#f0f6fc',
              fontSize: '13px',
              outline: 'none',
            }}
          />
        </div>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid #21262d' }}>
        <div>
          {allowSkip ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={handleSkip}
            >
              {t('thread.skip')}
            </Button>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="default"
          disabled={busy || (selectedIds.length === 0 && !writeIn.trim())}
          onClick={handleSubmit}
        >
          {t('thread.submitAnswer')}
        </Button>
      </div>
    </div>
  );
}
