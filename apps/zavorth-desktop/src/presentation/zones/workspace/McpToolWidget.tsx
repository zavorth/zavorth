import React, { useState } from 'react';
import {
  IconExternalLink,
  IconArrowsMaximize,
  IconMinus,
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

  return (
    <div className="w-full bg-[#18171d] border border-[#26252f] rounded-xl overflow-hidden my-2 select-none transition-all">
      {/* Sleek Integrated Header Bar (Claude Desktop Exact) */}
      <div className="h-7 px-3 border-b border-[#222129] flex items-center justify-between text-[11.5px] bg-[#1a1920]/80">
        <div className="flex items-center gap-1.5">
          <span className="text-[#d8d5e2] font-medium">Widget from {serverName}</span>
          <span className="text-[#6c6978]">{toolName}</span>
        </div>

        <div className="flex items-center gap-1 text-[#6c6978]">
          <button
            className="p-1 hover:text-[#d8d5e2] rounded transition-colors"
            title="Open in new window"
          >
            <IconExternalLink size={12} />
          </button>
          <button
            className="p-1 hover:text-[#d8d5e2] rounded transition-colors"
            title="Maximize"
          >
            <IconArrowsMaximize size={12} />
          </button>
          <button
            className="p-1 hover:text-[#d8d5e2] rounded transition-colors"
            title="Minimize"
          >
            <IconMinus size={12} />
          </button>
        </div>
      </div>

      {/* Seamless Integrated Media Canvas */}
      <div className="relative w-full h-[190px] bg-[#111014] overflow-hidden flex flex-col justify-between p-3">
        {/* Subtle Ambient Film Grain / Vignette */}
        <div className="absolute inset-0 bg-radial from-transparent via-[#111014]/40 to-[#0d0c10] pointer-events-none" />

        {/* Top Floating Discreet Status Chip */}
        <div className="relative z-10 flex items-center justify-between">
          <button
            onClick={() => setStatus(status === 'in_progress' ? 'complete' : 'in_progress')}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium transition-all ${
              status === 'in_progress'
                ? 'bg-[#262217] border border-[#3d3420] text-[#e0a842]'
                : 'bg-[#18261b] border border-[#25402a] text-[#4ade80]'
            }`}
            title="Toggle status"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'in_progress' ? 'bg-[#e0a842] animate-pulse' : 'bg-[#4ade80]'
              }`}
            />
            <span>{status === 'in_progress' ? 'In progress' : 'Ready'}</span>
          </button>

          <span className="text-[10px] font-mono text-[#585564]">
            ID: hg-90681604
          </span>
        </div>

        {/* Center Canvas Preview: Minimal, Realistic Generative Stage */}
        <div className="relative z-10 self-center my-auto flex flex-col items-center justify-center gap-2 text-center">
          {status === 'in_progress' ? (
            <div className="flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-[#1a1922] border border-[#282736] flex items-center justify-center shadow-md">
                <span className="text-xl">🦆</span>
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-[11px] font-mono text-[#8a8798]">
                  Rendering diffusion frames (24/60)
                </span>
                <div className="w-32 h-0.5 rounded-full bg-[#201f2a] overflow-hidden">
                  <div className="w-[40%] h-full bg-[#c4923b] rounded-full animate-pulse" />
                </div>
              </div>
            </div>
          ) : (
            <div className="relative group cursor-pointer">
              <div className="w-12 h-12 rounded-xl bg-[#1a1922] border border-[#282736] flex items-center justify-center shadow-lg">
                <span className="text-2xl">🦆</span>
              </div>
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className="absolute inset-0 bg-black/40 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                {isPlaying ? (
                  <IconPlayerPause size={14} className="text-white" />
                ) : (
                  <IconPlayerPlay size={14} className="text-white" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Bottom Metadata Inside Canvas (Minimal & Discreet) */}
        <div className="relative z-10 flex items-center justify-between text-[10.5px] text-[#636070] select-none">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[#8a8798]">{modelName}</span>
            <span>👁 1k</span>
            <span>⤢ 1:1</span>
          </div>

          <span className="font-mono text-[10px] text-[#585564]">24 fps</span>
        </div>
      </div>

      {/* Caption Description Underneath */}
      <div className="p-2.5 border-t border-[#222129] text-[11.5px] leading-relaxed text-[#827f8e] bg-[#18171d]">
        {promptDescription}
      </div>
    </div>
  );
};
