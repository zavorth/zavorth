import { StatusRow } from '@/components/chat/status-row'
import { StatusSection } from '@/components/chat/status-section'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { type Translations, useI18n } from '@/i18n'
import { CornerDownLeft, iconSize, Pencil, SteeringWheel } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { isSteerableEntry, type QueuedPromptEntry } from '@/store/composer-queue'

export interface QueuePanelProps {
  busy: boolean
  editingId: string | null
  entries: QueuedPromptEntry[]
  onDelete: (id: string) => void
  onEdit: (entry: QueuedPromptEntry) => void
  onResume: () => void
  onSendNow: (id: string) => void
  onSteerNow?: (id: string) => void
  parked: boolean
}

const renderEntryPreviewText = (entry: QueuedPromptEntry, composerLocale: Translations['composer']) =>
  entry.displayKind === 'hidden'
    ? composerLocale.hiddenQueued
    : (entry.displayText ?? entry.text).trim() ||
      (entry.attachments.length > 0 ? composerLocale.attachmentOnly : composerLocale.emptyTurn)

export function QueuePanel({
  busy,
  editingId,
  entries,
  onDelete,
  onEdit,
  onResume,
  onSendNow,
  onSteerNow,
  parked
}: QueuePanelProps) {
  const { t } = useI18n()
  const composerLocale = t.composer

  if (entries.length === 0) {
    return null
  }

  return (
    <StatusSection
      accessory={
        parked ? (
          <Tip label={composerLocale.queueResumeTip}>
            <Button
              className="text-muted-foreground/75 hover:text-foreground/90"
              onClick={onResume}
              size="micro"
              type="button"
              variant="text"
            >
              {composerLocale.queueResume}
            </Button>
          </Tip>
        ) : undefined
      }
      icon={<Codicon className="text-muted-foreground/70" name={parked ? 'debug-pause' : 'layers'} size="0.8rem" />}
      label={parked ? composerLocale.queuedPaused(entries.length) : composerLocale.queued(entries.length)}
    >
      {entries.map(entry => {
        const isEditingCurrent = editingId === entry.id
        const attachmentCount = entry.attachments.length
        const canExecuteSteer = busy && Boolean(onSteerNow) && isSteerableEntry(entry)

        return (
          <StatusRow
            className={cn(
              isEditingCurrent &&
                'ring-1 ring-inset ring-[color-mix(in_srgb,var(--dt-composer-ring)_40%,transparent)] bg-accent/25'
            )}
            dismiss={{ label: composerLocale.queueDelete, onDismiss: () => onDelete(entry.id) }}
            key={entry.id}
            leading={<Codicon className="text-muted-foreground/70" name="comment" size="0.8rem" />}
            trailing={
              <>
                <Tip label={composerLocale.queueEdit}>
                  <Button
                    aria-label={composerLocale.queueEdit}
                    className="size-5 rounded-md"
                    disabled={Boolean(editingId) && !isEditingCurrent}
                    onClick={() => onEdit(entry)}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <Pencil className={iconSize.xs} />
                  </Button>
                </Tip>
                {canExecuteSteer && (
                  <Tip label={composerLocale.queueSteer}>
                    <Button
                      aria-label={composerLocale.queueSteer}
                      className="size-5 rounded-md"
                      disabled={isEditingCurrent}
                      onClick={() => onSteerNow?.(entry.id)}
                      size="icon-xs"
                      type="button"
                      variant="ghost"
                    >
                      <SteeringWheel className={iconSize.xs} />
                    </Button>
                  </Tip>
                )}
                <Tip label={busy ? composerLocale.queueSendNext : composerLocale.queueSend}>
                  <Button
                    aria-label={busy ? composerLocale.queueSendNext : composerLocale.queueSend}
                    className="size-5 rounded-md"
                    disabled={isEditingCurrent}
                    onClick={() => onSendNow(entry.id)}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <CornerDownLeft className={iconSize.xs} />
                  </Button>
                </Tip>
              </>
            }
            trailingVisible={isEditingCurrent}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.73rem] leading-4 text-foreground/92">
                {renderEntryPreviewText(entry, composerLocale)}
              </p>
              {(attachmentCount > 0 || isEditingCurrent) && (
                <div className="mt-0.5 flex items-center gap-1.5 text-[0.64rem] text-muted-foreground/75">
                  {attachmentCount > 0 && <span>{composerLocale.attachments(attachmentCount)}</span>}
                  {isEditingCurrent && (
                    <span className="text-[color-mix(in_srgb,var(--dt-composer-ring)_78%,var(--muted-foreground))]">
                      {composerLocale.editingInComposer}
                    </span>
                  )}
                </div>
              )}
            </div>
          </StatusRow>
        )
      })}
    </StatusSection>
  )
}
