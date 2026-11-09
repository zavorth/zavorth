/**
 * Add Source Modal Dialog
 *
 * Allows uploading files, pasting text, adding web links, or attaching audio.
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { addSourceToCodex } from '@/store/codex'

export interface AddSourceDialogProps {
  readonly codexId: string
  readonly open: boolean
  readonly onClose: () => void
}

export function AddSourceDialog({ codexId, open, onClose }: AddSourceDialogProps) {
  const [sourceType, setSourceType] = useState<'text' | 'file' | 'url'>('text')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return

    setIsSubmitting(true)
    try {
      addSourceToCodex(codexId, {
        title: title.trim(),
        content: content.trim(),
        mimeType: sourceType === 'url' ? 'text/html' : 'text/markdown',
      })
      setTitle('')
      setContent('')
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="flex w-full max-w-lg flex-col rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) shadow-2xl">
        <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Codicon name="add" className="size-4 text-blue-400" />
            <h3 className="text-sm font-semibold text-foreground">Adicionar Fonte ao Codex</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground"
          >
            <Codicon name="close" className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
          {/* Source Type Selector */}
          <div className="flex rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) p-0.5">
            <button
              type="button"
              onClick={() => setSourceType('text')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                sourceType === 'text'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              }`}
            >
              <Codicon name="edit" className="size-3.5" />
              <span>Texto / Notas</span>
            </button>

            <button
              type="button"
              onClick={() => setSourceType('file')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                sourceType === 'file'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              }`}
            >
              <Codicon name="file" className="size-3.5" />
              <span>Arquivo / Código</span>
            </button>

            <button
              type="button"
              onClick={() => setSourceType('url')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                sourceType === 'url'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              }`}
            >
              <Codicon name="link" className="size-3.5" />
              <span>URL / Link Web</span>
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-(--ui-text-secondary)">
              Título ou Nome da Fonte
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={sourceType === 'url' ? 'Ex: Artigo Documentação Oficial' : 'Ex: Apostila_Modulo_1.md'}
              className="w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-blue-500 focus:outline-hidden"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-(--ui-text-secondary)">
              {sourceType === 'url' ? 'Endereço Web (URL)' : 'Conteúdo do Documento'}
            </label>
            {sourceType === 'url' ? (
              <input
                type="url"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-blue-500 focus:outline-hidden"
                required
              />
            ) : (
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={6}
                placeholder="Cole aqui o texto, notas, especificações ou trechos que você quer que o agente aprenda..."
                className="w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-blue-500 focus:outline-hidden resize-none font-mono"
                required
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--ui-stroke-tertiary)">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background)"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !title.trim() || !content.trim()}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:bg-blue-500 disabled:opacity-50"
            >
              <Codicon name="check" className="size-3.5" />
              <span>{isSubmitting ? 'Ingerindo...' : 'Adicionar Fonte'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
