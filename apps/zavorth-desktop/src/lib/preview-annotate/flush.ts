import { annotateFlushPrompt, dataUrlToFile, packageAnnotateStack } from './pack'
import type { AnnotatePin } from './stack'

export interface AnnotateFlushPorts {
  attachImage: (blob: Blob) => void | Promise<void>
  insertText: (text: string) => void
  send?: () => void
}

export interface AnnotateFlushResult {
  count: number
  prompt: string
  sent: false
}

export async function flushAnnotateStack(
  pins: readonly AnnotatePin[],
  ports: AnnotateFlushPorts,
  pageUrl?: string
): Promise<AnnotateFlushResult> {
  const packagedItems = packageAnnotateStack(pins)

  for (let i = 0; i < packagedItems.length; i += 1) {
    const item = packagedItems[i]
    if (item.imageDataUrl) {
      await ports.attachImage(dataUrlToFile(item.imageDataUrl, `Comment_${item.number}.png`))
    }
  }

  const generatedPrompt = annotateFlushPrompt(packagedItems, pageUrl)

  if (generatedPrompt.trim()) {
    ports.insertText(generatedPrompt)
  }

  return { count: packagedItems.length, prompt: generatedPrompt, sent: false }
}
