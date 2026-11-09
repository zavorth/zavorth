'use client'

import type { FC, KeyboardEvent, MouseEvent } from 'react'
import { useMemo, useState } from 'react'

import { useI18n } from '@/i18n'
import { resolveBrandIcon } from '@/lib/brand-icon'
import { openLink } from '@/lib/external-link'
import { ExternalLink, Globe } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { Codicon } from '@/components/ui/codicon'

export interface ExtractedSourceItem {
  readonly id: string
  readonly url: string
  readonly title: string
  readonly domain: string
  readonly brandKey?: string
  readonly faviconUrl?: string
  readonly snippet?: string
}

const CITATION_RE = /::citation\{([^}]+)\}/gi
const ATTR_RE = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|'([^']*)'|(\S+))/g

export function extractSourcesFromText(text: string): ExtractedSourceItem[] {
  if (!text || !text.includes('::citation')) {
    return []
  }

  const byUrl = new Map<string, ExtractedSourceItem>()
  let match: RegExpExecArray | null

  CITATION_RE.lastIndex = 0
  while ((match = CITATION_RE.exec(text)) !== null) {
    const rawAttrs = match[1]
    const attrs: Record<string, string> = {}
    let attrMatch: RegExpExecArray | null

    ATTR_RE.lastIndex = 0
    while ((attrMatch = ATTR_RE.exec(rawAttrs)) !== null) {
      const key = attrMatch[1].toLowerCase()
      const val = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? ''
      attrs[key] = val
    }

    const url = attrs.url?.trim()
    if (!url) continue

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
    const id = attrs.id?.trim() || String(byUrl.size + 1)
    const brandKey = attrs.brand?.trim() || attrs.brandkey?.trim()
    const faviconUrl = attrs.favicon?.trim() || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
    const snippet = attrs.snippet?.trim()

    if (!byUrl.has(url)) {
      byUrl.set(url, {
        id,
        url,
        title,
        domain,
        brandKey,
        faviconUrl,
        snippet
      })
    }
  }

  return Array.from(byUrl.values())
}

interface SourcesClusterDrawerProps {
  readonly text: string
  readonly className?: string
}

export const SourcesClusterDrawer: FC<SourcesClusterDrawerProps> = ({ text, className }) => {
  const { locale } = useI18n()
  const isPt = locale.startsWith('pt')
  const [isOpen, setIsOpen] = useState(false)

  const sources = useMemo(() => extractSourcesFromText(text), [text])

  if (sources.length === 0) {
    return null
  }

  const label = isPt ? 'Fontes' : 'Sources'
  const titleText = isPt ? 'Fontes Consultadas' : 'Referenced Sources'
  const closeText = isPt ? 'Fechar' : 'Close'

  // Top 3 unique sources for the preview icon stack
  const previewSources = sources.slice(0, 3)

  const toggleOpen = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsOpen(prev => !prev)
  }

  return (
    <div className={cn('relative inline-flex flex-col select-none', className)}>
      {/* Trigger pill cluster */}
      <button
        aria-expanded={isOpen}
        aria-label={`${label} (${sources.length})`}
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium',
          'bg-muted/60 hover:bg-muted text-foreground border border-border/50 hover:border-border',
          'transition-all duration-150 cursor-pointer shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
          isOpen && 'bg-muted border-border ring-1 ring-border'
        )}
        onClick={toggleOpen}
        type="button"
      >
        <span className="flex items-center -space-x-1">
          {previewSources.map(s => {
            const Icon = resolveBrandIcon(s.domain)
            return (
              <span
                className="grid size-4 place-items-center rounded-full bg-background border border-border/40 shadow-2xs overflow-hidden"
                key={s.url}
              >
                {Icon ? (
                  <Icon aria-hidden className="size-2.5 opacity-85" />
                ) : s.faviconUrl ? (
                  <img
                    alt=""
                    aria-hidden="true"
                    className="size-2.5 object-contain opacity-80"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none'
                    }}
                    src={s.faviconUrl}
                  />
                ) : (
                  <Globe aria-hidden className="size-2.5 opacity-70" />
                )}
              </span>
            )
          })}
        </span>
        <span className="font-semibold text-[0.75rem] text-muted-foreground hover:text-foreground">
          {label} ({sources.length})
        </span>
        <Codicon
          className={cn('text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')}
          name="chevron-down"
          size="0.75rem"
        />
      </button>

      {/* Expanded Sources Tray */}
      {isOpen && (
        <div
          className={cn(
            'mt-2 w-full max-w-md rounded-xl border border-border/80 bg-popover/95 p-3 text-popover-foreground',
            'shadow-lg backdrop-blur-md z-20 animate-in fade-in-50 zoom-in-95 duration-150'
          )}
        >
          <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-2">
            <div className="flex items-center gap-1.5">
              <Globe className="size-3.5 text-muted-foreground" />
              <span className="text-xs font-semibold">{titleText}</span>
              <span className="rounded-full bg-muted px-1.5 py-0.2 text-[0.6875rem] font-bold text-muted-foreground">
                {sources.length}
              </span>
            </div>
            <button
              aria-label={closeText}
              className="text-muted-foreground hover:text-foreground rounded p-0.5 hover:bg-muted/80 transition-colors"
              onClick={toggleOpen}
              type="button"
            >
              <Codicon name="close" size="0.75rem" />
            </button>
          </div>

          <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
            {sources.map(s => {
              const Icon = resolveBrandIcon(s.domain)
              return (
                <div
                  className={cn(
                    'group/item flex items-start gap-2.5 rounded-lg p-2',
                    'hover:bg-muted/60 transition-colors cursor-pointer border border-transparent hover:border-border/40'
                  )}
                  key={s.url}
                  onClick={() => openLink(s.url)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-muted/80 border border-border/40 overflow-hidden">
                    {Icon ? (
                      <Icon aria-hidden className="size-3.5 opacity-90" />
                    ) : s.faviconUrl ? (
                      <img
                        alt=""
                        aria-hidden="true"
                        className="size-3.5 object-contain opacity-85"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none'
                        }}
                        src={s.faviconUrl}
                      />
                    ) : (
                      <Globe aria-hidden className="size-3.5 opacity-75" />
                    )}
                  </div>
                  <div className="flex flex-col flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-foreground truncate group-hover/item:text-primary transition-colors">
                        {s.title}
                      </span>
                      <ExternalLink className="size-3 opacity-0 group-hover/item:opacity-75 transition-opacity shrink-0" />
                    </div>
                    <span className="text-[0.6875rem] text-muted-foreground truncate">{s.domain}</span>
                    {s.snippet && (
                      <p className="mt-1 text-[0.6875rem] text-muted-foreground line-clamp-2 leading-relaxed">
                        {s.snippet}
                      </p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
