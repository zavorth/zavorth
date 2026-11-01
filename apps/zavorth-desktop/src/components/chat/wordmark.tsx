import type { CSSProperties } from 'react'

import { prefersReducedMotion } from '@/hooks/use-media-query'
import { cn } from '@/lib/utils'

/**
 * The oversized display lettering of an empty chat — the Collapse face that
 * writes "ZAVORTH" across a fresh draft, and a bot's name across its own
 * empty chat.
 *
 * Sized through `.fit-text` container queries with double-span width references.
 * Features an ethereal ascending luminescence where glyphs dissolve and re-emerge
 * vertically without artificial box filters or halos.
 */
export function Wordmark({
  className,
  ethereal = true,
  fitMax = '6rem',
  fitMin = '3.5rem',
  text,
  width = 'calc(100% - 1rem)'
}: {
  className?: string
  /** Whether to apply ethereal vertical dissipation & luminescence animation to glyphs. */
  ethereal?: boolean
  /** Ceiling for the fitted font size, as a CSS length. */
  fitMax?: string
  /** Floor for the fitted font size, as a CSS length. */
  fitMin?: string
  text: string
  /** How much of the column the lettering spans. */
  width?: string
}) {
  const reduce = prefersReducedMotion()

  return (
    <>
      <style>{`
        @keyframes zavorth-ethereal-ascend {
          0% {
            background-position: 50% 100%;
          }
          50% {
            background-position: 50% 0%;
          }
          100% {
            background-position: 50% -100%;
          }
        }
        .zavorth-ethereal-glyph {
          background: linear-gradient(
            180deg,
            rgba(15, 23, 42, 0.22) 0%,
            rgba(15, 23, 42, 0.95) 28%,
            #0f172a 50%,
            rgba(0, 184, 112, 0.85) 68%,
            rgba(15, 23, 42, 0.22) 100%
          );
          background-size: 100% 250%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: zavorth-ethereal-ascend 8s ease-in-out infinite;
        }
        .dark .zavorth-ethereal-glyph {
          background: linear-gradient(
            180deg,
            rgba(255, 255, 255, 0.25) 0%,
            rgba(255, 255, 255, 0.98) 28%,
            #ffffff 50%,
            rgba(0, 232, 143, 0.85) 68%,
            rgba(255, 255, 255, 0.25) 100%
          );
          background-size: 100% 250%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: zavorth-ethereal-ascend 8s ease-in-out infinite;
        }
      `}</style>
      <p
        aria-label={text}
        className={cn(
          'wordmark fit-text mx-auto select-none tracking-[0.08em]',
          !ethereal && 'text-midground mix-blend-plus-lighter dark:text-foreground/90',
          className
        )}
        style={
          {
            '--fit-min': fitMin,
            ...(fitMax ? { '--fit-max': fitMax } : {}),
            width
          } as CSSProperties
        }
      >
        <span>
          <span className={cn(ethereal && !reduce && 'zavorth-ethereal-glyph')}>{text}</span>
        </span>
        <span aria-hidden="true">{text}</span>
      </p>
    </>
  )
}
