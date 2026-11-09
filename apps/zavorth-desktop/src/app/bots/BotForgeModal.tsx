import React, { useState, useEffect } from 'react'
import {
  X,
  Bot,
  Database,
  Shield,
  Cloud,
  Globe,
  Terminal,
  Loader2,
  Check,
  Upload,
  FileCode,
  Sparkles
} from '@/lib/icons'
import { SlidersHorizontal as Sliders } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useStore } from '@nanostores/react'

import {
  $botForgeModalOpen,
  $editingBot,
  $isSynthesizingBot,
  $botOperationError,
  closeBotForgeModal,
  saveBot,
  synthesizeBot,
  importBotPersona
} from '@/store/bots'
import { type BotPersona, type PersonaIsolationMode } from '@/domain/bot/BotPersona'
import { cn } from '@/lib/utils'

const AVAILABLE_TOOLS = [
  'read_file',
  'write_file',
  'edit_file',
  'run_command',
  'grep_search',
  'git_diff',
  'database_query',
  'database_explain',
  'playwright_browser',
  'read_url_content',
  'terminal_exec',
  'docker_compose'
]

const AVATAR_OPTIONS = [
  { id: 'robot', label: 'Robot', icon: Bot },
  { id: 'database', label: 'Database', icon: Database },
  { id: 'shield', label: 'Shield', icon: Shield },
  { id: 'cloud', label: 'Cloud', icon: Cloud },
  { id: 'globe', label: 'Globe', icon: Globe },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'sparkle', label: 'Sparkle', icon: Sparkles }
]

