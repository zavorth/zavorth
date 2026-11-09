import React from 'react';
import clsx from 'clsx';

export interface CardProps {
  readonly title?: React.ReactNode;
  readonly action?: React.ReactNode;
  readonly children: React.ReactNode;
  readonly className?: string;
}

export const Card: React.FC<CardProps> = ({
  title,
  action,
  children,
  className,
}) => {
  return (
    <div
      className={clsx(
        'bg-[#202023] border border-[#27272a] rounded-md overflow-hidden text-xs',
        className
      )}
    >
      {(title || action) && (
        <div className="flex items-center justify-between px-3 py-2 border-b border-[#27272a] bg-[#1c1c1f]">
          {title && <span className="font-medium text-[#f4f4f5]">{title}</span>}
          {action && <div>{action}</div>}
        </div>
      )}
      <div className="p-3">{children}</div>
    </div>
  );
};
