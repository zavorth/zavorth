import { EASE } from './scenes/style'

interface IntroViewportConnectorProps {
  readonly everywhere: boolean
  readonly sent: boolean
}

export function IntroViewportConnector({ everywhere, sent }: IntroViewportConnectorProps) {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute -left-12 top-0 h-16 w-12 overflow-visible"
      data-testid="intro-viewport-connector"
      style={{ opacity: everywhere ? 0 : sent ? 1 : 0, transition: `opacity 300ms ${EASE}` }}
      viewBox="0 0 48 64"
    >
      <path
        d="M 0 15 C 21 15, 27 44, 48 44"
        fill="none"
        pathLength={1}
        stroke="rgba(0,0,0,0.55)"
        strokeDasharray="1"
        strokeDashoffset={sent ? 0 : 1}
        strokeWidth="1.5"
        style={{ transition: `stroke-dashoffset 440ms ${EASE}` }}
      />
    </svg>
  )
}
