import React, { useState } from 'react';
import { IconRotate2 } from '@tabler/icons-react';

export interface EffortStep {
  readonly id: string;
  readonly label: string;
  readonly tokensHint: string;
  readonly description: string;
}

export const EFFORT_STEPS: readonly EffortStep[] = [
  {
    id: 'Low',
    label: 'Low',
    tokensHint: '~1k tokens budget',
    description: 'Quick reasoning for minor edits',
  },
  {
    id: 'Medium',
    label: 'Medium',
    tokensHint: '~4k tokens budget',
    description: 'Balanced multi-step analysis',
  },
  {
    id: 'High',
    label: 'High',
    tokensHint: '~16k tokens budget',
    description: 'Deep architectural verification',
  },
  {
    id: 'Max',
    label: 'Max',
    tokensHint: '~64k tokens budget',
    description: 'Exhaustive thinking for complex challenges',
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
  // Find current index
  const currentIndex = Math.max(
    0,
    EFFORT_STEPS.findIndex((s) => s.id.toLowerCase() === currentEffort.toLowerCase())
  );
  const activeStep = EFFORT_STEPS[currentIndex] ?? EFFORT_STEPS[2]; // Default High

  // Compute gradient and track percentage
  const percent = (currentIndex / (EFFORT_STEPS.length - 1)) * 100;

  // Dynamic gradient based on effort level
  const getGradient = () => {
    switch (currentIndex) {
      case 0: // Low
        return 'linear-gradient(90deg, #38bdf8, #3b82f6)';
      case 1: // Medium
        return 'linear-gradient(90deg, #3b82f6, #6366f1)';
      case 2: // High
        return 'linear-gradient(90deg, #3b82f6, #6366f1, #a855f7)';
      case 3: // Max / Extra alto
      default:
        return 'linear-gradient(90deg, #6366f1, #a855f7, #ec4899)';
    }
  };

  const getGlow = () => {
    switch (currentIndex) {
      case 0:
        return '0 0 12px rgba(56, 189, 248, 0.35)';
      case 1:
        return '0 0 14px rgba(59, 130, 246, 0.4)';
      case 2:
        return '0 0 16px rgba(168, 85, 247, 0.45)';
      case 3:
      default:
        return '0 0 20px rgba(236, 72, 153, 0.55)';
    }
  };

  return (
    <div className="flex flex-col gap-2 p-2.5 bg-[#14131a] rounded-xl border border-[#23222e]">
      {/* Header: Title and Token Hint */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col">
          <span className="text-[12.5px] font-medium text-[#ededef] tracking-tight">
            {activeStep.label}
          </span>
          <span className="text-[10px] text-[#71717a] font-mono">
            {activeStep.tokensHint}
          </span>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="p-1 text-[#656372] hover:text-[#ededef] transition-colors rounded cursor-pointer"
            title="Reset to default effort"
          >
            <IconRotate2 size={13} />
          </button>
        )}
      </div>

      {/* Interactive Slider Track (Codex Images 3 & 4) */}
      <div className="relative py-2 select-none">
        {/* Background Inactive Rail */}
        <div className="w-full h-3 bg-[#1e1d27] rounded-full relative overflow-hidden">
          {/* Active Glowing Filled Gradient */}
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{
              width: `${Math.max(percent, 8)}%`,
              background: getGradient(),
              boxShadow: getGlow(),
            }}
          />
        </div>

        {/* Step Marker Dots */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-between px-1 pointer-events-none">
          {EFFORT_STEPS.map((step, idx) => (
            <div
              key={step.id}
              className={`w-1.5 h-1.5 rounded-full transition-all duration-150 ${
                idx <= currentIndex ? 'bg-white shadow-xs' : 'bg-[#323140]'
              }`}
            />
          ))}
        </div>

        {/* Clickable Overlay Steps */}
        <div className="absolute inset-0 flex justify-between">
          {EFFORT_STEPS.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              onClick={() => onChangeEffort(step.id)}
              className="w-1/4 h-full cursor-pointer flex items-center justify-center focus:outline-none"
              title={`${step.label} (${step.tokensHint})`}
            />
          ))}
        </div>

        {/* Draggable/Animated Floating Thumb Knob */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none transition-all duration-200"
          style={{ left: `${percent}%` }}
        >
          <div className="w-4.5 h-4.5 rounded-full bg-white shadow-lg border border-white/80" />
        </div>
      </div>

      {/* Helper Description */}
      <div className="flex items-center justify-between text-[10px] text-[#656372]">
        <span>Low</span>
        <span className="text-[#8e8b9d]">{activeStep.description}</span>
        <span>Max</span>
      </div>
    </div>
  );
};
