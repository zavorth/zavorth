import React, { useState } from 'react';
import {
  IconExternalLink,
  IconArrowsMaximize,
  IconMinus,
  IconSparkles,
  IconPlayerPlay,
  IconPlayerPause,
} from '@tabler/icons-react';

export interface McpToolWidgetProps {
  readonly serverName?: string;
  readonly toolName?: string;
  readonly promptDescription?: string;
  readonly modelName?: string;
  readonly initialStatus?: 'in_progress' | 'complete';
}

export const McpToolWidget: React.FC<McpToolWidgetProps> = ({
  serverName = 'Higgsfield',
  toolName = 'Generate image',
  promptDescription = 'Animated loop of a chubby cartoon mallard duck standing on a grassy pond bank, flapping its wings frantically and hopping, trying hard to take off but only lifting a few inches before plopping.',
  modelName = 'GPT Image 2.0',
  initialStatus = 'in_progress',
}) => {
  const [status, setStatus] = useState<'in_progress' | 'complete'>(initialStatus);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="w-full bg-[#1b1a20] border border-[#2b2a34] rounded-2xl overflow-hidden shadow-2xl my-2 select-none transition-all">
      {/* MCP Header Bar (Claude Desktop Exact) */}
      <div className="px-4 py-2.5 border-b border-[#262530] flex items-center justify-between text-[12px] bg-[#1e1d24]">
        <div className="flex items-center gap-2">
          <span className="text-[#f0edf5] font-medium">Widget from {serverName}</span>
          <span className="text-[#8e8b9a]">{toolName}</span>
        </div>

        <div className="flex items-center gap-2 text-[#787584]">
          <button
            className="p-1 hover:text-[#f0edf5] hover:bg-[#282732] rounded transition-colors"
            title="Open in new window"
          >
            <IconExternalLink size={14} />
          </button>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 hover:text-[#f0edf5] hover:bg-[#282732] rounded transition-colors"
            title="Maximize"
          >
            <IconArrowsMaximize size={14} />
          </button>
          <button
            className="p-1 hover:text-[#f0edf5] hover:bg-[#282732] rounded transition-colors"
            title="Minimize"
          >
            <IconMinus size={14} />
          </button>
        </div>
      </div>

      {/* Main Interactive Generative Canvas Frame */}
      <div
        className={`relative w-full ${
          isExpanded ? 'h-[440px]' : 'h-[280px]'
        } bg-[#121115] overflow-hidden flex flex-col justify-between p-4 transition-all duration-300`}
      >
        {/* Ambient Subtle Generative Shimmer / Glow */}
        <div className="absolute inset-0 bg-gradient-to-tr from-[#16141d] via-[#1a1824] to-[#121117] opacity-80" />
        
        {/* Subtle Scanline Grid Backdrop */}
        <div
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255, 255, 255, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.1) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        {/* Top Floating Badge Bar */}
        <div className="relative z-10 flex items-center justify-between">
          <button
            onClick={() => setStatus(status === 'in_progress' ? 'complete' : 'in_progress')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border shadow-md transition-all cursor-pointer ${
              status === 'in_progress'
                ? 'bg-[#332717] border-[#4d3a20] text-[#fcd34d]'
                : 'bg-[#1a2d1e] border-[#294a2f] text-[#4ade80]'
            }`}
            title="Click to toggle status preview"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'in_progress' ? 'bg-[#fcd34d] animate-pulse' : 'bg-[#4ade80]'
              }`}
            />
            <span>{status === 'in_progress' ? 'In progress' : 'Ready · 60 frames'}</span>
          </button>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1e1d24]/80 backdrop-blur-md border border-[#2b2a34] text-[10.5px] font-mono text-[#a09da8]">
            <IconSparkles size={12} className="text-[#c084fc]" />
            <span>Higgsfield AOT</span>
          </div>
        </div>

        {/* Center Canvas Preview: Elegant Cinematic Rendering Stage */}
        <div className="relative z-10 self-center my-auto flex flex-col items-center justify-center gap-3 text-center">
          {status === 'in_progress' ? (
            <div className="flex flex-col items-center gap-3">
              {/* Animated Generative Orb / Waveform */}
              <div className="relative w-16 h-16 rounded-2xl bg-[#1e1d26] border border-[#323040] flex items-center justify-center shadow-xl">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-[#e5a93c]/10 to-[#c084fc]/10 animate-pulse" />
                <span className="text-3xl filter drop-shadow-md">🦆</span>
              </div>

              {/* Progress Text & Dynamic Frame Bar */}
              <div className="flex flex-col items-center gap-1.5">
                <span className="text-[12px] font-mono text-[#c4c1d2] font-medium">
                  Rendering diffusion frames (24/60)
                </span>
                <div className="w-48 h-1 rounded-full bg-[#262430] overflow-hidden">
                  <div className="w-[40%] h-full bg-gradient-to-r from-[#e5a93c] to-[#c084fc] rounded-full animate-pulse" />
                </div>
                <span className="text-[10.5px] font-mono text-[#6e6b78]">
                  Sampling steps: 28/35 · Latency 1.2s
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="relative group cursor-pointer">
                <div className="w-20 h-20 rounded-2xl bg-[#1e1d26] border border-[#323040] flex items-center justify-center shadow-2xl">
                  <span className="text-4xl filter drop-shadow-lg">🦆</span>
                </div>
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="absolute inset-0 bg-black/40 rounded-2xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  {isPlaying ? (
                    <IconPlayerPause size={20} className="text-white" />
                  ) : (
                    <IconPlayerPlay size={20} className="text-white" />
                  )}
                </button>
              </div>
              <span className="text-[11.5px] font-mono text-[#4ade80]">
                Generation finalized (4.2MB GIF)
              </span>
            </div>
          )}
        </div>

        {/* Bottom Metadata Inside Canvas (Claude Desktop Exact) */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-[#787584] select-none pt-2 border-t border-white/[0.04]">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[#a09da8]">{modelName}</span>
            <span>👁 1k</span>
            <span>⤢ 1:1</span>
            <span>24 fps</span>
          </div>

          <span className="font-mono text-[10px] text-[#555260]">
            ID: hg-90681604
          </span>
        </div>
      </div>

      {/* Description / Caption Bar Underneath Canvas (Claude Desktop Exact) */}
      <div className="p-3.5 border-t border-[#262530] text-[12.5px] leading-relaxed text-[#8e8b9a] bg-[#1a191f]">
        {promptDescription}
      </div>
    </div>
  );
};
