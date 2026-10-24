import { NEW_SESSION_TITLE } from '@/lib/chat-runtime'
import { useStoreSelector } from '@/lib/use-session-slice'
import { $draftTitles, draftTitleIn } from '@/store/composer'

export interface SessionDraftTitleProps {
  scope: string | null
}

export function SessionDraftTitle({ scope }: SessionDraftTitleProps) {
  const currentDraftTitle = useStoreSelector($draftTitles, titles => draftTitleIn(titles, scope))
  return currentDraftTitle || NEW_SESSION_TITLE
}
