import { afterEach, describe, expect, it } from 'vitest'

import { ownViewport } from './timeline'

afterEach(() => {
  document.body.innerHTML = ''
})

const createSurfaceHtml = (id: string, isHidden = false) => `
  <div ${isHidden ? 'data-pane-hidden' : ''}>
    <div data-session-anchor="${id}">
      <div data-slot="aui_thread-viewport" id="viewport-${id}"></div>
      <div data-slot="thread-timeline" id="timeline-${id}"></div>
    </div>
  </div>
`

describe('Timeline Viewport Resolution', () => {
  it('resolves the viewport of the surface the timeline lives in', () => {
    document.body.innerHTML = createSurfaceHtml('workspace') + createSurfaceHtml('session-tile:b')

    expect(ownViewport(document.getElementById('timeline-session-tile:b'))?.id).toBe('viewport-session-tile:b')
    expect(ownViewport(document.getElementById('timeline-workspace'))?.id).toBe('viewport-workspace')
  })

  it('ignores a kept-alive tab that matches first', () => {
    document.body.innerHTML = createSurfaceHtml('workspace', true) + createSurfaceHtml('session-tile:b')

    expect(ownViewport(document.getElementById('timeline-session-tile:b'))?.id).toBe('viewport-session-tile:b')
  })

  it('falls back to the document when there is no surface around it', () => {
    document.body.innerHTML = '<div data-slot="aui_thread-viewport" id="viewport-lone"></div>'

    expect(ownViewport(null)?.id).toBe('viewport-lone')
  })
})
