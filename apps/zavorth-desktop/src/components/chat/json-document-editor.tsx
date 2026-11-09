import type * as React from 'react'
import { type RefObject, useRef, type ReactElement } from 'react'
import { CodeEditor, type CodeEditorApi } from '@/components/chat/code-editor'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

const FORMAT_BUTTON_STYLE =
  'size-6 cursor-pointer rounded-lg text-muted-foreground/80 hover:bg-white/10 hover:text-foreground transition-all'

export interface JsonDocumentEditorProps {
  apiRef?: RefObject<CodeEditorApi | null>
  className?: string
  disabled?: boolean
  filePath?: string
  header?: React.ReactNode
  highlight?: null | { from: number; to: number }
  initialValue: string
  onChange: (value: string) => void
  onCursorChange?: (pos: number) => void
  onFormatJsonError: (error: string) => void
  onSave?: () => void
  remountKey?: number | string
  trailing?: React.ReactNode
}

export function JsonDocumentEditor({
  apiRef,
  className,
  disabled,
  filePath = 'document.json',
  header,
  highlight,
  initialValue,
  onChange,
  onCursorChange,
  onFormatJsonError,
  onSave,
  remountKey,
  trailing
}: JsonDocumentEditorProps): ReactElement {
  const { t } = useI18n()
  const internalApi = useRef<CodeEditorApi | null>(null)
  const activeApi = apiRef ?? internalApi

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-background/80 backdrop-blur-xl shadow-lg',
        className
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/5 px-3">
        {header ? (
          <span className="flex min-w-0 items-center gap-1.5 text-[0.68rem] text-(--ui-text-tertiary)">
            {header}
          </span>
        ) : <div />}
        <div className="ml-auto flex items-center gap-1">
          <Tip label={t.common.formatJson}>
            <Button
              aria-label={t.common.formatJson}
              className={FORMAT_BUTTON_STYLE}
              disabled={disabled}
              onClick={() => {
                const result = activeApi.current?.formatJson()
                if (result && !result.ok) {
                  onFormatJsonError(result.error)
                }
              }}
              size="icon"
              variant="ghost"
            >
              <Codicon name="json" size="0.8125rem" />
            </Button>
          </Tip>
          {trailing}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <CodeEditor
          apiRef={activeApi}
          disabled={disabled}
          filePath={filePath}
          formatJson
          highlight={highlight}
          initialValue={initialValue}
          key={remountKey}
          onChange={onChange}
          onCursorChange={onCursorChange}
          onFormatJsonError={onFormatJsonError}
          onSave={onSave}
        />
      </div>
    </div>
  )
}
