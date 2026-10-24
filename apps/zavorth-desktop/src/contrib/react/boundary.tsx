import { createElement, type ReactNode } from 'react'

import { ErrorBoundary } from '@/components/error-boundary'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { ErrorState } from '@/components/ui/error-state'
import { Tip } from '@/components/ui/tooltip'

interface ContribBoundaryProps {
  children: ReactNode
  id: string
  variant?: 'chip' | 'pane'
}

interface ContribRenderProps {
  render: () => ReactNode
}

export function ContribRender({ render }: ContribRenderProps) {
  return createElement(render)
}

export function ContribBoundary({ children, id, variant = 'pane' }: ContribBoundaryProps) {
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => {
        if (variant === 'chip') {
          return (
            <Tip label={`${id}: ${error.message}`}>
              <button
                className="inline-flex items-center gap-1 rounded px-1.5 text-[0.6875rem] text-destructive transition-colors hover:bg-(--chrome-action-hover)"
                onClick={reset}
                type="button"
              >
                <Codicon name="warning" size="0.7rem" />
                {id}
              </button>
            </Tip>
          )
        }

        return (
          <div className="grid h-full place-items-center p-6">
            <ErrorState description={error.message} title={`"${id}" failed to render`}>
              <Button className="justify-self-center" onClick={reset} size="sm" variant="outline">
                <Codicon name="refresh" size="0.8rem" />
                Retry
              </Button>
            </ErrorState>
          </div>
        )
      }}
      label={`contrib:${id}`}
    >
      {children}
    </ErrorBoundary>
  )
}
