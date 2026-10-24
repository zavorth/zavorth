import { $rightRailActiveTabId } from '@/store/layout'
import { $previewTabs } from '@/store/preview'

import { nudgeOverlay } from './preview-nudge'

export interface PreviewReadOptions {
  count?: number
  start?: number
}

export interface PreviewReadResult {
  end: number
  kind: string
  note?: string
  path?: string
  start: number
  text: string
  title: string
  total_chars: number
  url: string
}

interface PreviewPage {
  text: string
  title: string
  url: string
}

type PageReader = () => Promise<PreviewPage>

export const PREVIEW_READ_MAX_CHARS = 24_000

const activePageReaders = new Map<string, PageReader>()

export function registerPreviewPageReader(tabId: string, reader: PageReader): () => void {
  activePageReaders.set(tabId, reader)

  return () => {
    if (activePageReaders.get(tabId) === reader) {
      activePageReaders.delete(tabId)
    }
  }
}

function slicePageText(
  baseInfo: Omit<PreviewReadResult, 'end' | 'start' | 'text' | 'total_chars'>,
  fullText: string,
  options: PreviewReadOptions
): PreviewReadResult {
  const totalLength = fullText.length
  const startIndex = Math.max(0, Math.min(options.start ?? 0, totalLength))
  const requestedCount = Math.min(Math.max(1, options.count ?? PREVIEW_READ_MAX_CHARS), PREVIEW_READ_MAX_CHARS)
  const endIndex = Math.max(startIndex, Math.min(startIndex + requestedCount, totalLength))

  return {
    ...baseInfo,
    end: endIndex,
    start: startIndex,
    text: fullText.slice(startIndex, endIndex),
    total_chars: totalLength
  }
}

export async function readActivePreview(options: PreviewReadOptions = {}): Promise<PreviewReadResult | null> {
  const currentTabs = $previewTabs.get()
  const activeTab = currentTabs.find(tab => tab.id === $rightRailActiveTabId.get()) ?? currentTabs[0]

  if (!activeTab) {
    return null
  }

  const { target } = activeTab
  const pageReader = activePageReaders.get(activeTab.id)

  if (pageReader) {
    try {
      const pageData = await pageReader()
      nudgeOverlay('read')

      return slicePageText(
        {
          kind: target.kind,
          path: target.path,
          title: pageData.title || target.label,
          url: pageData.url || target.url
        },
        pageData.text,
        options
      )
    } catch {
      // Fall through to fallback metadata if webview is busy or loading
    }
  }

  return slicePageText(
    {
      kind: target.kind,
      note:
        target.kind === 'file'
          ? 'File preview — read the file itself with read_file.'
          : target.kind === 'artifact'
            ? 'Generated artifact — its content is in the conversation that produced it.'
            : 'The page has not finished loading — retry in a moment.',
      path: target.path,
      title: target.label,
      url: target.url
    },
    '',
    options
  )
}
