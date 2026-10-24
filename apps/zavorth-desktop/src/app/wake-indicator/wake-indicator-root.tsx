import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/error-boundary'

import { WakeIndicatorApp } from './wake-indicator-app'

export function mountWakeIndicator(): void {
  const transparentStyleTag = document.createElement('style')
  transparentStyleTag.textContent = 'html,body,#root{background:transparent !important;overflow:hidden;}'
  document.head.appendChild(transparentStyleTag)

  const mountContainer = document.getElementById('root')

  if (!mountContainer) {
    return
  }

  createRoot(mountContainer).render(
    <StrictMode>
      <ErrorBoundary label="wake-indicator">
        <WakeIndicatorApp />
      </ErrorBoundary>
    </StrictMode>
  )
}
