import React from 'react';
import clsx from 'clsx';

export interface BadgeProps {
  readonly variant?: 'neutral' | 'amber' | 'emerald' | 'cyan' | 'rose';
  readonly children: React.ReactNode;
  readonly className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  children,
  className,
}) => {
  const variantClasses = {
    neutral: 'bg-[#27272a] text-[#a1a1aa] border border-[#3f3f46]',
    amber: 'bg-[#451a03]/60 text-[#fbbf24] border border-[#d97706]/40',
    emerald: 'bg-[#064e3b]/60 text-[#34d399] border border-[#10b981]/40',
    cyan: 'bg-[#164e63]/60 text-[#22d3ee] border border-[#06b6d4]/40',
    rose: 'bg-[#881337]/60 text-[#fb7185] border border-[#f43f5e]/40',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium tracking-tight',
        variantClasses[variant],
        className
      )}
    >
      {children}
    </span>
  );
};
