import { atom } from 'nanostores'

import { requestComposerFocus, requestComposerInsert } from '@/app/chat/composer/focus'
import { triggerHaptic } from '@/lib/haptics'

export interface SideChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

export interface FrozenContext {
  messageCount: number
  lastUserPrompt?: string
}

export const $isSideChatOpen = atom<boolean>(false)
export const $sideChatParentSessionId = atom<string | null>(null)
export const $sideChatMessages = atom<SideChatMessage[]>([])
export const $sideChatDraft = atom<string>('')
export const $sideChatBusy = atom<boolean>(false)
export const $frozenContextSummary = atom<FrozenContext | null>(null)

export function openSideChat(
  parentSessionId: string,
  frozenContext?: FrozenContext
): void {
  $sideChatParentSessionId.set(parentSessionId)
  if (frozenContext) {
    $frozenContextSummary.set(frozenContext)
  }
  $isSideChatOpen.set(true)
}

export function closeSideChat(): void {
  $isSideChatOpen.set(false)
}

export function toggleSideChat(
  parentSessionId?: string,
  frozenContext?: FrozenContext
): void {
  const currentlyOpen = $isSideChatOpen.get()
  if (currentlyOpen) {
    closeSideChat()
  } else if (parentSessionId) {
    openSideChat(parentSessionId, frozenContext)
  } else {
    $isSideChatOpen.set(true)
  }
}

export function addSideChatMessage(role: 'user' | 'assistant', content: string): SideChatMessage {
  const message: SideChatMessage = {
    id: `side-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role,
    content: content.trim(),
    timestamp: Date.now()
  }

  $sideChatMessages.set([...$sideChatMessages.get(), message])
  return message
}

export function clearSideChat(): void {
  $sideChatMessages.set([])
  $sideChatDraft.set('')
  $sideChatBusy.set(false)
}

export function setSideChatDraft(draft: string): void {
  $sideChatDraft.set(draft)
}

export function setSideChatBusy(busy: boolean): void {
  $sideChatBusy.set(busy)
}

/**
 * Inserts the side-chat conclusion or response into the active main composer.
 */
export function insertConclusionIntoMainChat(conclusion: string): void {
  const trimmed = conclusion.trim()
  if (!trimmed) return

  triggerHaptic('submit')
  requestComposerInsert(trimmed, { mode: 'block', target: 'active' })
  requestComposerFocus('active')
}
