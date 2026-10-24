'use client'

import { type CSSProperties, useState } from 'react'

import { SplitButton } from '@/components/ui/split-button'
import { Play } from '@/lib/icons'
import { allowProvider } from '@/store/embed-consent'

import type { EmbedDescriptor } from './providers/types'

export function EmbedFacade({ descriptor, onLoad }: { descriptor: EmbedDescriptor; onLoad: () => void }) {
  const [activeChoice, setActiveChoice] = useState('once')

  const containerStyle: CSSProperties = descriptor.aspectRatio
    ? { aspectRatio: descriptor.aspectRatio }
    : { height: descriptor.height ?? 320 }

  const splitActions = [
    { id: 'once', label: `Load ${descriptor.label}` },
    { id: 'always', label: `Always allow ${descriptor.label}` }
  ]

  return (
    <span
      className="flex size-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary)/30"
      style={containerStyle}
    >
      <SplitButton
        actions={splitActions}
        onTrigger={id => (id === 'always' ? allowProvider(descriptor.provider) : onLoad())}
        onValueChange={setActiveChoice}
        primaryIcon={<Play className="size-3 translate-x-px fill-current" />}
        value={activeChoice}
      />
      <span className="text-[0.6875rem] text-(--ui-text-tertiary)">{extractHost(descriptor)}</span>
    </span>
  )
}

function extractHost(descriptor: EmbedDescriptor): string {
  if (descriptor.provider === 'twitter') {
    return 'x.com'
  }

  try {
    return new URL(descriptor.sourceUrl).hostname.replace(/^www\./, '')
  } catch {
    return descriptor.label
  }
}
