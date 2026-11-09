import React, { useState } from 'react';
import {
  IconUser,
  IconCloud,
  IconChevronDown,
  IconCheck,
} from '@tabler/icons-react';

export interface EmptySessionViewProps {
  readonly onSelectEnvironment?: (env: string) => void;
  readonly activeEnv?: string;
  readonly onSelectWaitingSession?: () => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectEnvironment,
  activeEnv = 'programeai',
  onSelectWaitingSession,
}) => {
  const [selected, setSelected] = useState(activeEnv);
  const [isEnvListOpen, setIsEnvListOpen] = useState(false);

  const environments = [
    { id: 'programeai', label: 'programeai', type: 'user' },
    { id: 'default', label: 'Default', type: 'cloud' },
    { id: 'quantbrasil', label: 'quantbrasil', type: 'user' },
  ];

  const handleSelect = (env: string) => {
    setSelected(env);
    onSelectEnvironment?.(env);
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
      <div className="flex flex-col items-center gap-5 -translate-y-8 max-w-sm w-full">
        {/* Retro 8-Bit Pixel Mascot (Image 2 Parity) */}
        <div className="relative group cursor-pointer">
          <div className="w-14 h-14 rounded-2xl bg-[#1d1c24] border border-[#2d2c3a] flex items-center justify-center shadow-xl transition-transform group-hover:scale-105">
            <svg
              width="32"
              height="32"
              viewBox="0 0 16 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="filter drop-shadow-[0_0_8px_rgba(249,115,22,0.4)]"
            >
              {/* Retro 8-bit Invader / Mascot in Warm Orange */}
              <rect x="2" y="3" width="2" height="2" fill="#f97316" />
              <rect x="12" y="3" width="2" height="2" fill="#f97316" />
              <rect x="4" y="5" width="8" height="2" fill="#f97316" />
              <rect x="2" y="7" width="12" height="4" fill="#f97316" />
              <rect x="4" y="8" width="2" height="2" fill="#141316" />
              <rect x="10" y="8" width="2" height="2" fill="#141316" />
              <rect x="2" y="11" width="2" height="2" fill="#f97316" />
              <rect x="6" y="11" width="4" height="2" fill="#f97316" />
              <rect x="12" y="11" width="2" height="2" fill="#f97316" />
              <rect x="4" y="13" width="2" height="2" fill="#f97316" />
              <rect x="10" y="13" width="2" height="2" fill="#f97316" />
            </svg>
          </div>
        </div>

        {/* Center Environment Selection Card (Image 2 Parity) */}
        <div className="w-full bg-[#1c1b22] border border-[#2b2a36] rounded-2xl p-1.5 shadow-2xl flex flex-col gap-1 text-[12.5px]">
          {environments.map((env) => {
            const isCurrent = selected === env.id;
            return (
              <button
                key={env.id}
                onClick={() => handleSelect(env.id)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors text-left ${
                  isCurrent
                    ? 'bg-[#252430] text-[#f0edf5] font-medium'
                    : 'text-[#8e8b9a] hover:bg-[#201f28] hover:text-[#dedbe8]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {env.type === 'user' ? (
                    <IconUser size={14} className="text-[#6c6978]" />
                  ) : (
                    <IconCloud size={14} className="text-[#6c6978]" />
                  )}
                  <span>{env.label}</span>
                </div>
                {isCurrent && <IconCheck size={14} className="text-[#388bfd]" />}
              </button>
            );
          })}

          <button
            onClick={() => setIsEnvListOpen(!isEnvListOpen)}
            className="flex items-center justify-between px-3 py-1.5 text-[11.5px] text-[#6c6978] hover:text-[#a09da8] border-t border-[#252430] mt-0.5 transition-colors"
          >
            <span>Choose environment</span>
            <IconChevronDown size={12} />
          </button>
        </div>

        {/* Waiting Status Notification (Image 2 Parity) */}
        <div
          onClick={onSelectWaitingSession}
          className="flex items-center gap-2 text-[12px] text-[#8e8b9a] bg-[#1a1921] border border-[#282734] px-3.5 py-1.5 rounded-full shadow-md cursor-pointer hover:border-[#3d3b4e] hover:text-[#ededef] transition-all"
          title="Click to view ENG-400 Credits"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] animate-pulse" />
          <span className="text-[#e5a93c] font-medium">Waiting</span>
          <span className="text-[#f0edf5]">ENG-400 Credits</span>
          <span className="text-[#6c6978]">Asked a question</span>
        </div>
      </div>
    </div>
  );
};
