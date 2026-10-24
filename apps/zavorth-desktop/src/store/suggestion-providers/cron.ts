import { requestComposerFocus, requestComposerInsert } from '@/app/chat/composer/focus'
import { translateNow } from '@/i18n'
import { registerDraftProvider } from '@/store/composer-suggestions'

const RECURRENCE_PATTERN =
  /(?<![\p{L}\p{N}-])(?:(?:every|each)\s+(?:\d+\s+)?(?:second|minute|hour|morning|afternoon|evening|night|day|weekday|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?|daily|weekly|monthly|nightly|hourly)(?![\p{L}\p{N}-])/giu

const STANDALONE_ADVERB_PATTERN = /^(daily|weekly|monthly|nightly|hourly)$/i

export function matchRecurrence(inputText: string): string | null {
  for (const matchResult of inputText.matchAll(RECURRENCE_PATTERN)) {
    const matchedPhrase = matchResult[0]

    if (
      STANDALONE_ADVERB_PATTERN.test(matchedPhrase) &&
      /^\s+\p{Lu}/u.test(inputText.slice(matchResult.index + matchedPhrase.length))
    ) {
      continue
    }

    return matchedPhrase
  }

  return null
}

registerDraftProvider('cron', async ({ text }) => {
  const getCronCopy = (key: string, ...args: unknown[]) =>
    translateNow(`composer.cronSuggestions.${key}`, ...args)
  const trimmedInput = text.trimStart()

  if (trimmedInput.startsWith('/') || trimmedInput.toLowerCase().startsWith(getCronCopy('prefix').toLowerCase())) {
    return []
  }

  const detectedPhrase = matchRecurrence(text)

  if (!detectedPhrase) {
    return []
  }

  return [
    {
      doneLabel: getCronCopy('done'),
      doneTip: getCronCopy('doneTip'),
      icon: 'calendar',
      id: 'schedule',
      invoke: async () => {
        requestComposerInsert(getCronCopy('prefix'), { mode: 'prefix' })
        requestComposerFocus()
      },
      label: getCronCopy('label'),
      provider: 'cron',
      tip: getCronCopy('tip', detectedPhrase),
      workingLabel: getCronCopy('label'),
      workingTip: getCronCopy('tip', detectedPhrase)
    }
  ]
})
