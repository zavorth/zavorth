import React from 'react';

export interface ToolLoadingIndicatorProps {
  readonly toolId?: string;
  readonly toolAction?: string;
}

export const ToolLoadingIndicator: React.FC<ToolLoadingIndicatorProps> = ({
  toolId = '90681604-3617-47a7-af8c-4cca4ab27c02',
  toolAction = 'generate image, poll_status',
}) => {
  return (
    <div className="flex items-center gap-2 text-[12px] font-mono text-[#787584] select-none py-1">
      {/* Animated Triple Pulse Dots */}
      <div className="flex items-center gap-0.5 text-[#e5a93c] text-[13px] leading-none shrink-0 font-sans">
        <span className="animate-pulse">●</span>
        <span className="animate-pulse delay-150">●</span>
        <span className="animate-pulse delay-300">●</span>
      </div>

      <div className="truncate text-[#807d8d]">
        <span>Loading tools </span>
        <span className="text-[#a09da8]">{toolId}</span>
        <span>: {toolAction}...</span>
      </div>
    </div>
  );
};
