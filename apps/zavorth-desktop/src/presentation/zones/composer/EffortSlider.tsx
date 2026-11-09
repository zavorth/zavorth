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
    tokensHint: '~1k tokens reasoning budget',
  },
  {
    id: 'Medium',
    label: 'Medium',
    tokensHint: '~4k tokens reasoning budget',
  },
  {
    id: 'High',
    label: 'High',
    tokensHint: '~16k tokens reasoning budget',
  },
  {
    id: 'Max',
    label: 'Max',
    tokensHint: '~64k tokens reasoning budget',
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

  // Dynamic gradient matching Codex Desktop (Image 3: Blue to Violet, Image 4: Radiant Purple-Magenta)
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
        return '0 0 14px rgba(56, 189, 248, 0.4)';
      case 1:
        return '0 0 16px rgba(59, 130, 246, 0.45)';
      case 2:
        return '0 0 18px rgba(168, 85, 247, 0.5)';
      case 3:
      default:
        return '0 0 24px rgba(236, 72, 153, 0.6)';
    }
  };

  return (
    <div className="flex flex-col gap-2.5 p-3 bg-[#191822] rounded-xl border border-[#2b2a3a] shadow-xl">
      {/* Header: Title and Token Hint (Codex Desktop Style) */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col">
          <span className="text-[13px] font-semibold text-[#f4f4f5] tracking-tight">
            {activeStep.label}
          </span>
          <span className="text-[10.5px] text-[#8e8b9d] font-mono">
            {activeStep.tokensHint}
          </span>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="p-1 text-[#716e7e] hover:text-[#f4f4f5] transition-colors rounded-md cursor-pointer"
            title="Reset to default effort"
          >
            <IconRotate2 size={13} />
          </button>
        )}
      </div>

      {/* Pill Slider Track (Codex Desktop Images 3 & 4) */}
      <div className="relative h-7 w-full bg-[#272635] rounded-full p-0.5 flex items-center select-none cursor-pointer overflow-hidden border border-[#353347]">
        {/* Active Filled Glowing Gradient Pill */}
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{
            width: `${Math.max(percent, 22)}%`,
            background: getGradient(),
            boxShadow: getGlow(),
          }}
        />

        {/* Step Marker Dots (Evenly Distributed) */}
        <div className="absolute inset-x-0 inset-y-0 flex items-center justify-between px-3 pointer-events-none z-10">
          {EFFORT_STEPS.map((step, idx) => (
            <div
              key={step.id}
              className={`w-1.5 h-1.5 rounded-full transition-colors duration-150 ${
                idx <= currentIndex ? 'bg-white/90 shadow-sm' : 'bg-[#555268]'
              }`}
            />
          ))}
        </div>

        {/* Floating White Thumb Knob (Inside Track) */}
        <div
          className="absolute top-1/2 -translate-y-1/2 pointer-events-none transition-all duration-200 z-20"
          style={{
            left: `calc(${percent}% - ${percent === 100 ? '24px' : percent === 0 ? '0px' : '12px'})`,
          }}
        >
          <div className="w-5.5 h-5.5 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.6)] border border-white/90" />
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
