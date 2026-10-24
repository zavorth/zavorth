import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { MarkdownTextContent } from '@/components/assistant-ui/markdown-text'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Loader } from '@/components/ui/loader'
import { SearchField } from '@/components/ui/search-field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { setSessionOwnerHint } from '@/store/session'
import type { SessionOwnerRoute } from '@/store/session-request-router'

import { OverlayView } from '../overlays/overlay-view'
import { PanelEmpty } from '../overlays/panel'

import { type ForeignImportResult, type ForeignPage, type ForeignPreview, foreignRequest } from './api'

export interface SessionImportViewProps {
  readonly owner: SessionOwnerRoute
  readonly onClose: () => void
  readonly onOpenSession: (id: string) => void
}

export function SessionImportView({ owner, onClose, onOpenSession }: SessionImportViewProps) {
  const { t, locale } = useI18n()
  const copy = t.sessionImport
  const queryClient = useQueryClient()
  const [sourceType, setSourceType] = useState<'all' | 'claude' | 'codex'>('all')
  const [searchFilter, setSearchFilter] = useState('')
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [isImportPending, setIsImportPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const lifetimeController = useRef<AbortController | null>(null)

  // eslint-disable-next-line no-restricted-syntax -- lifecycle abort handle
  useEffect(() => {
    const controller = new AbortController()
    lifetimeController.current = controller
    return () => controller.abort()
  }, [])

  const routeScope = [owner.connectionId, owner.profile]

  const foreignSessionsQuery = useInfiniteQuery({
    queryKey: ['foreign-sessions', ...routeScope, sourceType],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      foreignRequest<ForeignPage>(
        owner,
        'list',
        {
          source: sourceType === 'all' ? null : sourceType,
          offset: pageParam
        },
        signal
      ),
    getNextPageParam: page => page.next_offset,
    retry: false
  })

  const aggregatedRows = [
    ...new Map(
      (foreignSessionsQuery.data?.pages.flatMap(page => page.sessions) ?? []).map(row => [row.id, row])
    ).values()
  ]

  const filteredVisibleRows = aggregatedRows.filter(row =>
    `${row.title} ${row.cwd ?? ''} ${row.excerpt}`.toLocaleLowerCase().includes(searchFilter.toLocaleLowerCase())
  )

  const currentlySelectedRow = aggregatedRows.find(row => row.id === activeSessionId)

  const previewQuery = useQuery({
    queryKey: ['foreign-preview', ...routeScope, activeSessionId],
    queryFn: ({ signal }) => foreignRequest<ForeignPreview>(owner, 'preview', { id: activeSessionId }, signal),
    enabled: Boolean(currentlySelectedRow),
    retry: false
  })

  const targetHostName = foreignSessionsQuery.data?.pages[0]?.host
  const totalUnreadableCount =
    foreignSessionsQuery.data?.pages.reduce((sum, page) => sum + page.unreadable, 0) ?? 0

  async function executeSessionImport() {
    if (!currentlySelectedRow || isImportPending) {
      return
    }

    const abortSignal = lifetimeController.current?.signal
    setIsImportPending(true)
    setErrorMessage('')

    try {
      const result = await foreignRequest<ForeignImportResult>(
        owner,
        'import',
        { id: currentlySelectedRow.id },
        abortSignal
      )
      setSessionOwnerHint(result.session_id, owner)
      void queryClient.invalidateQueries({ queryKey: ['foreign-preview', ...routeScope] })
      void queryClient.invalidateQueries({ queryKey: ['sessions'] })

      if (!abortSignal?.aborted) {
        onOpenSession(result.session_id)
      }
    } catch (cause) {
      if (!abortSignal?.aborted) {
        setErrorMessage(cause instanceof Error ? cause.message : copy.importError)
      }
    } finally {
      if (!abortSignal?.aborted) {
        setIsImportPending(false)
      }
    }
  }

  return (
    <OverlayView
      onClose={onClose}
      rootClassName="bg-(--ui-bg-elevated)"
      titlebarActions={
        <Button
          aria-label={t.common.refresh}
          disabled={foreignSessionsQuery.isFetching}
          onClick={() => {
            void foreignSessionsQuery.refetch()
            if (currentlySelectedRow) {
              void previewQuery.refetch()
            }
          }}
          size="icon-titlebar"
          variant="ghost"
        >
          <Codicon name="refresh" />
        </Button>
      }
    >
      <section aria-label={copy.title} className="session-import flex h-full min-h-0 flex-col">
        <header className="px-8 pb-6 pt-12">
          <h1 className="text-3xl font-semibold tracking-tight text-(--ui-text-primary)">{copy.title}</h1>
          <p className="mt-2 text-sm text-(--ui-text-secondary)">{copy.subtitle}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-(--ui-text-secondary)">
            <span className="inline-flex items-center gap-2">
              <Codicon name="device-desktop" />
              {copy.readingFrom} {targetHostName ?? copy.connectedComputer}
            </span>
            <span className="inline-flex items-center gap-2">
              <Codicon name="account" />
              {copy.destination} {owner.targetProfile ?? owner.profile}
            </span>
          </div>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(17rem,0.85fr)_minmax(0,1.6fr)] border-t border-(--ui-stroke-tertiary) max-[760px]:grid-cols-1">
          <aside
            className={cn(
              'flex min-h-0 flex-col bg-(--ui-sidebar-surface-background)',
              activeSessionId && 'max-[760px]:hidden'
            )}
          >
            <div className="flex flex-col gap-5 px-6 pb-4 pt-6">
              <SegmentedControl
                onChange={val => {
                  setSourceType(val)
                  setActiveSessionId(null)
                  setErrorMessage('')
                }}
                options={[
                  { id: 'all', label: copy.all },
                  { id: 'claude', label: 'Claude Code' },
                  { id: 'codex', label: 'Codex' }
                ]}
                value={sourceType}
              />
              {aggregatedRows.length > 0 && (
                <SearchField
                  aria-label={copy.search}
                  containerClassName="opacity-100"
                  onChange={setSearchFilter}
                  placeholder={copy.search}
                  value={searchFilter}
                />
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-5">
              {foreignSessionsQuery.isPending && <Loader className="mx-auto my-12" label={copy.scanning} />}
              {foreignSessionsQuery.isError && (
                <ErrorState className="p-5" description={copy.scanHelp} title={copy.scanError}>
                  <Button onClick={() => void foreignSessionsQuery.refetch()} variant="secondary">
                    {t.common.retry}
                  </Button>
                </ErrorState>
              )}
              {!foreignSessionsQuery.isPending &&
                !foreignSessionsQuery.isError &&
                filteredVisibleRows.length === 0 && (
                  <div className="p-5">
                    <EmptyState
                      description={searchFilter ? copy.searchHelp : copy.emptyHelp}
                      title={searchFilter ? copy.noMatches : copy.empty}
                    />
                  </div>
                )}
              {filteredVisibleRows.map((row, index) => {
                const formattedDate = new Date(row.mtime * 1000).toLocaleDateString(locale, {
                  month: 'short',
                  day: 'numeric'
                })

                const prevRow = filteredVisibleRows[index - 1]
                const isNewDateHeaderNeeded =
                  !prevRow ||
                  new Date(prevRow.mtime * 1000).toDateString() !== new Date(row.mtime * 1000).toDateString()

                return (
                  <div key={row.id}>
                    {isNewDateHeaderNeeded && (
                      <p className="px-3 pb-2 pt-5 text-xs font-medium text-(--ui-text-secondary)">
                        {formattedDate}
                      </p>
                    )}
                    <button
                      aria-pressed={activeSessionId === row.id}
                      className={cn(
                        'w-full cursor-pointer rounded-md px-3 py-4 text-start transition-colors hover:bg-(--chrome-action-hover) focus-visible:outline-2 focus-visible:outline-(--ui-accent)',
                        activeSessionId === row.id && 'bg-(--chrome-action-hover)'
                      )}
                      onClick={() => {
                        setActiveSessionId(row.id)
                        setErrorMessage('')
                      }}
                      type="button"
                    >
                      <span className="mb-2 flex items-center gap-2 text-xs text-(--ui-text-secondary)">
                        <Codicon name="comment-discussion" />
                        {row.label}
                        <span className="ms-auto tabular-nums">
                          {row.turn_count} {copy.messages}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-sm font-medium leading-5 text-(--ui-text-primary)">
                        {row.title}
                      </span>
                      <span className="mt-1 block truncate text-xs leading-5 text-(--ui-text-secondary)">
                        {row.cwd || row.excerpt}
                      </span>
                    </button>
                  </div>
                )
              })}
              {totalUnreadableCount > 0 && (
                <p className="px-3 py-4 text-xs text-(--ui-text-secondary)">{copy.skipped}</p>
              )}
              {foreignSessionsQuery.hasNextPage && (
                <div className="flex justify-center pt-4">
                  <Button
                    disabled={foreignSessionsQuery.isFetchingNextPage}
                    onClick={() => void foreignSessionsQuery.fetchNextPage()}
                    variant="text"
                  >
                    {copy.more}
                  </Button>
                </div>
              )}
            </div>
          </aside>
          <main className={cn('flex min-h-0 min-w-0 flex-col', !activeSessionId && 'max-[760px]:hidden')}>
            {!currentlySelectedRow ? (
              <PanelEmpty description={copy.chooseHelp} icon="comment-discussion" title={copy.choose} />
            ) : (
              <>
                <div className="px-8 pb-5 pt-6">
                  <div className="mb-4 hidden max-[760px]:block">
                    <Button onClick={() => setActiveSessionId(null)} variant="text">
                      {t.common.back}
                    </Button>
                  </div>
                  <h2 className="text-xl font-medium leading-7 tracking-tight">{currentlySelectedRow.title}</h2>
                  <p className="mt-2 text-xs text-(--ui-text-secondary)">
                    {currentlySelectedRow.label} · {currentlySelectedRow.turn_count} {copy.messages}
                  </p>
                </div>
                <div
                  aria-live="polite"
                  className="min-h-0 flex-1 overflow-y-auto px-8 pb-8"
                  key={currentlySelectedRow.id}
                >
                  {previewQuery.isPending && (
                    <Loader className="mx-auto my-12" label={copy.previewLoading} />
                  )}
                  {previewQuery.isError && (
                    <ErrorState description={copy.previewHelp} title={copy.previewError}>
                      <Button onClick={() => void previewQuery.refetch()} variant="secondary">
                        {t.common.retry}
                      </Button>
                    </ErrorState>
                  )}
                  {previewQuery.data && (
                    <div className="max-w-prose space-y-7">
                      {previewQuery.data.truncated && (
                        <p className="text-xs text-(--ui-text-secondary)">{copy.previewLimit}</p>
                      )}
                      {previewQuery.data.messages.map((message, index) => (
                        <article className="min-w-0" key={index}>
                          <p className="mb-2 text-xs font-semibold text-(--ui-text-secondary)">
                            {message.role === 'user' ? copy.you : currentlySelectedRow.label}
                          </p>
                          <div className="text-sm leading-6 wrap-anywhere">
                            <MarkdownTextContent isRunning={false} previewOnly text={message.content} />
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
                <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-(--ui-stroke-tertiary) px-8 py-5">
                  <p className="max-w-xs text-xs leading-5 text-(--ui-text-secondary)">
                    {previewQuery.data?.already_imported ? copy.snapshot : copy.copyNotice}
                  </p>
                  <Button
                    disabled={isImportPending || !previewQuery.data || previewQuery.isError}
                    onClick={() => void executeSessionImport()}
                  >
                    {isImportPending
                      ? copy.importing
                      : previewQuery.data?.already_imported
                        ? copy.open
                        : copy.continue}
                    <Codicon name="arrow-right" />
                  </Button>
                  {errorMessage && (
                    <div className="w-full text-sm text-destructive" role="alert">
                      {copy.importError} {errorMessage}
                    </div>
                  )}
                </footer>
              </>
            )}
          </main>
        </div>
      </section>
    </OverlayView>
  )
}
