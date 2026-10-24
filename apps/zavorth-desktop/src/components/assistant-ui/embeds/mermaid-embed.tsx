'use client'

import mermaid from 'mermaid'
import { useEffect, useState } from 'react'

import { Zoomable } from '@/components/ui/zoomable'
import { copySvgAsPng, normalizeSvgSize } from '@/lib/svg-image'
import { cn } from '@/lib/utils'

import type { RichFenceProps } from './types'
import { useIsDark } from './use-is-dark'

let lastActiveTheme: 'dark' | 'default' | null = null

function ensureMermaidInitialized(dark: boolean) {
  const theme = dark ? 'dark' : 'default'
  if (theme === lastActiveTheme) {
    return
  }

  mermaid.initialize({ fontFamily: 'inherit', securityLevel: 'strict', startOnLoad: false, theme })
  lastActiveTheme = theme
}

function SourcePreview({ code, muted }: { code: string; muted?: boolean }) {
  return (
    <pre
      className={cn(
        'overflow-auto p-3 font-mono text-[0.7rem] leading-relaxed whitespace-pre-wrap wrap-anywhere',
        muted ? 'text-muted-foreground/70' : 'text-foreground/90'
      )}
    >
      {code}
    </pre>
  )
}

export default function MermaidRenderer({ code, streaming }: RichFenceProps) {
  const isDark = useIsDark()
  const [renderedSvg, setRenderedSvg] = useState('')
  const [hasFailed, setHasFailed] = useState(false)

  useEffect(() => {
    if (streaming) {
      return
    }

    let isCancelled = false
    setHasFailed(false)

    void (async () => {
      try {
        ensureMermaidInitialized(isDark)
        const renderId = `mmd-${Math.random().toString(36).slice(2)}`
        const result = await mermaid.render(renderId, code)

        if (!isCancelled) {
          setRenderedSvg(normalizeSvgSize(result.svg))
        }
      } catch {
        if (!isCancelled) {
          setHasFailed(true)
          setRenderedSvg('')
        }
      }
    })()

    return () => {
      isCancelled = true
    }
  }, [code, isDark, streaming])

  if (streaming) {
    return <SourcePreview code={code} muted />
  }

  if (hasFailed) {
    return <SourcePreview code={code} />
  }

  if (!renderedSvg) {
    return <SourcePreview code={code} muted />
  }

  return (
    <Zoomable
      label="Open diagram"
      onCopy={() => copySvgAsPng(renderedSvg)}
      overlay={
        <div
          className="[&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-[80vh] [&_svg]:max-w-[85vw]"
          dangerouslySetInnerHTML={{ __html: renderedSvg }}
        />
      }
    >
      <div
        className="overflow-hidden p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-[33dvh] [&_svg]:max-w-full"
        dangerouslySetInnerHTML={{ __html: renderedSvg }}
      />
    </Zoomable>
  )
}
