import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PdfViewer } from './pdf-viewer'

// Mock pdfjs-dist import to avoid node-canvas binary hooks in jsdom
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  default: {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 5,
        getPage: () =>
          Promise.resolve({
            getViewport: () => ({ width: 600, height: 800 }),
            render: () => ({ promise: Promise.resolve() })
          }),
        destroy: () => Promise.resolve()
      })
    })
  }
}))

vi.mock('pdfjs-dist', () => ({
  default: {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: 5,
        getPage: () =>
          Promise.resolve({
            getViewport: () => ({ width: 600, height: 800 }),
            render: () => ({ promise: Promise.resolve() })
          }),
        destroy: () => Promise.resolve()
      })
    })
  }
}))

describe('PdfViewer Component', () => {
  it('renders toolbar with filename and paging controls', () => {
    render(
      <PdfViewer
        fileName="report-2026.pdf"
        initialPage={1}
        url="https://example.com/test.pdf"
      />
    )

    expect(screen.getByText('report-2026.pdf')).toBeTruthy()
    expect(screen.getByLabelText('Previous Page')).toBeTruthy()
    expect(screen.getByLabelText('Next Page')).toBeTruthy()
    expect(screen.getByLabelText('Zoom In')).toBeTruthy()
    expect(screen.getByLabelText('Zoom Out')).toBeTruthy()
  })

  it('handles zoom in and zoom out button clicks', () => {
    render(
      <PdfViewer
        fileName="report-2026.pdf"
        initialZoom={1.0}
        url="https://example.com/test.pdf"
      />
    )

    const zoomInBtn = screen.getByLabelText('Zoom In')
    fireEvent.click(zoomInBtn)
    expect(screen.getByText('120%')).toBeTruthy()

    const zoomOutBtn = screen.getByLabelText('Zoom Out')
    fireEvent.click(zoomOutBtn)
    expect(screen.getByText('100%')).toBeTruthy()
  })
})
