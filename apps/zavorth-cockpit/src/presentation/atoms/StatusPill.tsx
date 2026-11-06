import React from 'react';

export type StatusTone = 'emerald' | 'amber' | 'rose' | 'slate' | 'cyan';

export interface StatusPillProps {
  readonly label: string;
  readonly tone?: StatusTone;
  readonly dot?: boolean;
  readonly className?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  label,
  tone = 'emerald',
  dot = true,
  className = '',
}) => {
  const getToneClasses = () => {
    switch (tone) {
      case 'amber':
        return {
          bg: 'bg-amber-500/10 border-amber-500/25 text-amber-300',
          dot: 'bg-amber-400',
        };
      case 'rose':
        return {
          bg: 'bg-rose-500/10 border-rose-500/25 text-rose-300',
          dot: 'bg-rose-400',
        };
      case 'cyan':
        return {
          bg: 'bg-cyan-500/10 border-cyan-500/25 text-cyan-300',
          dot: 'bg-cyan-400',
        };
      case 'slate':
        return {
          bg: 'bg-slate-500/10 border-slate-500/25 text-slate-300',
          dot: 'bg-slate-400',
        };
      case 'emerald':
      default:
        return {
          bg: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300',
          dot: 'bg-emerald-400',
        };
    }
  };

  const current = getToneClasses();

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${current.bg} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${current.dot}`} />}
      <span>{label}</span>
    </span>
  );
};
