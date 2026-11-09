import React from 'react';
import clsx from 'clsx';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'amber';
  readonly size?: 'sm' | 'md' | 'icon';
  readonly children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}) => {
  const baseClasses =
    'inline-flex items-center justify-center font-medium rounded transition-colors duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed';

  const variantClasses = {
    primary: 'bg-[#f4f4f5] text-[#18181b] hover:bg-[#e4e4e7]',
    secondary: 'bg-[#27272a] text-[#f4f4f5] border border-[#3f3f46] hover:bg-[#323236]',
    ghost: 'text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#27272a]',
    amber: 'bg-[#d97706] text-white hover:bg-[#b45309]',
  };

  const sizeClasses = {
    sm: 'text-xs px-2.5 py-1 gap-1.5',
    md: 'text-sm px-3 py-1.5 gap-2',
    icon: 'p-1.5 text-xs',
  };

  return (
    <button
      className={clsx(baseClasses, variantClasses[variant], sizeClasses[size], className)}
      {...props}
    >
      {children}
    </button>
  );
};
