import { useStore } from '@nanostores/react'
import type { ReactElement } from 'react'

import { FileDiffPanel } from '@/components/chat/diff-lines'
import { DiffSkeleton, TreeSkeleton } from '@/components/chat/skeletons'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DiffCount } from '@/components/ui/diff-count'
import { Tip } from '@/components/ui/tooltip'
import { useDelayedTrue } from '@/hooks/use-delayed-true'
import { useI18n } from '@/i18n'
import { displayPath } from '@/lib/display-path'
import { cn } from '@/lib/utils'
import { $panesFlipped } from '@/store/layout'
import { notifyError } from '@/store/notifications'
import {
  $reviewDiff,
  $reviewDiffLoading,
  $reviewFiles,
  $reviewIsRepo,
  $reviewLoading,
  $reviewRevertTarget,
  $reviewSelectedPath,
  $reviewTreeMode,
  cancelRevert,
  clearReviewSelection,
  closeReview,
  confirmRevert,
  refreshReview,
  requestRevert,
  stageReviewFile,
  toggleReviewTreeMode,
  unstageReviewFile
} from '@/store/review'

import { SidebarPanelLabel } from '../../shell/sidebar-label'
import { PaneEmptyState, RightSidebarSectionHeader } from '../index'

import { ReviewFileTree } from './file-tree'
import { ReviewShipBar } from './ship-bar'

const ACTION_BUTTON_SIZE_CLASS = 'size-5'

