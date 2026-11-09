import { NEW_SESSION_TITLE } from '@/lib/chat-runtime'
import { useStoreSelector } from '@/lib/use-session-slice'
import { $draftTitles, draftTitleIn } from '@/store/composer'

export interface SessionDraftTitleProps {
  scope: null | string
}

export function SessionDraftTitle({ scope }: SessionDraftTitleProps) {
  return useStoreSelector($draftTitles, titles => draftTitleIn(titles, scope)) || NEW_SESSION_TITLE
}
