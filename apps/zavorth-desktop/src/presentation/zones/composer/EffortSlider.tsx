import React from 'react';
import { IconRotate2 } from '@tabler/icons-react';

export interface EffortStep {
  readonly id: string;
  readonly label: string;
  readonly tokensHint: string;
}

export const EFFORT_STEPS: readonly EffortStep[] = [
  {
    id: 'Low',
    label: 'Low',
    tokensHint: '~1k tokens',
  },
  {
    id: 'Medium',
    label: 'Medium',
    tokensHint: '~4k tokens',
  },
  {
    id: 'High',
    label: 'High',
    tokensHint: '~16k tokens',
  },
  {
    id: 'Max',
    label: 'Max',
    tokensHint: '~64k tokens',
  },
];

export interface EffortSliderProps {
  readonly currentEffort: string;
  readonly onChangeEffort: (effort: string) => void;
  readonly onReset?: () => void;
}

export const EffortSlider: React.FC<EffortSliderProps> = ({
  currentEffort,
  onChangeEffort,
  onReset,
}) => {
  const currentIndex = Math.max(
    0,
    EFFORT_STEPS.findIndex((s) => s.id.toLowerCase() === currentEffort.toLowerCase())
  );
  const activeStep = EFFORT_STEPS[currentIndex] ?? EFFORT_STEPS[2];

  // Percentage from 0% to 100%
  const percent = (currentIndex / (EFFORT_STEPS.length - 1)) * 100;

  // Dynamic gradient matching Codex Desktop (Compact)
  const getGradient = () => {
    switch (currentIndex) {
      case 0:
        return 'linear-gradient(90deg, #38bdf8, #3b82f6)';
      case 1:
        return 'linear-gradient(90deg, #3b82f6, #4f46e5)';
      case 2:
        return 'linear-gradient(90deg, #3b82f6, #6366f1, #a855f7)';
      case 3:
      default:
        return 'linear-gradient(90deg, #4f46e5, #9333ea, #ec4899)';
    }
  };

  const getGlow = () => {
    switch (currentIndex) {
      case 0:
        return '0 0 8px rgba(56, 189, 248, 0.3)';
      case 1:
        return '0 0 10px rgba(59, 130, 246, 0.35)';
      case 2:
        return '0 0 12px rgba(168, 85, 247, 0.4)';
      case 3:
      default:
        return '0 0 14px rgba(236, 72, 153, 0.45)';
    }
  };

  return (
    <div className="flex flex-col gap-1.5 p-2 bg-[#16151f] rounded-lg border border-[#272635] shadow-md">
      {/* Header: Title and Token Hint (Compact) */}
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[11.5px] font-semibold text-[#f4f4f5] tracking-tight">
            {activeStep.label}
          </span>
          <span className="text-[9.5px] text-[#71717a] font-mono">
            {activeStep.tokensHint}
          </span>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="p-0.5 text-[#656372] hover:text-[#f4f4f5] transition-colors rounded cursor-pointer"
            title="Reset to default effort"
          >
            <IconRotate2 size={11} />
          </button>
        )}
      </div>

      {/* Compact Pill Slider Track (Codex Desktop) */}
      <div className="relative h-5 w-full bg-[#22212d] rounded-full p-0.5 flex items-center select-none cursor-pointer overflow-hidden border border-[#2f2e3d]">
        {/* Active Filled Glowing Gradient Pill */}
        <div
          className="h-full rounded-full transition-all duration-180"
          style={{
            width: `${Math.max(percent, 18)}%`,
            background: getGradient(),
            boxShadow: getGlow(),
          }}
        />

        {/* Step Marker Dots */}
        <div className="absolute inset-x-0 inset-y-0 flex items-center justify-between px-2.5 pointer-events-none z-10">
          {EFFORT_STEPS.map((step, idx) => (
            <div
              key={step.id}
              className={`w-1 h-1 rounded-full transition-colors duration-150 ${
                idx <= currentIndex ? 'bg-white/90' : 'bg-[#4a475a]'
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
          <div className="w-4 h-4 rounded-full bg-white shadow-[0_1px_5px_rgba(0,0,0,0.5)] border border-white/90" />
        </div>

        {/* Interactive Click Zones for the 4 Steps */}
        <div className="absolute inset-0 flex z-30">
          {EFFORT_STEPS.map((step) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onChangeEffort(step.id)}
              className="flex-1 h-full cursor-pointer focus:outline-none"
              title={`${step.label} (${step.tokensHint})`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
