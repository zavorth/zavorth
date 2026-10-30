import React, { useState } from 'react'
import { X, Loader2 } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import { synthesizeSkill } from '@/store/capabilities'
import { cn } from '@/lib/utils'

export interface SkillSynthesizerModalProps {
  isOpen: boolean
  onClose: () => void
}

export const SkillSynthesizerModal: React.FC<SkillSynthesizerModalProps> = ({ isOpen, onClose }) => {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [instructions, setInstructions] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !instructions.trim() || isSubmitting) return

    setIsSubmitting(true)
    setError(null)

    const res = await synthesizeSkill(
      name.trim(),
      description.trim() || 'Dynamic autonomous skill',
      instructions.trim()
    )

    setIsSubmitting(false)
    if (res.ok) {
      setName('')
      setDescription('')
      setInstructions('')
      onClose()
    } else {
      setError(res.error || 'Failed to synthesize dynamic skill')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-white/10 bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 bg-zinc-950/40">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
              <AnimatedIcon name="Sparkles" animated className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Synthesize Dynamic Skill</h2>
              <p className="text-[11px] text-zinc-400">
                Self-configuration & dynamic capability compilation for Zavorth Agent
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300">Skill Name (Slug)</label>
            <input
              type="text"
              placeholder="e.g. kubernetes-debugger"
              value={name}
              onChange={e => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950/80 px-3 py-1.5 text-xs font-mono text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/50 focus:outline-hidden"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Summary Description</label>
            <input
              type="text"
              placeholder="e.g. Inspects Kubernetes pods, ingress routes and cluster events"
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950/80 px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/50 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Execution Directives (SKILL.md)</label>
            <textarea
              rows={6}
              placeholder="# Instructions\nWhen invoked, run kubectl get events..."
              value={instructions}
              onChange={e => setInstructions(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950/80 p-3 text-xs font-mono text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/50 focus:outline-hidden"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim() || !instructions.trim()}
              className={cn(
                'flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition-all',
                isSubmitting || !name.trim() || !instructions.trim()
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-emerald-500 cursor-pointer'
              )}
            >
              {isSubmitting ? (
                <>
                  <AnimatedIcon name="Loader2" animated className="size-3.5" />
                  <span>Compiling Skill...</span>
                </>
              ) : (
                <>
                  <AnimatedIcon name="Sparkles" animated className="size-3.5" />
                  <span>Synthesize & Register</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
