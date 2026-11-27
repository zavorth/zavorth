import type { Icon } from '@tabler/icons-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

export interface CodiconProps extends React.HTMLAttributes<HTMLElement> {
  readonly name: string;
  readonly size?: number | string;
  readonly spinning?: boolean;
}

export function Codicon({ className, name, size, spinning, style, ...props }: CodiconProps) {
  return (
    <i
      aria-hidden="true"
      className={cn('codicon', `codicon-${name}`, spinning && 'codicon-modifier-spin', className)}
      style={{ ...(size != null && size !== '' ? { fontSize: size } : {}), ...style }}
      {...props}
    />
  );
}

export function codiconIcon(name: string): Icon {
  function CodiconIcon({ className }: { className?: string }) {
    return <Codicon aria-hidden className={cn('leading-none', className)} name={name} size="1em" />;
  }

  CodiconIcon.displayName = `Codicon(${name})`;
  return CodiconIcon as Icon;
}
