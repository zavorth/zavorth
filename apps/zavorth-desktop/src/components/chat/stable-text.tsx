import { cn } from '@/lib/utils'

export interface StableTextProps {
  children: string
  className?: string
}

export function StableText({ children, className }: StableTextProps) {
  return (
    <span className={cn('inline-flex', className)}>
      {children.split('').map((char, index) => (
        <span className="inline-block w-[1ch] text-center" key={index}>
          {char}
        </span>
      ))}
    </span>
  )
}
