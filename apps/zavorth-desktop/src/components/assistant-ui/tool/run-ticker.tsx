import { Children, type CSSProperties, isValidElement, type ReactNode } from 'react'

export interface ToolRunTickerProps {
  children: ReactNode
}

export function ToolRunTicker({ children }: ToolRunTickerProps) {
  const rowElements = Children.toArray(children)

  return (
    <div className="tool-ticker" data-tool-ticker="">
      <div
        className="tool-ticker__reel"
        style={{ '--tool-ticker-index': rowElements.length - 1 } as CSSProperties}
      >
        {rowElements.map((entry, index) => (
          <div
            className="tool-ticker__row"
            key={isValidElement(entry) ? (entry.key ?? index) : index}
          >
            {entry}
          </div>
        ))}
      </div>
    </div>
  )
}
