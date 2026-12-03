import {
  resolveLocale,
  useTranslator,
  type MessageKey,
  type ZavorthLocale,
} from '@zavorth/ui';

export type ConversationUiLocale = ZavorthLocale;

export type ConversationMessageKey = Extract<MessageKey, `conversations.${string}`>;

export function resolveConversationLocale(raw?: string): ConversationUiLocale {
  const candidate = raw ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');
  return resolveLocale(candidate);
}

export function useConversationText(): (
  key: ConversationMessageKey,
  vars?: Readonly<Record<string, string | number>>,
) => string {
  const translate = useTranslator();
  return (key, vars) => translate(key, vars);
}
