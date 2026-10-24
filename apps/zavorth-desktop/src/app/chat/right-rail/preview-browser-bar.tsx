import { useEffect, useState, type ReactElement } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { CopyButton } from '@/components/ui/copy-button'
import { Input } from '@/components/ui/input'
import { PaneStripGlyph } from '@/components/ui/pane-tab'
import { useI18n } from '@/i18n'
import { isSubmitEnter } from '@/lib/ime'
import { ANNOTATE_BLUE } from '@/lib/preview-annotate'
import { cn } from '@/lib/utils'

interface PreviewBrowserBarProps {
  annotateMode?: boolean
  canGoBack: boolean
  canGoForward: boolean
  commentCount?: number
  consoleOpen: boolean
  devToolsOpen: boolean
  loading: boolean
  onBack: () => void
  onFlushComments?: () => void
  onForward: () => void
  onNavigate: (url: string) => void
  onOpenExternal?: () => void
  onPopIn?: () => void
  onPopOut?: () => void
  onReload: () => void
  onToggleAnnotate?: () => void
  onToggleConsole: () => void
  onToggleDevTools: () => void
  url: string
}

export function normalizePreviewAddress(rawUrlInput: string): string | null {
  const normalizedValue = rawUrlInput.trim()
  if (!normalizedValue) {
    return null
  }

  const detectedSchemeMatch = /^(about|blob|chrome|data|devtools|file|ftp|https?|javascript|view-source):/i.exec(normalizedValue)?.[1]
  const isLoopbackCandidate = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(normalizedValue)
  const fullTargetUrl = detectedSchemeMatch ? normalizedValue : `${isLoopbackCandidate ? 'http' : 'https'}://${normalizedValue}`

  if (detectedSchemeMatch && /^(data|javascript)$/i.test(detectedSchemeMatch)) {
    return null
  }

  try {
    new URL(fullTargetUrl)
    return fullTargetUrl
  } catch {
    return null
  }
}

export function PreviewBrowserBar({
  annotateMode = false,
  canGoBack,
  canGoForward,
  commentCount = 0,
  consoleOpen,
  devToolsOpen,
  loading,
  onBack,
  onFlushComments,
  onForward,
  onNavigate,
  onOpenExternal,
  onPopIn,
  onPopOut,
  onReload,
  onToggleAnnotate,
  onToggleConsole,
  onToggleDevTools,
  url
}: PreviewBrowserBarProps): ReactElement {
  const { t } = useI18n()
  const webTranslations = t.preview.web
  const [draftAddress, setDraftAddress] = useState<string | null>(null)
  const [pendingTarget, setPendingTarget] = useState<string | null>(null)

  const isInvalidAddress = draftAddress !== null && draftAddress.trim().length > 0 && !normalizePreviewAddress(draftAddress)
  const activeAddressDisplay = draftAddress ?? pendingTarget ?? url

  useEffect(() => {
    setPendingTarget(null)
  }, [url])

  const handleCommitAddress = (targetCandidate: string) => {
    const verifiedUrl = normalizePreviewAddress(targetCandidate)
    if (!verifiedUrl) {
      return
    }

    setDraftAddress(null)
    setPendingTarget(verifiedUrl)
    onNavigate(verifiedUrl)
  }

  return (
    <div className="flex min-h-(--titlebar-height) shrink-0 items-center gap-1 border-b border-border/60 bg-background px-1.5 py-1">
      <PaneStripGlyph
        disabled={!canGoBack}
        icon={<Codicon name="arrow-left" size="0.8125rem" />}
        label={webTranslations.goBack}
        onSelect={onBack}
      />
      <PaneStripGlyph
        disabled={!canGoForward}
        icon={<Codicon name="arrow-right" size="0.8125rem" />}
        label={webTranslations.goForward}
        onSelect={onForward}
      />
      <PaneStripGlyph
        icon={<Codicon name="refresh" size="0.8125rem" spinning={loading} />}
        label={webTranslations.reload}
        onSelect={onReload}
      />

      <div className="relative min-w-0 flex-1">
        {loading && (
          <Codicon
            className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
            name="loading"
            size="0.75rem"
            spinning
          />
        )}
        <Input
          aria-invalid={isInvalidAddress || undefined}
          aria-label={webTranslations.address}
          className={cn('pr-7', loading && 'pl-6')}
          inputMode="url"
          onBlur={() => setDraftAddress(null)}
          onChange={event => setDraftAddress(event.target.value)}
          onFocus={event => {
            setDraftAddress(activeAddressDisplay)
            event.currentTarget.select()
          }}
          onKeyDown={event => {
            if (isSubmitEnter(event)) {
              handleCommitAddress(event.currentTarget.value)
              event.currentTarget.blur()
            }
            if (event.key === 'Escape') {
              setDraftAddress(null)
              event.currentTarget.blur()
            }
          }}
          placeholder={webTranslations.addressPlaceholder}
          size="xs"
          spellCheck={false}
          value={activeAddressDisplay}
        />
        <CopyButton
          appearance="inline"
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded-sm p-1"
          iconClassName="size-3"
          label={t.contextMenu.link.copyUrl}
          showLabel={false}
          text={url}
        />
      </div>

      {onToggleAnnotate && (
        <PaneStripGlyph
          active={annotateMode}
          icon={<Codicon name="comment" size="0.8125rem" />}
          label={annotateMode ? webTranslations.annotateOn : webTranslations.annotate}
          onSelect={onToggleAnnotate}
        />
      )}

      {annotateMode && (
        <span
          className="hidden shrink-0 items-center rounded-full px-2 py-0.5 text-[0.625rem] font-semibold tracking-wide text-white uppercase sm:inline-flex"
          data-annotate-status="commenting"
          style={{ background: ANNOTATE_BLUE }}
        >
          {webTranslations.commenting}
        </span>
      )}

      {commentCount > 0 && onFlushComments && (
        <button
          className="shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold text-white"
          onClick={onFlushComments}
          style={{ background: ANNOTATE_BLUE }}
          type="button"
        >
          {webTranslations.addComments(commentCount)}
        </button>
      )}

      {onPopIn ? (
        <PaneStripGlyph
          icon={<Codicon name="screen-normal" size="0.8125rem" />}
          label={t.preview.popIn}
          onSelect={onPopIn}
        />
      ) : onPopOut ? (
        <PaneStripGlyph
          icon={<Codicon name="empty-window" size="0.8125rem" />}
          label={t.preview.popOut}
          onSelect={onPopOut}
        />
      ) : onOpenExternal ? (
        <PaneStripGlyph
          icon={<Codicon name="link-external" size="0.8125rem" />}
          label={t.preview.openInBrowser}
          onSelect={onOpenExternal}
        />
      ) : null}

      <PaneStripGlyph
        active={consoleOpen}
        icon={<Codicon name="terminal" size="0.8125rem" />}
        label={consoleOpen ? webTranslations.hideConsole : webTranslations.showConsole}
        onSelect={onToggleConsole}
      />
      <PaneStripGlyph
        active={devToolsOpen}
        icon={<Codicon name="bug" size="0.8125rem" />}
        label={devToolsOpen ? webTranslations.hideDevTools : webTranslations.openDevTools}
        onSelect={onToggleDevTools}
      />
    </div>
  )
}
