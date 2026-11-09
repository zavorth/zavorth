'use client'

import type { FC, KeyboardEvent, MouseEvent } from 'react'
import { useMemo, useState } from 'react'

import { resolveBrandIcon } from '@/lib/brand-icon'
import { openLink } from '@/lib/external-link'
import { Globe } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface ParsedCitationData {
  readonly id: string
  readonly url: string
  readonly title: string
  readonly domain: string
  readonly brandKey?: string
  readonly faviconUrl?: string
}

export function resolveCitationData(attrs: Readonly<Record<string, string>>): ParsedCitationData | null {
  const url = attrs.url?.trim()
  if (!url) {
    return null
  }

  let domain = attrs.domain?.trim() ?? ''
  if (!domain) {
    try {
      domain = new URL(url).hostname.replace(/^www\./i, '')
    } catch {
      domain = 'web'
    }
  }

  const rawTitle = attrs.title?.trim()
  const title = rawTitle && rawTitle.length > 0 ? rawTitle : domain || 'Source'
  const id = attrs.id?.trim() || '1'
  const brandKey = attrs.brand?.trim() || attrs.brandkey?.trim()
  const faviconUrl = attrs.favicon?.trim() || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`

  return {
    id,
    url,
    title,
    domain,
    brandKey,
    faviconUrl
  }
}

export const CitationPillDirective: FC<{
  attrs: Readonly<Record<string, string>>
}> = ({ attrs }) => {
  const data = useMemo(() => resolveCitationData(attrs), [attrs])
  const [imageError, setImageError] = useState(false)

  if (!data) {
    return null
  }

  const BrandIcon = resolveBrandIcon(data.domain)

  const handleClick = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    openLink(data.url)
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      openLink(data.url)
    }
  }

  return (
    <span
      className={cn(
        'group/citation inline-flex items-center gap-1.5 px-2 py-0.5 mx-0.5 my-0.5',
        'rounded-full text-xs font-medium align-middle',
        'bg-muted/70 hover:bg-muted text-foreground border border-border/50 hover:border-border',
        'transition-colors duration-150 cursor-pointer select-none'
      )}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="link"
      tabIndex={0}
      title={`${data.title} (${data.url})`}
    >
      {BrandIcon ? (
        <BrandIcon aria-hidden className="size-3 opacity-80 group-hover/citation:opacity-100 transition-opacity" />
      ) : !imageError && data.faviconUrl ? (
        <img
          alt=""
          aria-hidden="true"
          className="size-3 rounded-xs object-contain opacity-80 group-hover/citation:opacity-100 transition-opacity"
          loading="lazy"
          onError={() => setImageError(true)}
          src={data.faviconUrl}
        />
      ) : (
        <Globe aria-hidden className="size-3 opacity-70 group-hover/citation:opacity-100 transition-opacity" />
      )}
      <span className="truncate max-w-[180px]">{data.title}</span>
    </span>
  )
}
