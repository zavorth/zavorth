import { useStore } from '@nanostores/react'
import { useState, type ReactElement } from 'react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { GenerateButton } from '@/components/ui/generate-button'
import { SplitButton } from '@/components/ui/split-button'
import { Textarea } from '@/components/ui/textarea'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { isSubmitEnter } from '@/lib/ime'
import { formatCombo } from '@/lib/keybinds/combo'
import { notifyError } from '@/store/notifications'
import {
  $reviewCommitDefault,
  $reviewCommitMsgBusy,
  $reviewFiles,
  $reviewScopeTarget,
  $reviewShipBusy,
  $reviewShipInfo,
  cancelCommitMessage,
  type CommitAction,
  commitChanges,
  createOrOpenPr,
  generateCommitMessage
} from '@/store/review'

const ACTION_ICON_SIZE = '0.85rem'

export function ReviewShipBar(): ReactElement | null {
  const { t } = useI18n()
  const codingTranslations = t.statusStack.coding
  const modifiedFiles = useStore($reviewFiles)
  const shipInfo = useStore($reviewShipInfo)
  const activeScopeTarget = useStore($reviewScopeTarget)
  const isShipBusy = useStore($reviewShipBusy)
  const isGeneratingMessage = useStore($reviewCommitMsgBusy)
  const defaultCommitAction = useStore($reviewCommitDefault)
  const [commitMessageText, setCommitMessageText] = useState('')
  const pullRequestActionLabel = shipInfo.pr?.url ? codingTranslations.openPr : codingTranslations.createPr

  const hasModifiedFiles = modifiedFiles.length > 0
  const canExecuteCommit = hasModifiedFiles && commitMessageText.trim().length > 0 && !isShipBusy
  const canTriggerGenerate = hasModifiedFiles && !isGeneratingMessage && !isShipBusy

  if (!hasModifiedFiles) {
    return null
  }

  const handleCommitExecution = (action: CommitAction) => {
    if (!canExecuteCommit) {
      return
    }

    void commitChanges(commitMessageText, { push: action === 'commitPush' })
      .then(() => setCommitMessageText(''))
      .catch(err => notifyError(err, codingTranslations.commit))
  }

  const handleGenerateCommit = () => {
    if (!canTriggerGenerate) {
      return
    }

    void generateCommitMessage(commitMessageText)
      .then(generatedText => generatedText && setCommitMessageText(generatedText))
      .catch(err => notifyError(err, codingTranslations.generateCommitMessage))
  }

  return (
    <div className="flex shrink-0 flex-col gap-1.5 p-2" data-suppress-pane-reveal-side="">
      <div className="relative">
        <Textarea
          className="field-sizing-content max-h-40 min-h-0 resize-none pr-9"
          disabled={isGeneratingMessage}
          onChange={event => setCommitMessageText(event.target.value)}
          onKeyDown={event => {
            if ((event.metaKey || event.ctrlKey) && isSubmitEnter(event)) {
              event.preventDefault()
              handleCommitExecution(defaultCommitAction)
            }
          }}
          placeholder={codingTranslations.commitPlaceholder(formatCombo('mod+enter'))}
          rows={1}
          size="sm"
          value={commitMessageText}
        />
        <GenerateButton
          className="absolute top-px right-px h-6 w-8 rounded-l-none rounded-r-[2px]"
          disabled={!canTriggerGenerate}
          generating={isGeneratingMessage}
          generatingLabel={codingTranslations.stopGenerating}
          iconSize={ACTION_ICON_SIZE}
          label={codingTranslations.generateCommitMessage}
          onCancel={cancelCommitMessage}
          onGenerate={handleGenerateCommit}
        />
      </div>

      <div className="flex min-w-0">
        <SplitButton
          actions={[
            { id: 'commit', label: codingTranslations.commit },
            { id: 'commitPush', label: codingTranslations.commitAndPush }
          ]}
          className="min-w-0 flex-1"
          disabled={!canExecuteCommit}
          onTrigger={id => handleCommitExecution(id as CommitAction)}
          onValueChange={id => $reviewCommitDefault.set(id as CommitAction)}
          primaryIcon={<Codicon name="check" size={ACTION_ICON_SIZE} />}
          value={defaultCommitAction}
          variant="default"
        />
      </div>

      <div className="relative flex min-w-0 items-center">
        <Button
          className="min-w-0 flex-1 justify-center px-7 text-[0.7rem] text-muted-foreground/85 hover:text-foreground"
          disabled={!hasModifiedFiles}
          onClick={() => {
            if (!requestComposerSubmit(codingTranslations.agentShipPrompt, { target: activeScopeTarget })) {
              notifyError(new Error(codingTranslations.agentShipUnavailable), codingTranslations.agentShip)
            }
          }}
          size="sm"
          variant="ghost"
        >
          <span className="truncate underline underline-offset-2">{codingTranslations.agentShip}</span>
        </Button>
        <Tip label={shipInfo.ghReady ? pullRequestActionLabel : codingTranslations.ghMissing}>
          <span className="absolute inset-y-0 right-0 flex items-center">
            <Button
              aria-label={pullRequestActionLabel}
              className="size-7 text-muted-foreground/80 hover:text-foreground"
              disabled={!shipInfo.ghReady || isShipBusy}
              onClick={() => void createOrOpenPr().catch(err => notifyError(err, pullRequestActionLabel))}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="git-pull-request" size={ACTION_ICON_SIZE} />
            </Button>
          </span>
        </Tip>
      </div>
    </div>
  )
}
