import React from 'react';
import { IconRotate2 } from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';

export interface EffortStep {
  readonly id: string;
  /**
   * The thinking level the Gateway stores for the session.
   *
   * The value belongs to the gateway's canonical vocabulary; the label is the
   * desktop's own wording.
   */
  readonly value: string;
  /** Catalogue key for the desktop's display label. */
  readonly labelKey: MessageKey;
  /** Technical token hint; it is not a usage or telemetry measurement. */
  readonly tokensHint: string;
}

export const EFFORT_STEPS: readonly EffortStep[] = [
  {
    id: 'Low',
    value: 'low',
    labelKey: 'effort.option.low.label',
    tokensHint: '~1k tokens',
  },
  {
    id: 'Medium',
    value: 'medium',
    labelKey: 'effort.option.medium.label',
    tokensHint: '~4k tokens',
  },
  {
    id: 'High',
    value: 'high',
    labelKey: 'effort.option.high.label',
    tokensHint: '~16k tokens',
  },
  {
    id: 'Max',
    value: 'max',
    labelKey: 'effort.option.max.label',
    tokensHint: '~64k tokens',
  },
];

/**
 * The heat ramp — an ordinal scale from cool to hot.
 *
 * The ramp itself is a design-system role. Which step an effort level reaches
 * is this control's decision, and it is the only place that decides it.
 */
const HEAT_STOPS: readonly (readonly string[])[] = [
  ['--zv-alias-heat-1', '--zv-alias-heat-2'],
  ['--zv-alias-heat-2', '--zv-alias-heat-3'],
  ['--zv-alias-heat-2', '--zv-alias-heat-3', '--zv-alias-heat-4'],
  ['--zv-alias-heat-3', '--zv-alias-heat-4'],
];

const HEAT_GLOWS: readonly string[] = [
  '--zv-alias-glow-info',
  '--zv-alias-glow-accent-strong',
  '--zv-alias-glow-violet',
  '--zv-alias-glow-danger',
];

const HEAT_GLOW_BLUR_PX: readonly number[] = [8, 10, 12, 14];

export interface EffortSliderProps {
  /** The thinking level the gateway holds for the session. */
  readonly currentEffort: string;
  readonly onChangeEffort: (effort: string) => void;
  readonly onReset?: () => void;
}

export const EffortSlider: React.FC<EffortSliderProps> = ({
  currentEffort,
  onChangeEffort,
  onReset,
}) => {
  const t = useTranslator();
  const currentIndex = Math.max(
    0,
    EFFORT_STEPS.findIndex((s) => s.value === currentEffort)
  );
  const activeStep = EFFORT_STEPS[currentIndex] ?? EFFORT_STEPS[2];

  // Percentage from 0% to 100%
  const percent = (currentIndex / (EFFORT_STEPS.length - 1)) * 100;

  // The ramp follows the effort level: the further along, the hotter.
  const heatStops = HEAT_STOPS[currentIndex] ?? HEAT_STOPS[0];
  const heatGlow = HEAT_GLOWS[currentIndex] ?? HEAT_GLOWS[0];
  const heatGlowBlur = HEAT_GLOW_BLUR_PX[currentIndex] ?? HEAT_GLOW_BLUR_PX[0];
  const gradient = `linear-gradient(90deg, ${heatStops.map((token) => `var(${token})`).join(', ')})`;
  const glow = `0 0 ${heatGlowBlur}px var(${heatGlow})`;

  return (
    <div className="flex flex-col gap-1.5 p-2 bg-zv-canvas rounded-lg border border-zv-line shadow-zv-md">
      {/* Header: Title and Token Hint (Compact) */}
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[11.5px] font-semibold text-zv-primary tracking-tight">
            {t(activeStep.labelKey)}
          </span>
          <span className="text-[9.5px] text-zv-muted font-mono">
            {activeStep.tokensHint}
          </span>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="p-0.5 text-zv-muted hover:text-zv-primary transition-colors rounded cursor-pointer"
            aria-label={t('effort.slider.resetToDefault')}
            title={t('effort.slider.resetToDefault')}
          >
            <IconRotate2 size={11} />
          </button>
        )}
      </div>

      {/* Compact pill slider track */}
      <div className="relative h-5 w-full bg-zv-raised rounded-full p-0.5 flex items-center select-none cursor-pointer overflow-hidden border border-zv-line">
        {/* Active Filled Glowing Gradient Pill */}
        <div
          className="h-full rounded-full transition-all duration-180"
          style={{
            width: `${Math.max(percent, 18)}%`,
            background: gradient,
            boxShadow: glow,
          }}
        />

        {/* Step Marker Dots */}
        <div className="absolute inset-x-0 inset-y-0 flex items-center justify-between px-2.5 pointer-events-none z-10">
          {EFFORT_STEPS.map((step, idx) => (
            <div
              key={step.id}
              className={`w-1 h-1 rounded-full transition-colors duration-150 ${
                idx <= currentIndex ? 'bg-zv-inverse-surface/90' : 'bg-zv-overlay'
              }`}
            />
          ))}
        </div>

        {/* Floating White Thumb Knob (Compact 16px) */}
        <div
          className="absolute top-1/2 -translate-y-1/2 pointer-events-none transition-all duration-180 z-20"
          style={{
            left: `calc(${percent}% - ${percent === 100 ? '16px' : percent === 0 ? '0px' : '8px'})`,
          }}
        >
          <div className="w-4 h-4 rounded-full bg-zv-inverse-surface shadow-zv-sm border border-zv-inverse-surface/90" />
        </div>

        {/* Interactive Click Zones for the 4 Steps */}
        <div className="absolute inset-0 flex z-30">
          {EFFORT_STEPS.map((step) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onChangeEffort(step.value)}
              className="flex-1 h-full cursor-pointer focus:outline-none"
              title={`${t(step.labelKey)} (${step.tokensHint})`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
