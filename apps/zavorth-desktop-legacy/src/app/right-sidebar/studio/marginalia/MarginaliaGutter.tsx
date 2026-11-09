import { useStore } from '@nanostores/react'
import { useState } from 'react'
import { X, Sparkles, MessageSquarePlus } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useI18n } from '@/i18n'
import {
  $activeAnchor,
  $activeMarginaliaId,
  $marginaliaNotes,
  addMarginaliaNote,
  proposeCoauthoringChange
} from '@/store/studio-marginalia'
import { MarginaliaCard } from './MarginaliaCard'

export function MarginaliaGutter() {
  const notes = useStore($marginaliaNotes)
  const activeAnchor = useStore($activeAnchor)
  const activeId = useStore($activeMarginaliaId)
  const { t } = useI18n()

  const [composerText, setComposerText] = useState('')
  const [isComposing, setIsComposing] = useState(false)

  const handleAddNote = () => {
    if (!composerText.trim()) return
    const anchor = activeAnchor ?? {
      targetSelector: 'body',
      elementTag: 'CANVAS',
      textSnippet: 'Document Canvas',
      revision: 1
    }

    const newNote = addMarginaliaNote(anchor, composerText.trim(), 'user')

    // Simulate / prepare Zavorth coauthoring proposal if prompt contains refactor keywords
    if (
      composerText.toLowerCase().includes('change') ||
      composerText.toLowerCase().includes('glow') ||
      composerText.toLowerCase().includes('title') ||
      composerText.toLowerCase().includes('mude') ||
      composerText.toLowerCase().includes('ajuste')
    ) {
      setTimeout(() => {
        proposeCoauthoringChange(newNote.id, {
          summary: 'Refined styling and typography',
          beforeHtml: `<h1>Zavorth Studio</h1>`,
          afterHtml: `<h1 class="gradient-glow">Zavorth Autonomous Studio</h1>`,
          rationale: 'Coauthored by Zavorth based on marginalia annotation'
        })
      }, 300)
    }

    setComposerText('')
    setIsComposing(false)
  }

  return (
    <aside
      data-testid="marginalia-gutter"
      className="flex flex-col w-72 shrink-0 border-l border-white/10 bg-[#0a0c14]/90 p-3 backdrop-blur-md overflow-hidden"
    >
      {/* Gutter Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-cyan-400" />
          <span className="font-semibold text-xs text-white/90">
            {t.studio?.marginaliaTitle ?? 'Block Marginalia'}
          </span>
          <span className="rounded-full bg-cyan-500/10 px-1.5 py-0.2 font-mono text-[10px] text-cyan-400">
            {notes.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsComposing(prev => !prev)}
          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors"
        >
          {isComposing ? (
            <X className="h-3 w-3" />
          ) : (
            <span>{t.studio?.marginaliaAddNote ?? 'Add Note'}</span>
          )}
        </button>
      </div>

      {/* Inline Note Composer */}
      {isComposing && (
        <div className="mt-3 rounded-xl border border-cyan-500/30 bg-[#121524] p-2.5 shadow-lg">
          <div className="flex items-center gap-1.5 mb-2 text-[10px] font-mono text-cyan-400">
            <Sparkles className="h-3 w-3" />
            <span>
              {activeAnchor
                ? `${t.studio?.marginaliaAnchor ?? 'Anchor'}: ${activeAnchor.elementTag} (${activeAnchor.targetSelector})`
                : 'Whole Document Canvas'}
            </span>
          </div>
          <textarea
            value={composerText}
            onChange={e => setComposerText(e.target.value)}
            placeholder={
              t.studio?.marginaliaNotePlaceholder ??
              'Write an annotation or coauthoring instruction...'
            }
            rows={3}
            className="w-full resize-none rounded-lg border border-white/10 bg-black/40 p-2 text-xs text-white placeholder-white/30 focus:border-cyan-500/60 focus:outline-none"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsComposing(false)}
              className="px-2 py-1 text-[11px] text-white/40 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddNote}
              disabled={!composerText.trim()}
              className="rounded-lg bg-cyan-600 px-3 py-1 text-[11px] font-medium text-white shadow hover:bg-cyan-500 disabled:opacity-40"
            >
              Save Note
            </button>
          </div>
        </div>
      )}

      {/* Notes List */}
      <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {notes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-center text-white/40 text-xs p-4">
            <MessageSquarePlus className="h-8 w-8 text-white/20 mb-2 stroke-[1.5]" />
            <p>No block annotations yet.</p>
            <p className="text-[11px] text-white/30 mt-1">
              Select or hover any element in the canvas to add localized marginalia notes.
            </p>
          </div>
        ) : (
          notes.map(note => (
            <MarginaliaCard
              key={note.id}
              note={note}
              isActive={activeId === note.id}
            />
          ))
        )}
      </div>
    </aside>
  )
}
