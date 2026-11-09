import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/error-boundary'

import { WakeIndicatorApp } from './wake-indicator-app'

export function mountWakeIndicator(): void {
  const transparentStyle = document.createElement('style')
  transparentStyle.textContent = 'html,body,#root{background:transparent !important;overflow:hidden;}'
  document.head.appendChild(transparentStyle)

  const containerRoot = document.getElementById('root')
  if (!containerRoot) {
    return
  }

  createRoot(containerRoot).render(
    <StrictMode>
      <ErrorBoundary label="wake-indicator">
        <WakeIndicatorApp />
      </ErrorBoundary>
    </StrictMode>
  )
}
