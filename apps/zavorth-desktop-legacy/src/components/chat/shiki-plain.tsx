import type { ReactElement } from 'react'

export interface PlainShikiProps {
  code: string
}

export function PlainShiki({ code }: PlainShikiProps): ReactElement {
  return (
    <div className="rs-root not-prose">
      <pre className="shiki" style={{ backgroundColor: 'transparent', margin: 0 }}>
        <code>{code}</code>
      </pre>
    </div>
  )
}
