'use client'

import DOMPurify from 'dompurify'
import { useMemo } from 'react'

import type { RichFenceProps } from './types'

export default function SvgRenderer({ code }: RichFenceProps) {
  const sanitizedMarkup = useMemo(
    () =>
      DOMPurify.sanitize(code, {
        USE_PROFILES: { svg: true, svgFilters: true }
      }),
    [code]
  )

  if (!sanitizedMarkup.trim()) {
    return null
  }

  return (
    <div
      className="my-2 rounded-2xl border border-white/5 bg-background/30 p-2 backdrop-blur-sm [&_svg]:block [&_svg]:h-auto [&_svg]:w-auto [&_svg]:max-h-[33dvh] [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: sanitizedMarkup }}
    />
  )
}