export function ReviewPane(): ReactElement {
  const { t } = useI18n()
  const codingTranslations = t.statusStack.coding
  const isPanesFlipped = useStore($panesFlipped)
  const modifiedFiles = useStore($reviewFiles)
  const isLoading = useStore($reviewLoading)
  const isRepository = useStore($reviewIsRepo)
  const activeSelectedPath = useStore($reviewSelectedPath)
  const currentDiff = useStore($reviewDiff)
  const isDiffLoading = useStore($reviewDiffLoading)
  const activeRevertTarget = useStore($reviewRevertTarget)
  const activeTreeMode = useStore($reviewTreeMode)

  const selectedFileDescriptor = modifiedFiles.find(file => file.path === activeSelectedPath)
  const hasModifiedFiles = modifiedFiles.length > 0
  const isRevertingAllChanges = activeRevertTarget?.path == null

  const shouldRenderTreeSkeleton = useDelayedTrue(isLoading && !hasModifiedFiles)
  const shouldRenderDiffSkeleton = useDelayedTrue(isDiffLoading)

  return (
    <aside
      aria-label={codingTranslations.review}
      className={cn(
        'before:pointer-events-none relative flex h-full w-full min-w-0 flex-col overflow-hidden border-(--ui-stroke-secondary) bg-(--ui-sidebar-surface-background) pt-(--titlebar-height) text-(--ui-text-tertiary)',
        isPanesFlipped
          ? 'border-r shadow-[inset_-0.0625rem_0_0_color-mix(in_srgb,white_18%,transparent)]'
          : 'border-l shadow-[inset_0.0625rem_0_0_color-mix(in_srgb,white_18%,transparent)]'
      )}
    >
      {(isLoading || isRepository) && (
        <RightSidebarSectionHeader data-suppress-pane-reveal-side="">
          <div className="flex min-w-0 flex-1">
            <SidebarPanelLabel data-pane-self-label="">{codingTranslations.review}</SidebarPanelLabel>
          </div>
          <Tip label={activeTreeMode === 'tree' ? codingTranslations.viewAsList : codingTranslations.viewAsTree}>
            <Button
              aria-label={activeTreeMode === 'tree' ? codingTranslations.viewAsList : codingTranslations.viewAsTree}
              className={ACTION_BUTTON_SIZE_CLASS}
              disabled={!hasModifiedFiles}
              onClick={toggleReviewTreeMode}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name={activeTreeMode === 'tree' ? 'list-flat' : 'list-tree'} size="0.8125rem" />
            </Button>
          </Tip>
          <Tip label={codingTranslations.stageAll}>
            <Button
              aria-label={codingTranslations.stageAll}
              className={ACTION_BUTTON_SIZE_CLASS}
              disabled={!hasModifiedFiles}
              onClick={() => void stageReviewFile(null).catch(err => notifyError(err, codingTranslations.stageAll))}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="add" size="0.8125rem" />
            </Button>
          </Tip>
          <Tip label={codingTranslations.revertAll}>
            <Button
              aria-label={codingTranslations.revertAll}
              className={ACTION_BUTTON_SIZE_CLASS}
              disabled={!hasModifiedFiles}
              onClick={() => requestRevert(null)}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="discard" size="0.8125rem" />
            </Button>
          </Tip>
          <Tip label={t.rightSidebar.refreshTree}>
            <Button
              aria-label={t.rightSidebar.refreshTree}
              className={ACTION_BUTTON_SIZE_CLASS}
              onClick={() => void refreshReview()}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="refresh" size="0.8125rem" spinning={isLoading} />
            </Button>
          </Tip>
          <Button
            aria-label={codingTranslations.close}
            className={ACTION_BUTTON_SIZE_CLASS}
            onClick={closeReview}
            size="icon-xs"
            variant="ghost"
          >
            <Codicon name="close" size="0.8125rem" />
          </Button>
        </RightSidebarSectionHeader>
      )}

      {isLoading || isRepository ? (
        hasModifiedFiles ? (
          <ReviewFileTree />
        ) : shouldRenderTreeSkeleton ? (
          <TreeSkeleton />
        ) : isLoading ? (
          <div className="min-h-0 flex-1" />
        ) : (
          <PaneEmptyState label={t.rightSidebar.noDiffs} />
        )
      ) : (
        <PaneEmptyState label={t.rightSidebar.noDiffs} />
      )}

      {selectedFileDescriptor && (
        <div className="flex max-h-[55%] shrink-0 flex-col border-t border-(--ui-stroke-secondary)">
          <div className="flex items-center gap-1 px-2.5 py-1.5" data-suppress-pane-reveal-side="">
            <span
              className="min-w-0 flex-1 truncate font-mono text-[0.66rem] text-(--ui-text-secondary)"
              title={displayPath(selectedFileDescriptor.path)}
            >
              {displayPath(selectedFileDescriptor.path)}
            </span>
            <DiffCount
              added={selectedFileDescriptor.added}
              className="text-[0.64rem] leading-4"
              removed={selectedFileDescriptor.removed}
            />
            <Tip label={selectedFileDescriptor.staged ? codingTranslations.unstage : codingTranslations.stage}>
              <Button
                aria-label={selectedFileDescriptor.staged ? codingTranslations.unstage : codingTranslations.stage}
                className={ACTION_BUTTON_SIZE_CLASS}
                onClick={() =>
                  void (
                    selectedFileDescriptor.staged
                      ? unstageReviewFile(selectedFileDescriptor.path)
                      : stageReviewFile(selectedFileDescriptor.path)
                  ).catch(err => notifyError(err, codingTranslations.stage))
                }
                size="icon-xs"
                variant="ghost"
              >
                <Codicon name={selectedFileDescriptor.staged ? 'remove' : 'add'} size="0.8rem" />
              </Button>
            </Tip>
            <Button
              aria-label={codingTranslations.close}
              className={ACTION_BUTTON_SIZE_CLASS}
              onClick={clearReviewSelection}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="close" size="0.8rem" />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-1 pb-1">
            {isDiffLoading ? (
              shouldRenderDiffSkeleton ? (
                <DiffSkeleton />
              ) : null
            ) : currentDiff ? (
              <FileDiffPanel
                className="mx-0 mb-0 h-full max-h-none"
                diff={currentDiff}
                path={selectedFileDescriptor.path}
                virtualized
              />
            ) : (
              <div className="py-6 text-center text-[0.66rem] text-muted-foreground/60">
                {codingTranslations.noDiff}
              </div>
            )}
          </div>
        </div>
      )}

      <ReviewShipBar />

      <ConfirmDialog
        confirmLabel={isRevertingAllChanges ? codingTranslations.revertAll : codingTranslations.revert}
        description={
          <>
            {isRevertingAllChanges ? codingTranslations.revertAllConfirm : codingTranslations.revertConfirm}
            {!isRevertingAllChanges && activeRevertTarget?.path && (
              <span
                className="mt-2 block truncate font-mono text-[0.7rem] text-(--ui-text-secondary)"
                title={displayPath(activeRevertTarget.path)}
              >
                {displayPath(activeRevertTarget.path)}
              </span>
            )}
          </>
        }
        destructive
        dismissOnConfirm
        onClose={cancelRevert}
        onConfirm={() => confirmRevert().catch(err => void notifyError(err, codingTranslations.revert))}
        open={activeRevertTarget !== undefined}
        title={isRevertingAllChanges ? codingTranslations.revertAll : codingTranslations.revert}
      />
    </aside>
  )
}
