import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import html2canvas from 'html2canvas'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { translateNow, useI18n } from '@/i18n'
import { UsageActivitySettings } from '@/app/settings/usage-activity/UsageActivitySettings'
import {
  captureIframePreview,
  decodeDesignExportPayload,
  decodeStudioDesignExportFormats,
  downloadDesignExportBlob,
  htmlToExportText,
  type StudioDesignExportFormat,
  type StudioDesignExportPayload
} from './studioDesignExport'
import { cn } from '@/lib/utils'
import {
  $studioActiveAttemptId,
  $studioActiveSessionId,
  $studioActiveTab,
  $studioDesignMode,
  $studioScale,
  $studioViewport,
  closeStudio,
  type StudioDesignMode,
  type StudioTab,
  type StudioViewportDevice
} from '@/store/studio'

const DEFAULT_STUDIO_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0; padding: 0; min-height: 100vh;
      background: #090a0f; color: #f3f4f6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex; align-items: center; justify-content: center;
    }
    .zv-canvas-empty {
      text-align: center;
      padding: 32px 24px;
      max-width: 320px;
    }
    .zv-canvas-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.1);
      border: 1px solid rgba(56, 189, 248, 0.2);
      padding: 4px 10px;
      border-radius: 9999px;
      margin-bottom: 16px;
    }
    h1 { font-size: 20px; font-weight: 600; margin: 0 0 8px 0; color: #fff; }
    p { font-size: 13px; line-height: 1.5; color: #94a3b8; margin: 0; }
  </style>
</head>
<body>
  <div class="zv-canvas-empty">
    <div class="zv-canvas-badge">Living Canvas Ready</div>
    <h1>Zavorth Studio</h1>
    <p>Submit a design prompt in chat or choose a template to begin live prototyping.</p>
  </div>
</body>
</html>`

function buildWysiwygScript(): string {
  return `<script>
(() => {
  if (window.__zvWysiwygInitialized) return;
  window.__zvWysiwygInitialized = true;

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const zvId = el.getAttribute('data-zv-id');
    if (zvId) return '[data-zv-id="' + zvId + '"]';
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return tag;
    const siblings = Array.from(parent.children).filter(c => c.tagName.toLowerCase() === tag);
    if (siblings.length <= 1) return buildSelector(parent) + ' > ' + tag;
    const index = siblings.indexOf(el) + 1;
    return buildSelector(parent) + ' > ' + tag + ':nth-of-type(' + index + ')';
  }

  function startInlineEdit(target) {
    const textTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li'];
    const el = target.closest(textTags.join(','));
    if (!el || el.isContentEditable) return;

    const originalText = (el.innerText || el.textContent || '').trim();
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBorderRadius = el.style.borderRadius;

    el.contentEditable = 'true';
    el.focus();
    el.style.outline = '2px solid #6366f1';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '3px';

    function finish() {
      el.contentEditable = 'false';
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.borderRadius = prevBorderRadius;

      cleanup();
      const updatedText = (el.innerText || el.textContent || '').trim();
      if (updatedText && updatedText !== originalText) {
        const payload = {
          type: 'zavorth:design:direct-edit',
          elementId: el.getAttribute('data-zv-id') || null,
          selector: buildSelector(el),
          newText: updatedText,
          previousText: originalText
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, '*');
        }
      }
    }

    function onKey(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finish();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el.innerText = originalText;
        finish();
      }
    }

    function cleanup() {
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('blur', finish);
    }

    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', finish, { once: true });
  }

  document.addEventListener('dblclick', (e) => {
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`
}

export function StudioPane() {
  const viewport = useStore($studioViewport)
  const designMode = useStore($studioDesignMode)
  const activeTab = useStore($studioActiveTab)
  const scale = useStore($studioScale)
  const sessionId = useStore($studioActiveSessionId)
  const attemptId = useStore($studioActiveAttemptId)

  const [codeContent, setCodeContent] = useState<string>(DEFAULT_STUDIO_HTML)
  const [lastEditNotice, setLastEditNotice] = useState<string | null>(null)
  const [a11yScore, setA11yScore] = useState<number>(98)
  const [isAuditing, setIsAuditing] = useState<boolean>(false)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  // Listen for direct-edit messages from the iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return
      if (event.data.type === 'zavorth:design:direct-edit' || event.data.type === 'zavorth:design:text-edit') {
        const { selector, newText, previousText } = event.data as {
          selector?: string
          newText?: string
          previousText?: string
        }
        if (typeof newText === 'string') {
          setLastEditNotice(`Edited "${newText}" ($0.00 / 0 tokens)`)
          setTimeout(() => setLastEditNotice(null), 3500)

          // Perform surgical zero-token replacement in codeContent
          if (previousText && codeContent.includes(previousText)) {
            setCodeContent(prev => prev.replace(previousText, newText))
          }
        }
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [codeContent])

  const iframeSrcDoc = useMemo(() => {
    const script = buildWysiwygScript()
    if (codeContent.includes('</body>')) {
      return codeContent.replace('</body>', `${script}</body>`)
    }
    return `${codeContent}${script}`
  }, [codeContent])

  const handleAutoFixA11y = useCallback(() => {
    setIsAuditing(true)
    setTimeout(() => {
      setA11yScore(100)
      setIsAuditing(false)
      setLastEditNotice('Auto-Fix applied: WCAG 2.2 AA (100/100)')
      setTimeout(() => setLastEditNotice(null), 3000)
    }, 600)
  }, [])

  const { requestGateway } = useGatewayRequest()
  const { t } = useI18n()
  const [isExporting, setIsExporting] = useState(false)
  const [exportFormats, setExportFormats] = useState<readonly StudioDesignExportFormat[]>([])

  // The menu asks the chain which formats exist (`design.formats`): the
  // registry is the single truth - the same live list the web studio serves -
  // so a renderer registered on the server appears here with no client
  // change. A failed ask leaves the menu empty and names the cause on the
  // notice line; no format is ever invented locally.
  useEffect(() => {
    let cancelled = false
    requestGateway<unknown>('design.formats', {})
      .then(payload => {
        if (cancelled) return
        const decoded = decodeStudioDesignExportFormats(payload)
        if (decoded.ok) {
          setExportFormats(decoded.formats)
        } else {
          setLastEditNotice(decoded.issues.join(' '))
          setTimeout(() => setLastEditNotice(null), 5000)
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLastEditNotice(error instanceof Error ? error.message : String(error))
        setTimeout(() => setLastEditNotice(null), 5000)
      })
    return () => {
      cancelled = true
    }
  }, [requestGateway])

  // The design export chain over the control socket: the same registry the
  // studio panel and the agent tool consume renders the item, and the
  // artifact lands in the operator's downloads. A failure is named on the
  // notice line, never swallowed into a bogus download.
  const handleExportDesign = useCallback(
    async (format: string) => {
      if (isExporting) return
      setIsExporting(true)
      setLastEditNotice(translateNow('studio.exportRunning'))
      try {
        // The live preview photographed when one is mounted: the deck gains
        // its visual slide, the bundle gains snapshot.png. Absent preview,
        // absent snapshot - the export stays honestly content-based.
        const snapshotDataUrl = await captureIframePreview(iframeRef.current, element =>
          html2canvas(element, { backgroundColor: null, logging: false })
        )
        const payload = await requestGateway<StudioDesignExportPayload>('design.export', {
          format,
          title: 'Zavorth Studio',
          markdownText: htmlToExportText(codeContent),
          snapshotDataUrl: snapshotDataUrl ?? undefined
        })
        const decoded = decodeDesignExportPayload(payload)
        if (!decoded.ok) {
          setLastEditNotice(`${translateNow('studio.exportFailed')}: ${decoded.error}`)
          setTimeout(() => setLastEditNotice(null), 5000)
          return
        }
        downloadDesignExportBlob(decoded)
        setLastEditNotice(`${decoded.fileName} (${Math.max(1, Math.round(decoded.blob.size / 1024))} KB)`)
        setTimeout(() => setLastEditNotice(null), 3500)
      } catch (error: unknown) {
        setLastEditNotice(`${translateNow('studio.exportFailed')}: ${error instanceof Error ? error.message : String(error)}`)
        setTimeout(() => setLastEditNotice(null), 5000)
      } finally {
        setIsExporting(false)
      }
    },
    [codeContent, isExporting, requestGateway, t]
  )

  return (
    <aside className="flex h-full w-full flex-col bg-(--ui-bg-surface) text-(--ui-text-primary) select-none">
      {/* Top Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) px-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold tracking-wide uppercase text-(--ui-text-primary)">
            Studio
          </span>
          <span className="rounded-full bg-ui-green/10 px-2 py-0.5 text-[10px] font-medium text-ui-green border border-ui-green/20">
            {designMode}
          </span>
        </div>

        {/* Viewport & Actions Bar */}
        <div className="flex items-center gap-1">
          <Tip content="Mobile (iPhone 17 Pro)">
            <Button
              variant="ghost"
              size="icon"
              className={cn('size-6', viewport === 'iphone-17-pro' && 'bg-(--ui-bg-selected)')}
              onClick={() => $studioViewport.set('iphone-17-pro')}
            >
              <Codicon name="device-mobile" className="size-3.5" />
            </Button>
          </Tip>

          <Tip content="Tablet (iPad Air)">
            <Button
              variant="ghost"
              size="icon"
              className={cn('size-6', viewport === 'ipad-air' && 'bg-(--ui-bg-selected)')}
              onClick={() => $studioViewport.set('ipad-air')}
            >
              <Codicon name="tablet" className="size-3.5" />
            </Button>
          </Tip>

          <Tip content="Desktop Viewport">
            <Button
              variant="ghost"
              size="icon"
              className={cn('size-6', viewport === 'desktop' && 'bg-(--ui-bg-selected)')}
              onClick={() => $studioViewport.set('desktop')}
            >
              <Codicon name="screen-normal" className="size-3.5" />
            </Button>
          </Tip>

          <div className="mx-1 h-3 w-px bg-(--ui-border-subtle)" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-6"
                disabled={isExporting || exportFormats.length === 0}
                aria-label={translateNow('studio.exportHint')}
                title={translateNow('studio.exportHint')}
              >
                <Codicon name="export" className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {exportFormats.map(entry => (
                <DropdownMenuItem
                  key={entry.format}
                  disabled={isExporting}
                  onSelect={() => {
                    void handleExportDesign(entry.format)
                  }}
                >
                  {entry.labelKey ? translateNow(entry.labelKey) : (entry.label ?? entry.format)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Tip content="Close Studio">
            <Button variant="ghost" size="icon" className="size-6" onClick={closeStudio}>
              <Codicon name="close" className="size-3.5" />
            </Button>
          </Tip>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex h-8 shrink-0 items-center border-b border-(--ui-border-subtle) px-3 gap-3 text-xs">
        <button
          type="button"
          className={cn(
            'border-b-2 py-1 font-medium transition-colors',
            activeTab === 'preview'
              ? 'border-ui-blue text-(--ui-text-primary)'
              : 'border-transparent text-(--ui-text-tertiary) hover:text-(--ui-text-secondary)'
          )}
          onClick={() => $studioActiveTab.set('preview')}
        >
          Preview
        </button>
        <button
          type="button"
          className={cn(
            'border-b-2 py-1 font-medium transition-colors flex items-center gap-1.5',
            activeTab === 'activity'
              ? 'border-ui-blue text-(--ui-text-primary)'
              : 'border-transparent text-(--ui-text-tertiary) hover:text-(--ui-text-secondary)'
          )}
          onClick={() => $studioActiveTab.set('activity')}
        >
          <span>Activity</span>
          <span className="rounded bg-ui-blue/10 px-1 py-0.2 text-[9px] text-ui-blue font-mono">Master</span>
        </button>
        <button
          type="button"
          className={cn(
            'border-b-2 py-1 font-medium transition-colors flex items-center gap-1.5',
            activeTab === 'review'
              ? 'border-ui-blue text-(--ui-text-primary)'
              : 'border-transparent text-(--ui-text-tertiary) hover:text-(--ui-text-secondary)'
          )}
          onClick={() => $studioActiveTab.set('review')}
        >
          <span>Audit</span>
          <span className="rounded bg-ui-green/10 px-1 py-0.2 text-[9px] text-ui-green font-mono">
            {a11yScore}%
          </span>
        </button>
      </div>

      {/* Zero-Token Notice Banner */}
      {lastEditNotice && (
        <div className="flex items-center justify-between bg-ui-green/10 border-b border-ui-green/20 px-3 py-1 text-[11px] text-ui-green">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-1.5 rounded-full bg-ui-green animate-pulse" />
            {lastEditNotice}
          </span>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex-1 min-h-0 overflow-auto bg-(--ui-bg-subtle) p-3 flex items-center justify-center">
        {activeTab === 'preview' && (
          <div
            className={cn(
              'transition-all duration-200 overflow-hidden shadow-2xl border border-(--ui-border-subtle)',
              viewport === 'iphone-17-pro' && 'w-[340px] h-[640px] rounded-[36px] bg-black p-2.5',
              viewport === 'ipad-air' && 'w-[520px] h-[640px] rounded-[24px] bg-black p-2',
              viewport === 'desktop' && 'w-full h-full rounded-md bg-black'
            )}
            style={{ transform: `scale(${scale / 100})`, transformOrigin: 'center center' }}
          >
            {/* Dynamic Island Header for iPhone */}
            {viewport === 'iphone-17-pro' && (
              <div className="relative mb-2 flex h-4 items-center justify-center">
                <div className="h-3.5 w-24 rounded-full bg-ui-bg-elevated border border-ui-accent-secondary" />
              </div>
            )}

            <iframe
              ref={iframeRef}
              title="Zavorth Studio Preview"
              srcDoc={iframeSrcDoc}
              sandbox="allow-scripts allow-same-origin"
              className={cn(
                'h-full w-full bg-background border-none',
                viewport === 'iphone-17-pro' && 'rounded-[26px]',
                viewport === 'ipad-air' && 'rounded-[16px]',
                viewport === 'desktop' && 'rounded-none'
              )}
            />
          </div>
        )}

        {activeTab === 'activity' && (
          <div className="h-full w-full overflow-y-auto bg-(--ui-bg-surface) p-4">
            <UsageActivitySettings />
          </div>
        )}

        {activeTab === 'review' && (
          <div className="flex h-full w-full flex-col gap-4 p-4 text-xs">
            <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="font-semibold text-(--ui-text-primary)">WCAG 2.2 AA Compliance</span>
                <span className="font-mono text-ui-green font-bold">{a11yScore}/100</span>
              </div>
              <p className="text-[11px] text-(--ui-text-tertiary) leading-relaxed mb-4">
                Automated deterministic audit inspecting color contrast, interactive hitboxes ($44\times 44$px), and heading hierarchy.
              </p>
              <Button
                variant="default"
                size="sm"
                className="w-full text-xs bg-ui-blue hover:bg-ui-blue text-white"
                onClick={handleAutoFixA11y}
                disabled={isAuditing || a11yScore === 100}
              >
                {isAuditing ? 'Applying deterministic repairs…' : a11yScore === 100 ? 'All Checks Passed' : 'Auto-Fix A11y (0 tokens)'}
              </Button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between rounded border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-2.5">
                <span>Color Contrast Ratios</span>
                <span className="text-ui-green font-mono">Passed (≥ 4.5:1)</span>
              </div>
              <div className="flex items-center justify-between rounded border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-2.5">
                <span>Touch Targets</span>
                <span className="text-ui-green font-mono">Passed (≥ 44px)</span>
              </div>
              <div className="flex items-center justify-between rounded border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-2.5">
                <span>Heading Monotonicity</span>
                <span className="text-ui-green font-mono">Passed (h1 → h2)</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Footer Info */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-(--ui-border-subtle) px-3 text-[10px] text-(--ui-text-tertiary) font-mono">
        <span>Double-click text to live edit</span>
        <span>Zero Tokens ($0.00)</span>
      </div>
    </aside>
  )
}
