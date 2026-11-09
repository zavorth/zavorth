import type * as React from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { Globe } from '@/lib/icons'

const HTTP_PROTOCOL_REGEX = /^https?:\/\//i

export interface UrlDialogProps {
  inputRef: React.RefObject<HTMLInputElement | null>
  onChange: (value: string) => void
  onOpenChange: (open: boolean) => void
  onSubmit: () => void
  open: boolean
  value: string
}

export function UrlDialog({
  inputRef,
  onChange,
  onOpenChange,
  onSubmit,
  open,
  value
}: UrlDialogProps) {
  const { t } = useI18n()
  const composerI18n = t.composer
  const sanitizedValue = value.trim()
  const isValidUrlCandidate = sanitizedValue.length > 0 && HTTP_PROTOCOL_REGEX.test(sanitizedValue)

  const handleFormSubmission = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isValidUrlCandidate) {
      onSubmit()
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent bodyClassName="gap-5" className="max-w-md backdrop-blur-xl bg-background/90 border border-white/10 shadow-2xl rounded-2xl">
        <DialogHeader>
          <DialogTitle icon={Globe}>{composerI18n.attachUrlTitle}</DialogTitle>
          <DialogDescription>{composerI18n.attachUrlDesc}</DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={handleFormSubmission}>
          <div className="grid gap-1.5">
            <Input
              autoComplete="off"
              autoCorrect="off"
              className="bg-background/50 border-white/10 focus-visible:ring-primary/40"
              inputMode="url"
              onChange={e => onChange(e.target.value)}
              placeholder={composerI18n.urlPlaceholder}
              ref={inputRef}
              spellCheck={false}
              value={value}
            />
            {sanitizedValue.length > 0 && !isValidUrlCandidate && (
              <p className="text-xs text-muted-foreground/85 flex items-center gap-1">
                <span>{composerI18n.urlHintPre}</span>
                <span className="font-mono text-primary/90">https://…</span>
              </p>
            )}
          </div>

          <DialogFooter>
            <Button onClick={() => onOpenChange(false)} type="button" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button disabled={!isValidUrlCandidate} type="submit">
              {composerI18n.attach}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
