import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ErrorBoundary } from '@/components/error-boundary'
import { ThemeProvider } from '@/themes/context'

import { PetOverlayApp } from './pet-overlay-app'

export function mountPetOverlay(): void {
  const transparencyStyle = document.createElement('style')
  transparencyStyle.textContent = 'html,body,#root{background:transparent !important;}'
  document.head.appendChild(transparencyStyle)

  const rootElement = document.getElementById('root')

  if (!rootElement) {
    return
  }

  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary label="pet-overlay">
        <ThemeProvider>
          <PetOverlayApp />
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>
  )
}
