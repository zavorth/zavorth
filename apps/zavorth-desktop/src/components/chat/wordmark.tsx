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
            background-position: 50% 120%;
          }
          50% {
            background-position: 50% 20%;
          }
          100% {
            background-position: 50% -80%;
          }
        }
        .zavorth-ethereal-glyph {
          background: linear-gradient(
            180deg,
            rgba(15, 23, 42, 0.08) 0%,
            rgba(15, 23, 42, 0.38) 20%,
            rgba(15, 23, 42, 0.88) 42%,
            rgba(0, 184, 112, 0.75) 58%,
            rgba(2, 132, 199, 0.35) 74%,
            rgba(15, 23, 42, 0.12) 90%,
            rgba(15, 23, 42, 0.04) 100%
          );
          background-size: 100% 260%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 0 26px rgba(0, 184, 112, 0.2))
                  drop-shadow(0 -1px 1px rgba(255, 255, 255, 0.6))
                  drop-shadow(0 4px 16px rgba(15, 23, 42, 0.35));
          animation: zavorth-ethereal-ascend 7.5s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
        }
        .dark .zavorth-ethereal-glyph {
          background: linear-gradient(
            180deg,
            rgba(255, 255, 255, 0.06) 0%,
            rgba(255, 255, 255, 0.38) 20%,
            rgba(255, 255, 255, 0.88) 42%,
            rgba(0, 232, 143, 0.78) 58%,
            rgba(56, 189, 248, 0.38) 74%,
            rgba(255, 255, 255, 0.12) 90%,
            rgba(255, 255, 255, 0.04) 100%
          );
          background-size: 100% 260%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 0 32px rgba(0, 232, 143, 0.28))
                  drop-shadow(0 -1px 1px rgba(255, 255, 255, 0.65))
                  drop-shadow(0 6px 24px rgba(0, 0, 0, 0.65));
          animation: zavorth-ethereal-ascend 7.5s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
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
