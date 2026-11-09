import { beforeEach, describe, expect, it } from 'vitest'
import { $previewTabs, closeRightRail, openBrowserTab, openPreview } from './preview'

describe('PreviewBrowserTabCoordinator', () => {
  beforeEach(() => {
    closeRightRail()
  })

  describe('openBrowserTab', () => {
    it('instantiates default blank browser target when no browser pane exists', () => {
      openBrowserTab()

      const tabs = $previewTabs.get()
      expect(tabs).toHaveLength(1)
      expect(tabs[0]?.target.url).toBe('about:blank')
    })

    it('focuses active loaded browser destination without wiping current location', () => {
      openPreview({
        kind: 'url',
        label: 'Documentation Portal',
        source: 'https://docs.zavorth.internal',
        url: 'https://docs.zavorth.internal'
      })
      openBrowserTab()

      const tabs = $previewTabs.get()
      expect(tabs).toHaveLength(1)
      expect(tabs[0]?.target.url).toBe('https://docs.zavorth.internal')
    })

    it('ensures idempotent navigation without creating duplicate browser entries', () => {
      openBrowserTab()
      openBrowserTab()
      openBrowserTab()

      expect($previewTabs.get()).toHaveLength(1)
    })

    it('preserves existing file inspection tabs while introducing browser pane', () => {
      openPreview({
        kind: 'file',
        label: 'architecture.md',
        source: '/docs/architecture.md',
        url: 'file:///docs/architecture.md'
      })
      openBrowserTab()

      const tabs = $previewTabs.get()
      expect(tabs).toHaveLength(2)
      expect(tabs.map(tab => tab.target.url)).toContain('file:///docs/architecture.md')
    })
  })
})