export const BotForgeModal: React.FC = () => {
  const isOpen = useStore($botForgeModalOpen)
  const editingBot = useStore($editingBot)
  const isSynthesizing = useStore($isSynthesizingBot)
  const operationError = useStore($botOperationError)

  const [activeTab, setActiveTab] = useState<'intent' | 'manual' | 'import'>('intent')

  // Intent form state
  const [intentInput, setIntentInput] = useState('')
  const [customIdInput, setCustomIdInput] = useState('')

  // Import form state
  const [importJson, setImportJson] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [isImporting, setIsImporting] = useState(false)

  // Manual form state
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [avatar, setAvatar] = useState('robot')
  const [isolationMode, setIsolationMode] = useState<PersonaIsolationMode>('direct')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [selectedTools, setSelectedTools] = useState<string[]>(['read_file'])
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (editingBot) {
      setActiveTab('manual')
      setId(editingBot.id)
      setName(editingBot.name)
      setRole(editingBot.role)
      setAvatar(editingBot.avatar || 'robot')
      setIsolationMode(editingBot.isolationMode || 'direct')
      setSystemPrompt(editingBot.systemPrompt)
      setSelectedTools(editingBot.allowedTools ? [...editingBot.allowedTools] : ['read_file'])
    } else {
      setActiveTab('intent')
      setId('')
      setName('')
      setRole('')
      setAvatar('robot')
      setIsolationMode('direct')
      setSystemPrompt('')
      setSelectedTools(['read_file', 'edit_file', 'write_file', 'run_command'])
      setIntentInput('')
      setCustomIdInput('')
    }
  }, [editingBot, isOpen])

  if (!isOpen) {
    return null
  }

  const toggleTool = (tool: string) => {
    setSelectedTools(prev =>
      prev.includes(tool) ? prev.filter(t => t !== tool) : [...prev, tool]
    )
  }

  const handleSynthesize = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!intentInput.trim() || isSynthesizing) return

    const result = await synthesizeBot(intentInput.trim(), customIdInput.trim() || undefined)
    if (result.ok) {
      closeBotForgeModal()
    }
  }

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id.trim() || !name.trim() || !systemPrompt.trim() || isSubmitting) return

    setIsSubmitting(true)
    const personaToSave: BotPersona = {
      id: id.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      name: name.trim(),
      role: role.trim() || 'Autonomous Specialist',
      avatar,
      systemPrompt: systemPrompt.trim(),
      modelPreference: editingBot?.modelPreference ?? null,
      allowedTools: selectedTools,
      allowedDomains: editingBot?.allowedDomains ?? null,
      isolationMode,
      passiveInspectionEnabled: editingBot?.passiveInspectionEnabled ?? true,
      scheduleRoutines: editingBot?.scheduleRoutines ?? [],
      posture: editingBot?.posture ?? { precision: 0.9, thoroughness: 0.9 },
      metadata: {
        ...(editingBot?.metadata ?? {}),
        manualConfig: true,
        savedAt: new Date().toISOString()
      },
      createdAt: editingBot?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    const result = await saveBot(personaToSave)
    setIsSubmitting(false)
    if (result.ok) {
      closeBotForgeModal()
    }
  }

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!importJson.trim() || isImporting) return

    setIsImporting(true)
    setImportError(null)

    const result = await importBotPersona(importJson.trim())
    setIsImporting(false)
    if (result.ok) {
      closeBotForgeModal()
    } else {
      setImportError(result.error || 'Failed to import persona bundle')
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = event => {
      const content = event.target?.result
      if (typeof content === 'string') {
        setImportJson(content)
        setImportError(null)
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="relative flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-white/10 bg-(--ui-bg-card) shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 bg-(--ui-bg-chrome)/40">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-lg border border-(--ui-green)/20 bg-(--ui-green)/10 text-(--ui-green)">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {editingBot ? 'Edit Sovereign Persona' : 'Sovereign Persona Forge'}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Trans-surface autonomous agents with native tool encapsulation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeBotForgeModal}
            className="rounded-lg p-1 text-muted-foreground hover:bg-(--ui-bg-elevado) hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        {!editingBot && (
          <div className="flex border-b border-white/5 bg-(--ui-bg-chrome)/20 px-5 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('intent')}
              className={cn(
                'flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                activeTab === 'intent'
                  ? 'border-(--ui-green) text-(--ui-green)'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Sparkles className="size-3.5" />
              <span>Natural Language Intent</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={cn(
                'flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                activeTab === 'manual'
                  ? 'border-(--ui-green) text-(--ui-green)'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Sliders className="size-3.5" />
              <span>Manual Specification</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={cn(
                'flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                activeTab === 'import'
                  ? 'border-(--ui-green) text-(--ui-green)'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Upload className="size-3.5" />
              <span>Import Persona</span>
            </button>
          </div>
        )}

        {/* Modal Error Banner */}
        {operationError && (
          <div className="mx-5 mt-4 rounded-lg border border-(--ui-red)/30 bg-(--ui-red)/10 p-2.5 text-xs text-(--ui-red)">
            {operationError}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'intent' && !editingBot ? (
            <form onSubmit={handleSynthesize} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-foreground">
                  Specialist Purpose & Directives
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Describe what the bot should specialize in. The compiler will derive tools, posture, and system contracts.
                </p>
                <textarea
                  rows={4}
                  value={intentInput}
                  onChange={e => setIntentInput(e.target.value)}
                  placeholder="e.g. You are a PostgreSQL expert that audits index usage, deadlock logs, explains query plans, and recommends composite indexes."
                  className="mt-2 w-full rounded-xl border border-white/10 bg-(--ui-bg-chrome)/80 p-3 text-xs text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Bot Identifier (Optional)
                </label>
                <input
                  type="text"
                  value={customIdInput}
                  onChange={e => setCustomIdInput(e.target.value)}
                  placeholder="e.g. postgres-optimizer"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-(--ui-bg-chrome)/80 px-3 py-2 text-xs font-mono text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end pt-3">
                <button
                  type="submit"
                  disabled={!intentInput.trim() || isSynthesizing}
                  className={cn(
                    'flex items-center gap-2 rounded-xl bg-(--ui-green) px-4 py-2 text-xs font-medium text-white shadow-sm transition-all',
                    !intentInput.trim() || isSynthesizing
                      ? 'opacity-50 cursor-not-allowed'
                      : 'hover:bg-(--ui-green)/90 cursor-pointer'
                  )}
                >
                  {isSynthesizing ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Synthesizing Persona...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-3.5" />
                      <span>Synthesize Sovereign Bot</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleManualSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground">Identifier (@id)</label>
                  <input
                    type="text"
                    disabled={!!editingBot}
                    value={id}
                    onChange={e => setId(e.target.value)}
                    placeholder="e.g. code-auditor"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-(--ui-bg-chrome)/80 px-3 py-1.5 text-xs font-mono text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden disabled:opacity-50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground">Display Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Security Auditor"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-(--ui-bg-chrome)/80 px-3 py-1.5 text-xs text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">Role & Subtitle</label>
                <input
                  type="text"
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  placeholder="e.g. Vulnerability Assessment & Threat Modeling"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-(--ui-bg-chrome)/80 px-3 py-1.5 text-xs text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground">Avatar Icon</label>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {AVATAR_OPTIONS.map(opt => {
                      const IconComp = opt.icon
                      const isSelected = avatar === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAvatar(opt.id)}
                          className={cn(
                            'flex size-7 items-center justify-center rounded-lg border transition-colors cursor-pointer',
                            isSelected
                              ? 'border-(--ui-green)/50 bg-(--ui-green)/20 text-(--ui-green)'
                              : 'border-white/10 bg-(--ui-bg-elevado)/60 text-muted-foreground hover:text-foreground'
                          )}
                          title={opt.label}
                        >
                          <IconComp className="size-3.5" />
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground">Isolation Mode</label>
                  <select
                    value={isolationMode}
                    onChange={e => setIsolationMode(e.target.value as PersonaIsolationMode)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-(--ui-bg-chrome)/80 px-3 py-1.5 text-xs text-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                  >
                    <option value="direct">direct (Host Execution)</option>
                    <option value="docker">docker (Containerized Sandbox)</option>
                    <option value="temp-worktree">temp-worktree (Isolated Git Branch)</option>
                    <option value="wsl">wsl (WSL Subsystem)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">System Prompt</label>
                <textarea
                  rows={4}
                  value={systemPrompt}
                  onChange={e => setSystemPrompt(e.target.value)}
                  placeholder="You are an autonomous specialist..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-(--ui-bg-chrome)/80 p-3 text-xs text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">Allowed Tool Access</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {AVAILABLE_TOOLS.map(tool => {
                    const isChecked = selectedTools.includes(tool)
                    return (
                      <button
                        key={tool}
                        type="button"
                        onClick={() => toggleTool(tool)}
                        className={cn(
                          'flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] transition-colors cursor-pointer',
                          isChecked
                            ? 'border-(--ui-green)/40 bg-(--ui-green)/15 text-(--ui-green)'
                            : 'border-white/5 bg-(--ui-bg-elevado)/40 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {isChecked && <Check className="size-3 text-(--ui-green)" />}
                        <span>{tool}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={closeBotForgeModal}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado) transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !id.trim() || !name.trim() || !systemPrompt.trim()}
                  className={cn(
                    'flex items-center gap-2 rounded-xl bg-(--ui-green) px-4 py-2 text-xs font-medium text-white shadow-sm transition-all',
                    isSubmitting || !id.trim() || !name.trim() || !systemPrompt.trim()
                      ? 'opacity-50 cursor-not-allowed'
                      : 'hover:bg-(--ui-green)/90 cursor-pointer'
                  )}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingBot ? 'Update Persona' : 'Register Persona'}</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'import' && !editingBot && (
            <form onSubmit={handleImportSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-foreground">
                  Import File (.json or .zavorth-bot.json)
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Select a persona bundle exported from Zavorth or another sovereign agent node.
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-(--ui-bg-chrome)/80 px-4 py-2 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado) transition-colors cursor-pointer">
                    <Upload className="size-3.5 text-(--ui-green)" />
                    <span>Choose File</span>
                    <input
                      type="file"
                      accept=".json,.zavorth-bot.json"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[11px] font-mono text-muted-foreground">or paste JSON below</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground">
                  Persona JSON Payload
                </label>
                <textarea
                  rows={8}
                  value={importJson}
                  onChange={e => {
                    setImportJson(e.target.value)
                    setImportError(null)
                  }}
                  placeholder='{\n  "id": "my-specialist",\n  "name": "My Specialist",\n  "role": "Security Auditor",\n  "systemPrompt": "..."\n}'
                  className="mt-2 w-full rounded-xl border border-white/10 bg-(--ui-bg-chrome)/80 p-3 font-mono text-xs text-foreground placeholder-muted-foreground focus:border-(--ui-green)/50 focus:outline-hidden"
                  required
                />
              </div>

              {importError && (
                <div className="rounded-lg border border-(--ui-red)/30 bg-(--ui-red)/10 p-2.5 text-xs text-(--ui-red)">
                  {importError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={closeBotForgeModal}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado) transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isImporting || !importJson.trim()}
                  className={cn(
                    'flex items-center gap-2 rounded-xl bg-(--ui-green) px-4 py-2 text-xs font-medium text-white shadow-sm transition-all',
                    isImporting || !importJson.trim()
                      ? 'opacity-50 cursor-not-allowed'
                      : 'hover:bg-(--ui-green)/90 cursor-pointer'
                  )}
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Validating & Importing...</span>
                    </>
                  ) : (
                    <span>Validate & Import Persona</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
