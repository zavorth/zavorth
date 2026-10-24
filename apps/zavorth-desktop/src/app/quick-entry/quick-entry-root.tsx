import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/error-boundary'
import { ThemeProvider } from '@/themes/context'

import { QuickEntryApp } from './quick-entry-app'

export function mountQuickEntry(): void {
  const rootBackdropStyle = document.createElement('style')
  rootBackdropStyle.textContent = 'html,body,#root{background:transparent !important;}'
  document.head.appendChild(rootBackdropStyle)

  const mountingNode = document.getElementById('root')

  if (!mountingNode) {
    return
  }

  createRoot(mountingNode).render(
    <StrictMode>
      <ErrorBoundary label="quick-entry">
        <ThemeProvider>
          <QuickEntryApp />
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>
  )
}
