import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/error-boundary'
import { ThemeProvider } from '@/themes/context'

import { PetOverlayApp } from './pet-overlay-app'

export function mountPetOverlay(): void {
  const customStyleElement = document.createElement('style')
  customStyleElement.textContent = 'html,body,#root{background:transparent !important;}'
  document.head.appendChild(customStyleElement)

  const mountContainer = document.getElementById('root')
  if (!mountContainer) {
    return
  }

  createRoot(mountContainer).render(
    <StrictMode>
      <ErrorBoundary label="pet-overlay">
        <ThemeProvider>
          <PetOverlayApp />
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>
  )
}
