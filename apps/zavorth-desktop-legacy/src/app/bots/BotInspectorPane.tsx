import React, { useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  Bot,
  Database,
  Shield,
  Cloud,
  Globe,
  Terminal,
  Edit3,
  Copy,
  Check,
  Download,
  Trash2,
  Cpu,
  Layers3 as Layers,
  Wrench,
  Clock,
  Sparkles
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import { $botsList, deleteBot, exportBotPersona, openBotForgeModal } from '@/store/bots'
import { BotPersonaAggregate } from '@/domain/bot/BotPersonaAggregate'
import { closeRightRailTab, previewTabId, type PreviewTab } from '@/store/preview'
import { cn } from '@/lib/utils'

export interface BotInspectorPaneProps {
  botId: string
}

function renderAvatar(avatar: string) {
  const norm = String(avatar || '').toLowerCase()
  if (norm === 'database') return <Database className="size-5 text-(--ui-green)" />
  if (norm === 'shield') return <Shield className="size-5 text-(--ui-yellow)" />
  if (norm === 'cloud') return <Cloud className="size-5 text-(--ui-cyan)" />
  if (norm === 'globe') return <Globe className="size-5 text-(--ui-cyan)" />
  if (norm === 'sparkle' || norm === 'sparkles') return <Sparkles className="size-5 text-(--ui-purple)" />
  if (norm === 'terminal') return <Terminal className="size-5 text-(--ui-green)" />
  return <Bot className="size-5 text-(--ui-blue)" />
}

export const BotInspectorPane: React.FC<BotInspectorPaneProps> = ({ botId }) => {
  const bots = useStore($botsList)
  const bot = bots.find(b => b.id === botId)
  const [copied, setCopied] = useState(false)
  const [exported, setExported] = useState(false)

  if (!bot) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <Bot className="size-8 text-muted-foreground/60 mb-2" />
        <h3 className="text-xs font-semibold text-foreground">Bot Persona Not Found</h3>
        <p className="mt-1 text-[11px] text-muted-foreground">
          The requested bot persona @{botId} does not exist or has been deleted.
        </p>
      </div>
    )
  }

  const aggregate = BotPersonaAggregate.fromExisting(bot)
  const compiledPosture = aggregate.compilePostureDirectives()

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(bot.systemPrompt)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore clipboard write failure
    }
  }

  const handleExport = async () => {
    const res = await exportBotPersona(bot)
    if (res.ok) {
      setExported(true)
      setTimeout(() => setExported(false), 2000)
    }
  }

  const handleDelete = async () => {
    const confirmed = window.confirm(`Are you sure you want to delete sovereign persona @${bot.id}?`)
    if (confirmed) {
      await deleteBot(bot.id)
      const tabId = previewTabId({
        kind: 'bot',
        label: bot.name,
        source: 'manual',
        url: `bot://${bot.id}`
      })
      closeRightRailTab(tabId)
    }
  }

  return (
    <div className="flex h-full flex-col bg-(--ui-bg-chrome) text-foreground overflow-y-auto p-4 space-y-4">
      {/* Header Profile Box */}
      <div className="rounded-xl border border-white/10 bg-(--ui-bg-card)/60 p-4 backdrop-blur-md">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl border border-white/10 bg-(--ui-bg-elevado)/80 shadow-xs">
              {renderAvatar(bot.avatar)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">{bot.name}</h2>
                <span className="font-mono text-xs text-(--ui-green)">@{bot.id}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{bot.role}</p>
            </div>
          </div>

          <span
            className={cn(
              'rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide',
              bot.isolationMode === 'docker'
                ? 'border-(--ui-blue)/30 bg-(--ui-blue)/10 text-(--ui-blue)'
                : bot.isolationMode === 'temp-worktree'
                  ? 'border-(--ui-yellow)/30 bg-(--ui-yellow)/10 text-(--ui-yellow)'
                  : 'border-white/10 bg-(--ui-bg-elevado) text-muted-foreground'
            )}
          >
            {bot.isolationMode}
          </span>
        </div>

        {/* Action Toolbar */}
        <div className="mt-4 flex items-center gap-2 border-t border-white/5 pt-3">
          <button
            type="button"
            onClick={() => openBotForgeModal(bot)}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-(--ui-bg-elevado) px-2.5 py-1 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado)/80 transition-colors cursor-pointer"
          >
            <Edit3 className="size-3 text-muted-foreground" />
            <span>Edit in Forge</span>
          </button>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-(--ui-bg-elevado) px-2.5 py-1 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado)/80 transition-colors cursor-pointer"
          >
            {copied ? <Check className="size-3 text-(--ui-green)" /> : <Copy className="size-3 text-muted-foreground" />}
            <span>{copied ? 'Copied' : 'Copy Prompt'}</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-(--ui-bg-elevado) px-2.5 py-1 text-xs font-medium text-foreground hover:bg-(--ui-bg-elevado)/80 transition-colors cursor-pointer"
            title="Download .zavorth-bot.json and copy to clipboard"
          >
            {exported ? <Check className="size-3 text-(--ui-green)" /> : <Download className="size-3 text-muted-foreground" />}
            <span>{exported ? 'Exported' : 'Export Persona'}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className="flex items-center gap-1.5 rounded-lg border border-(--ui-red)/20 bg-(--ui-red)/10 px-2.5 py-1 text-xs font-medium text-(--ui-red) hover:bg-(--ui-red)/20 transition-colors cursor-pointer ml-auto"
          >
            <Trash2 className="size-3" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* System Prompt Directives */}
      <div className="rounded-xl border border-white/10 bg-(--ui-bg-card)/40 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">System Directives & Contracts</span>
          <span className="font-mono text-[10px] text-muted-foreground">{bot.systemPrompt.length} chars</span>
        </div>
        <div className="rounded-lg border border-white/5 bg-(--ui-bg-chrome)/80 p-3 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
          {bot.systemPrompt}
        </div>
      </div>

      {/* Posture Guidelines */}
      {compiledPosture && (
        <div className="rounded-xl border border-white/10 bg-(--ui-bg-card)/40 p-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Cpu className="size-3.5 text-(--ui-blue)" />
            <span>Behavioral Posture Matrix</span>
          </div>
          <div className="rounded-lg border border-white/5 bg-(--ui-bg-chrome)/80 p-3 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap">
            {compiledPosture}
          </div>
        </div>
      )}

      {/* Tool Entitlements */}
      <div className="rounded-xl border border-white/10 bg-(--ui-bg-card)/40 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Wrench className="size-3.5 text-(--ui-green)" />
            <span>Allowed Tools ({bot.allowedTools?.length ?? 0})</span>
          </div>
        </div>

        {bot.allowedTools && bot.allowedTools.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {bot.allowedTools.map(tool => (
              <span
                key={tool}
                className="rounded-md border border-white/10 bg-(--ui-bg-elevado) px-2 py-0.5 font-mono text-xs text-foreground"
              >
                {tool}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">No tools granted (read-only conversational mode).</p>
        )}
      </div>

      {/* Execution Environment */}
      <div className="rounded-xl border border-white/10 bg-(--ui-bg-card)/40 p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Layers className="size-3.5 text-(--ui-cyan)" />
          <span>Execution Isolation Boundary</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Mode:{' '}
          <span className="font-mono text-foreground font-semibold">{bot.isolationMode}</span>
          {' — '}
          {bot.isolationMode === 'direct' && 'Executes directly on host with standard system protections.'}
          {bot.isolationMode === 'docker' && 'Executes inside an ephemeral, hardened Docker container.'}
          {bot.isolationMode === 'temp-worktree' && 'Executes in a temporary detached git worktree.'}
          {bot.isolationMode === 'wsl' && 'Executes within Windows Subsystem for Linux virtualization.'}
        </p>
      </div>

      {/* Timestamps & Audit */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground font-mono">
        <div className="flex items-center gap-1">
          <Clock className="size-3" />
          <span>Created: {new Date(bot.createdAt).toLocaleDateString()}</span>
        </div>
        <span>Updated: {new Date(bot.updatedAt).toLocaleTimeString()}</span>
      </div>
    </div>
  )
}
