import React, { useState } from 'react';
import {
  IconShieldCheck,
  IconSparkles,
  IconCheck,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { StudioCritiqueFinding } from '../../../../core/studio/StudioContracts';

export interface StudioCritiqueTabProps {
  readonly score: number;
  readonly findings: readonly StudioCritiqueFinding[];
  readonly onAutoFix: () => void;
}

export const StudioCritiqueTab: React.FC<StudioCritiqueTabProps> = ({
  score,
  findings,
  onAutoFix,
}) => {
  const t = useTranslator();
  const [isAuditing, setIsAuditing] = useState<boolean>(false);

  const handleRunAutoFix = () => {
    setIsAuditing(true);
    try {
      onAutoFix();
    } finally {
      setIsAuditing(false);
    }
  };

  return (
    <div data-testid="studio-critique-tab" className="flex-1 p-6 overflow-y-auto bg-zv-canvas flex flex-col gap-6 text-[12px] select-text">
      <div className="p-6 rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm flex items-center justify-between">
        <div className="flex items-center gap-5">
          <div className="relative size-20 flex items-center justify-center shrink-0">
            <div
              className="size-full rounded-full transition-all duration-500 ease-out"
              style={{
                background: `conic-gradient(var(--color-zv-success) ${score}%, var(--color-zv-sunken) ${score}%)`,
                mask: 'radial-gradient(circle, transparent 62%, #000 63%)',
                WebkitMask: 'radial-gradient(circle, transparent 62%, #000 63%)',
              }}
            />
            <span className="absolute text-[18px] font-bold font-mono text-zv-success">
              {score}%
            </span>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-[16px] font-bold text-zv-primary">{t('studio.critique.governanceTitle')}</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-zv-success-soft text-zv-success border border-zv-line-success/30 uppercase font-semibold">
                {score === 100 ? t('studio.critique.compliant') : t('studio.critique.needsAutoFix')}
              </span>
            </div>
            <p className="text-[12px] text-zv-muted leading-relaxed max-w-xl">
              Deterministic static audit verifying color contrast ratios, touch hitbox boundaries (44x44px), monotonic heading nesting, and declared document language tags with 0 LLM inference tokens.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunAutoFix}
          disabled={isAuditing || score === 100}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[12px] font-semibold transition-all cursor-pointer ${
            score === 100
              ? 'bg-zv-sunken text-zv-muted border border-zv-line cursor-default'
              : 'bg-zv-success-solid hover:bg-zv-success-bright text-white shadow-zv-md'
          }`}
        >
          <IconSparkles size={14} className={isAuditing ? 'animate-spin' : ''} />
          <span>{isAuditing ? t('studio.critique.applyingFixes') : score === 100 ? t('studio.critique.certified') : t('studio.critique.autoFixZero')}</span>
        </button>
      </div>

      <div>
        <h3 className="text-[13.5px] font-semibold text-zv-primary mb-3 flex items-center gap-2">
          <IconShieldCheck size={16} className="text-zv-accent" />
          <span>{t('studio.critique.matrixTitle')}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {findings.map((f) => (
            <div
              key={f.id}
              className="p-4 rounded-xl bg-zv-raised border border-zv-line flex items-start justify-between gap-3 shadow-xs"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 size-5 rounded-full bg-zv-success-soft border border-zv-line-success/30 flex items-center justify-center shrink-0">
                  <IconCheck size={12} className="text-zv-success" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-zv-primary text-[12.5px]">{f.rule}</span>
                    <span className="font-mono text-[10px] text-zv-muted bg-zv-sunken px-1.5 py-0.2 rounded border border-zv-line">
                      {f.wcagCriterion}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-zv-muted mt-1 leading-relaxed">{f.description}</p>
                </div>
              </div>

              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold shrink-0 ${
                  f.passes
                    ? 'text-zv-success bg-zv-success-soft'
                    : 'text-zv-danger bg-zv-danger-soft'
                }`}
              >
                {f.passes ? 'PASSED' : 'FAILED'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
