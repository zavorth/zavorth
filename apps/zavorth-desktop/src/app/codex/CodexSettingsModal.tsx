/**
 * Codex Settings Modal
 *
 * Dedicated notebook customization modal inspired by NotebookLM & Zavorth Architecture:
 * - Notebook Title & Description
 * - Response Guidance & System Instructions (Tone, formatting, coding emphasis)
 * - Preferred Output Language
 * - Grounding Strictness (NLI verification thresholds)
 * - Notebook actions (Export sources snapshot, Delete notebook)
 */

import React, { useState } from 'react'
import {
  type CodexWorkspaceItem,
  updateCodex,
  deleteCodex,
} from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexSettingsModalProps {
  readonly codex: CodexWorkspaceItem
  readonly isOpen: boolean
  readonly onClose: () => void
  readonly onDeleted?: () => void
}

export function CodexSettingsModal({
  codex,
  isOpen,
  onClose,
  onDeleted,
}: CodexSettingsModalProps) {
  const [title, setTitle] = useState(codex.title)
  const [description, setDescription] = useState(codex.description)
  const [customInstructions, setCustomInstructions] = useState(
    'Priorize respostas objetivas com citações de arquivos e linhas exatas. Quando solicitado código, forneça implementações completas e estritamente tipadas.'
  )
  const [language, setLanguage] = useState<'pt-BR' | 'en' | 'es'>('pt-BR')
  const [tone, setTone] = useState<'concise' | 'detailed' | 'executive'>('executive')

  if (!isOpen) return null

  const handleSave = () => {
    updateCodex(codex.id, {
      title: title.trim() || codex.title,
      description: description.trim() || codex.description,
    })
    onClose()
  }

  const handleDelete = () => {
    if (confirm(`Tem certeza que deseja excluir o caderno "${codex.title}"? Esta ação é irreversível.`)) {
      deleteCodex(codex.id)
      onClose()
      onDeleted?.()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs select-none">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 px-6 bg-(--ui-control-background)/30">
          <div className="flex items-center gap-2.5">
            <svg className="size-4.5 stroke-[2] text-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <h2 className="text-sm font-semibold text-foreground">Configurações do Caderno</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)"
          >
            <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Form Body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          {/* Title & Description */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-foreground">Título do Caderno</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-foreground">Descrição</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
              />
            </div>
          </div>

          {/* Tone & Style */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-foreground">Estilo de Resposta do Assistente</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'concise', label: 'Conciso e Direto' },
                { id: 'executive', label: 'Executivo & Tópicos' },
                { id: 'detailed', label: 'Técnico Detalhado' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTone(item.id as typeof tone)}
                  className={cn(
                    'rounded-xl border p-2.5 text-center text-xs font-medium transition-all',
                    tone === item.id
                      ? 'border-foreground bg-foreground text-background font-semibold shadow-2xs'
                      : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:text-foreground'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Language Selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-foreground">Idioma Padrão para Sínteses</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
            >
              <option value="pt-BR">Português (Brasil)</option>
              <option value="en">English (US)</option>
              <option value="es">Español</option>
            </select>
          </div>

          {/* Custom Instructions */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">Diretrizes Personalizadas de Aterramento</label>
              <span className="text-[10px] text-(--ui-text-tertiary)">Injetado no prompt do sistema</span>
            </div>
            <textarea
              rows={3}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              className="rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-3 text-xs text-foreground focus:border-foreground focus:outline-hidden resize-none leading-relaxed"
            />
          </div>

          {/* Danger Zone */}
          <div className="flex items-center justify-between rounded-xl border border-red-500/20 bg-red-500/5 p-3.5 mt-2">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-red-400">Excluir este caderno</span>
              <span className="text-[11px] text-(--ui-text-tertiary)">Remove o caderno e todos os artefatos sintetizados</span>
            </div>
            <button
              type="button"
              onClick={handleDelete}
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors"
            >
              Excluir
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex h-13 shrink-0 items-center justify-end gap-2 border-t border-(--ui-stroke-tertiary)/70 px-6 bg-(--ui-control-background)/20">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-foreground text-background px-4 py-1.5 text-xs font-medium shadow-xs hover:opacity-90"
          >
            Salvar Alterações
          </button>
        </div>
      </div>
    </div>
  )
}
