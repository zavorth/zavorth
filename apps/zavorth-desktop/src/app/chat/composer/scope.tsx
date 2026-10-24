import type { ReadableAtom } from 'nanostores'
import { createContext, useContext } from 'react'

import type { ChatMessage } from '@/lib/chat-messages'
import { type ComposerAttachmentScope, mainComposerScope } from '@/store/composer'
import { $activeSessionAwaitingInput } from '@/store/prompts'
import { $messages } from '@/store/session'

import type { ComposerTarget } from './focus'

export interface ComposerScope {
  $awaitingInput: ReadableAtom<boolean>
  $messages: ReadableAtom<ChatMessage[]>
  attachments: ComposerAttachmentScope
  target: ComposerTarget
}

export const MAIN_COMPOSER_SCOPE: ComposerScope = {
  $awaitingInput: $activeSessionAwaitingInput,
  $messages,
  attachments: mainComposerScope,
  target: 'main'
}

const ComposerScopeContext = createContext<ComposerScope>(MAIN_COMPOSER_SCOPE)

export const ComposerScopeProvider = ComposerScopeContext.Provider

export const useComposerScope = (): ComposerScope => useContext(ComposerScopeContext)

const ComposerSurfaceContext = createContext<string | null>(null)

export const ComposerSurfaceProvider = ComposerSurfaceContext.Provider

export const useComposerSurfaceId = (): string | null => useContext(ComposerSurfaceContext)
