import { useState, type ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { Upload } from '@/lib/icons'

interface ShareControlsProps {
  imported?: boolean
  onImport?: (code: string) => null | string
  onResetMap?: () => void
  shareCode?: string
}

export function ShareControls({
  imported = false,
  onImport,
  onResetMap,
  shareCode
}: ShareControlsProps): ReactElement {
  const { t } = useI18n()
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editorValue, setEditorValue] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)

  const normalizedShareCode = (shareCode ?? '').trim()
  const trimmedValue = editorValue.trim()
  const canTriggerImport = trimmedValue !== '' && trimmedValue !== normalizedShareCode

  const handleImportExecution = () => {
    if (!trimmedValue) {
      setValidationError(t.starmap.importEmpty)
      return
    }

    const errorResult = onImport?.(trimmedValue) ?? null
    setValidationError(errorResult)

    if (errorResult === null) {
      setIsDialogOpen(false)
    }
  }

  return (
    <div className="flex items-center gap-1">
      {imported && (
        <Button
          className="text-muted-foreground hover:text-foreground"
          onClick={() => onResetMap?.()}
          size="xs"
          variant="text"
        >
          {t.starmap.resetToMine}
        </Button>
      )}

      <Dialog
        onOpenChange={isOpen => {
          setIsDialogOpen(isOpen)
          setValidationError(null)

          if (isOpen) {
            setEditorValue(shareCode ?? '')
          }
        }}
        open={isDialogOpen}
      >
        <Tip label={t.starmap.shareTitle}>
          <DialogTrigger asChild>
            <Button
              aria-label={t.starmap.shareTitle}
              className="text-muted-foreground hover:text-foreground"
              size="icon"
              variant="ghost"
            >
              <Upload className="size-3.5" />
            </Button>
          </DialogTrigger>
        </Tip>

        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t.starmap.shareTitle}</DialogTitle>
            <DialogDescription>{t.starmap.shareHint}</DialogDescription>
          </DialogHeader>

          <div className="group/code relative">
            <textarea
              aria-label={t.starmap.shareTitle}
              className="h-24 w-full resize-none rounded-md bg-foreground/5 p-2.5 pr-9 font-mono text-xs leading-relaxed break-all text-muted-foreground/90 outline-none transition placeholder:text-muted-foreground/50 focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring/40"
              onChange={event => {
                setEditorValue(event.target.value)
                setValidationError(null)
              }}
              placeholder={t.starmap.sharePlaceholder}
              spellCheck={false}
              value={editorValue}
            />
            {trimmedValue !== '' && (
              <CopyButton
                appearance="inline"
                className="absolute right-1.5 top-1.5 h-5 gap-0 rounded-md px-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/code:opacity-100 hover:opacity-100"
                iconClassName="size-3"
                label={t.starmap.copy}
                showLabel={false}
                text={editorValue}
              />
            )}
          </div>

          {validationError && (
            <p className="text-[0.7rem] text-destructive">{validationError}</p>
          )}

          <Button
            className="w-full"
            disabled={!canTriggerImport}
            onClick={handleImportExecution}
            type="button"
          >
            {t.starmap.importBtn}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
