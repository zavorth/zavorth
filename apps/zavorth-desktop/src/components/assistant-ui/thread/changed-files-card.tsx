import { useStore } from '@nanostores/react'
import { type FC, useMemo } from 'react'

import { useComposerScope } from '@/app/chat/composer/scope'
import { useSessionView } from '@/app/chat/session-view'
import { deriveChangedFiles } from '@/components/assistant-ui/thread/changed-files'
import { WIDGET_SHELL_CLASS } from '@/components/chat/widget-shell'
import { DiffCount } from '@/components/ui/diff-count'
import { FadeScroll } from '@/components/ui/fade-scroll'
import { FileTypeIcon } from '@/components/ui/file-type-icon'
import { useI18n } from '@/i18n'
import { displayPath } from '@/lib/display-path'
import { cn } from '@/lib/utils'
import { openReviewForPath, revealReview } from '@/store/review'

const MAX_CHANGED_ROWS_HEIGHT = '9.375rem'

export const ChangedFilesCard: FC<{ parts: readonly unknown[] }> = ({ parts }) => {
  const { t } = useI18n()
  const copy = t.assistant.thread
  const changedFiles = useMemo(() => deriveChangedFiles(parts), [parts])
  const sessionView = useSessionView()
  const viewCwd = useStore(sessionView.$cwd)
  const scopedCwd = sessionView.kind === 'primary' ? null : viewCwd || null
  const composerScope = useComposerScope()

  if (changedFiles.length === 0) {
    return null
  }

  return (
    <div
      className={cn(WIDGET_SHELL_CLASS, 'mt-1.5 text-[length:var(--conversation-tool-font-size)]')}
      data-slot="aui_changed-files"
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-(--ui-text-primary)">
          {copy.filesChanged(changedFiles.length)}
        </span>
        <button
          className="shrink-0 cursor-pointer text-(--ui-text-tertiary) transition-colors hover:text-(--ui-text-primary)"
          onClick={() => revealReview(scopedCwd, composerScope.target)}
          type="button"
        >
          {copy.reviewChanges}
        </button>
      </div>
      <FadeScroll className="-mx-1.5 mt-1.5 flex flex-col overscroll-y-auto px-1.5" maxHeight={MAX_CHANGED_ROWS_HEIGHT}>
        {changedFiles.map(file => (
          <button
            className="row-hover flex shrink-0 items-center gap-2 rounded-md px-1.5 py-1 text-left"
            key={file.path}
            onClick={() => void openReviewForPath(file.path, scopedCwd, composerScope.target)}
            title={displayPath(file.path)}
            type="button"
          >
            <FileTypeIcon className="shrink-0 text-(--ui-text-tertiary)" path={file.path} size="0.875rem" />
            <span className="min-w-0 flex-1 truncate text-(--ui-text-secondary)">{file.name}</span>
            <DiffCount added={file.added} removed={file.removed} />
          </button>
        ))}
      </FadeScroll>
    </div>
  )
}
