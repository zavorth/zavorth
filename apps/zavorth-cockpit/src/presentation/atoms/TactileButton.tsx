import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface TactileButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly icon?: React.ReactNode;
}

export const TactileButton: React.FC<TactileButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className = '',
  disabled,
  ...rest
}) => {
  const getVariantStyles = () => {
    switch (variant) {
      case 'primary':
        return 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold shadow-sm hover:shadow active:scale-[0.98]';
      case 'ghost':
        return 'bg-transparent hover:bg-white/5 text-slate-300 hover:text-white border-transparent';
      case 'danger':
        return 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/20 hover:border-rose-500/40';
      case 'secondary':
      default:
        return 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 hover:text-white border-white/[0.08] hover:border-white/[0.15] active:scale-[0.98]';
    }
  };

  const getSizeStyles = () => {
    switch (size) {
      case 'sm':
        return 'h-7 px-2.5 text-xs gap-1.5 rounded-md';
      case 'lg':
        return 'h-11 px-5 text-sm gap-2.5 rounded-xl';
      case 'md':
      default:
        return 'h-9 px-3.5 text-xs font-medium gap-2 rounded-lg';
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`inline-flex items-center justify-center border transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:pointer-events-none select-none ${getVariantStyles()} ${getSizeStyles()} ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children && <span>{children}</span>}
    </button>
  );
};
