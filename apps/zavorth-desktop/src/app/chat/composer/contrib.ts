import { useMemo } from 'react'

import { useContributions } from '@/contrib/react/use-contributions'
import { registry } from '@/contrib/registry'
import type { TodoItem } from '@/lib/todos'
import type { ComposerAttachment } from '@/store/composer'
import type { ComposerAction } from '@/store/composer-actions'

export const COMPOSER_AREAS = {
  actions: 'composer.actions',
  atCompletions: 'composer.atCompletions',
  attachments: 'composer.attachments',
  bottom: 'composer.bottom',
  leading: 'composer.leading',
  microActions: 'composer.microActions',
  middleware: 'composer.middleware',
  top: 'composer.top',
  underside: 'composer.underside'
} as const

export interface ComposerDraft {
  attachments?: ComposerAttachment[]
  text: string
}

export interface ComposerMiddleware {
  handler: (draft: ComposerDraft) => ComposerDraft | null | Promise<ComposerDraft | null>
}

export interface ComposerAtCompletionItem {
  display?: string
  icon?: string
  insert: string
  meta?: string
}

export interface ComposerAtCompletionSource {
  provide: (query: string) => ComposerAtCompletionItem[]
}

export interface ComposerAttachmentContext {
  insertText: (text: string) => void
}

export interface ComposerAttachmentProvider {
  icon?: string
  label: string
  run: (ctx: ComposerAttachmentContext) => void | Promise<void>
}

export async function runComposerMiddleware(draft: ComposerDraft): Promise<ComposerDraft | null> {
  let activeDraft = draft

  for (const contribution of registry.getArea(COMPOSER_AREAS.middleware)) {
    const middlewareInstance = contribution.data as ComposerMiddleware | undefined

    if (!middlewareInstance?.handler) {
      continue
    }

    try {
      const transformedDraft = await middlewareInstance.handler(activeDraft)
      if (transformedDraft === null) {
        return null
      }
      activeDraft = transformedDraft
    } catch {
      // Degrade gracefully: skip faulty middleware to prevent draft loss
    }
  }

  return activeDraft
}

export function useComposerAttachmentProviders(): Array<ComposerAttachmentProvider & { key: string }> {
  return useContributions(COMPOSER_AREAS.attachments)
    .map(contrib => ({
      key: `${contrib.source ?? 'core'}:${contrib.id}`,
      ...(contrib.data as ComposerAttachmentProvider)
    }))
    .filter(provider => Boolean(provider.label && provider.run))
}

export interface ComposerMicroActionContext {
  busy: boolean
  sessionId: string
  todos: readonly TodoItem[]
}

export interface ComposerMicroActionProvider {
  resolve: (ctx: ComposerMicroActionContext) => ComposerAction[]
}

export function useComposerMicroActionProviders(): ComposerMicroActionProvider[] {
  const registeredContributions = useContributions(COMPOSER_AREAS.microActions)

  return useMemo(
    () =>
      registeredContributions
        .map(contrib => contrib.data as ComposerMicroActionProvider)
        .filter(provider => typeof provider?.resolve === 'function'),
    [registeredContributions]
  )
}
