import { memo, useMemo } from 'react'

import { ansiColorClass, hasAnsiCodes, parseAnsi } from '@/lib/ansi'
import { cn } from '@/lib/utils'

export interface AnsiTextProps {
  className?: string
  text: string
}

export const AnsiText = memo(({ className, text }: AnsiTextProps) => {
  const parsedSegments = useMemo(() => {
    return hasAnsiCodes(text) ? parseAnsi(text) : null
  }, [text])

  if (!parsedSegments) {
    return <span className={className}>{text}</span>
  }

  return (
    <span className={className}>
      {parsedSegments.map((segment, index) => {
        const textStyleClass = cn(
          segment.bold && 'font-semibold',
          segment.fg && ansiColorClass(segment.fg)
        )

        return (
          <span className={textStyleClass} key={`ansi-segment-${index}`}>
            {segment.text}
          </span>
        )
      })}
    </span>
  )
})
