import { useState, useMemo, useEffect } from 'react'
import {
  Bot,
  Users,
  ShieldLock as ShieldCheck,
  Cpu,
  Plus,
  Play,
  Search,
  MessageCircle as MessageSquare,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Sparkles
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useNavigate } from 'react-router'
import { useStore } from '@nanostores/react'

import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  type AgentMemberEntity,
  type GroupChatAggregate,
  type GroupTurnMessage,
  DEFAULT_TOKEN_BUDGET
} from '@/domain/agent/models'
import { TurnOrchestrator } from '@/domain/agent/TurnOrchestrator'
import { CreateAgentGroupUseCase } from '@/application/agent/CreateAgentGroupUseCase'
import { OrchestrateGroupTurnUseCase } from '@/application/agent/OrchestrateGroupTurnUseCase'
import {
  $filteredBots,
  $botFilterQuery,
  loadBots,
  openBotForgeModal,
  openBotInRail,
  deleteBot,
  importBotPersona
} from '@/store/bots'
import { SovereignBotCard } from '@/app/bots/SovereignBotCard'
import { BotForgeModal } from '@/app/bots/BotForgeModal'
import { type BotPersona } from '@/domain/bot/BotPersona'

const INITIAL_MEMBERS: AgentMemberEntity[] = [
  {
    id: 'agent-architect',
    name: 'System Architect',
    handle: 'architect',
    role: 'System Architecture & DDD Governance',
    avatarColor: 'from-indigo-500 to-purple-600',
    model: 'Gemini 2.5 Pro',
    isLeader: true,
    status: 'idle'
  },
  {
    id: 'agent-engineer',
    name: 'Clean Code Engineer',
    handle: 'engineer',
    role: 'Strict Typing, Modular Implementation & Anti-Regression',
    avatarColor: 'from-emerald-500 to-teal-600',
    model: 'Claude 3.7 Sonnet',
    isLeader: false,
    status: 'idle'
  },
  {
    id: 'agent-qa',
    name: 'Verification Sentry',
    handle: 'tester',
    role: 'Automated Vitest, Anti-Loop Gate & Edge Cases',
    avatarColor: 'from-amber-500 to-orange-600',
    model: 'DeepSeek R1',
    isLeader: false,
    status: 'idle'
  }
]

export function AgentsStudioView() {
  const { t } = useI18n()
  const navigate = useNavigate()

  const sovereignBots = useStore($filteredBots)
  const botFilter = useStore($botFilterQuery)

  const [members] = useState<AgentMemberEntity[]>(INITIAL_MEMBERS)
  const [selectedAgentId, setSelectedAgentId] = useState<string>('agent-architect')
  const [activeTab, setActiveTab] = useState<'bots' | 'group' | 'roster'>('bots')
  const [rosterSearchQuery, setRosterSearchQuery] = useState('')

  useEffect(() => {
    loadBots()
  }, [])

  // Active Group Chat State
  const [activeGroup, setActiveGroup] = useState<GroupChatAggregate>(() => {
    const creator = new CreateAgentGroupUseCase()
    return creator.execute({
      title: 'Zavorth Core Swarm',
      objective: 'Autonomous collaboration and peer code review for mission-critical engineering.',
      members: INITIAL_MEMBERS,
      budgetConfig: DEFAULT_TOKEN_BUDGET
    })
  })

  const [groupInputText, setGroupInputText] = useState('')
  const [lastTurnReason, setLastTurnReason] = useState<string | null>(null)

  const selectedAgent = useMemo(
    () => members.find(m => m.id === selectedAgentId) ?? members[0],
    [members, selectedAgentId]
  )

  const filteredMembers = useMemo(() => {
    const q = rosterSearchQuery.toLowerCase().trim()
    if (!q) return members
    return members.filter(
      m => m.name.toLowerCase().includes(q) || m.handle.toLowerCase().includes(q) || m.role?.toLowerCase().includes(q)
    )
  }, [members, rosterSearchQuery])

  const handleAddBotToSwarm = (bot: BotPersona) => {
    const existing = activeGroup.members.some((m: AgentMemberEntity) => m.id === bot.id)
    if (existing) {
      setActiveTab('group')
      return
    }

    const newMember: AgentMemberEntity = {
      id: bot.id,
      name: bot.name,
      handle: bot.id,
      role: bot.role,
      avatarColor: 'from-emerald-500 to-teal-600',
      model: bot.modelPreference || 'Auto-Sovereign',
      isLeader: false,
      status: 'idle'
    }

    const updated: GroupChatAggregate = {
      ...activeGroup,
      members: [...activeGroup.members, newMember]
    }
    setActiveGroup(updated)
    setActiveTab('group')
  }

  const handleExecuteTurn = (isPass = false) => {
    const text = isPass ? '(pass)' : groupInputText.trim()
    if (!text) return

    const orchestrator = new OrchestrateGroupTurnUseCase()
    const result = orchestrator.execute({
      group: activeGroup,
      authorId: 'user-operator',
      authorName: 'Operator',
      authorRole: 'user',
      content: text
    })

    setActiveGroup(result.updatedGroup)
    setLastTurnReason(result.decision.reason)
    if (!isPass) {
      setGroupInputText('')
    }

    // Auto-advance agent turn if someone is queued
    if (result.decision.nextMember) {
      const next = result.decision.nextMember
      setTimeout(() => {
        const agentTurnResult = orchestrator.execute({
          group: result.updatedGroup,
          authorId: next.id,
          authorName: next.name,
          authorRole: 'member',
          content: `${next.name}: Acknowledged directive. Executing task sequence according to DDD standards.`
        })
        setActiveGroup(agentTurnResult.updatedGroup)
        setLastTurnReason(agentTurnResult.decision.reason)
      }, 500)
    }
  }

  return (
    <div className="flex h-full w-full flex-col bg-(--ui-bg-chrome) text-(--ui-text-primary) select-none overflow-hidden">
      {/* Studio Header Ribbon */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) bg-(--ui-bg-surface) px-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex size-7 items-center justify-center rounded-lg bg-(--ui-green)/10 border border-(--ui-green)/20 text-(--ui-green)">
            <Bot className="size-4" />
          </div>
          <div>
            <h1 className="text-xs font-semibold tracking-wide text-(--ui-text-primary)">
              {t.agents?.title ?? 'Agents'} & Sovereign Bot Studio
            </h1>
            <p className="text-[10px] text-(--ui-text-secondary)">
              Domain-Driven Design (DDD) • Universal Persona Forge • Anti-Loop Barrier
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md bg-(--ui-bg-card) px-2 py-1 text-[11px] font-mono border border-(--ui-border-subtle)">
            <ShieldCheck className="size-3 text-(--ui-green)" />
            <span className="text-(--ui-text-secondary)">Governor:</span>
            <span className="text-(--ui-green) font-medium">Armed</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-md bg-(--ui-bg-card) px-2 py-1 text-[11px] font-mono border border-(--ui-border-subtle)">
            <Cpu className="size-3 text-(--ui-blue)" />
            <span className="text-(--ui-text-secondary)">Tokens:</span>
            <span className="text-(--ui-blue) font-medium">
              {activeGroup.totalTokensUsed} / {activeGroup.budgetConfig.maxTotalTokens}
            </span>
          </div>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex flex-1 min-h-0">
        {/* Left Sidebar: Navigation Tabs */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-(--ui-border-subtle) bg-(--ui-bg-sidebar)">
          <div className="flex flex-col gap-1 p-2 border-b border-(--ui-border-subtle)">
            <button
              type="button"
              onClick={() => setActiveTab('bots')}
              className={cn(
                'flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-all cursor-pointer',
                activeTab === 'bots'
                  ? 'bg-(--ui-bg-surface) text-(--ui-text-primary) border border-(--ui-border-subtle) shadow-xs'
                  : 'text-(--ui-text-secondary) hover:text-(--ui-text-primary) hover:bg-(--ui-control-hover-background)'
              )}
            >
              <Bot className="size-3.5 text-(--ui-green)" />
              <span>Sovereign Bots ({sovereignBots.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('group')}
              className={cn(
                'flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-all cursor-pointer',
                activeTab === 'group'
                  ? 'bg-(--ui-bg-surface) text-(--ui-text-primary) border border-(--ui-border-subtle) shadow-xs'
                  : 'text-(--ui-text-secondary) hover:text-(--ui-text-primary) hover:bg-(--ui-control-hover-background)'
              )}
            >
              <Sparkles className="size-3.5 text-(--ui-blue)" />
              <span>Swarm Room ({activeGroup.members.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={cn(
                'flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-all cursor-pointer',
                activeTab === 'roster'
                  ? 'bg-(--ui-bg-surface) text-(--ui-text-primary) border border-(--ui-border-subtle) shadow-xs'
                  : 'text-(--ui-text-secondary) hover:text-(--ui-text-primary) hover:bg-(--ui-control-hover-background)'
              )}
            >
              <Users className="size-3.5 text-(--ui-yellow)" />
              <span>Presets ({members.length})</span>
            </button>
          </div>

          {/* Sidebar Context Details */}
          {activeTab === 'group' ? (
            <div className="p-3 space-y-3">
              <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-2.5 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-(--ui-text-secondary)">Active Room</span>
                <h3 className="text-xs font-semibold text-(--ui-text-primary)">{activeGroup.title}</h3>
                <p className="text-[11px] text-(--ui-text-secondary)">{activeGroup.objective}</p>
                <div className="flex items-center gap-1.5 pt-1 text-[10px] text-(--ui-text-secondary)">
                  <span className="size-1.5 rounded-full bg-(--ui-green) animate-pulse" />
                  <span>Status: {activeGroup.status}</span>
                  <span>•</span>
                  <span>Round {activeGroup.currentRound}</span>
                </div>
              </div>
            </div>
          ) : activeTab === 'roster' ? (
            <div className="flex flex-1 flex-col min-h-0">
              <div className="p-2">
                <div className="relative flex items-center">
                  <Search className="absolute left-2.5 size-3.5 text-(--ui-text-tertiary)" />
                  <input
                    type="text"
                    placeholder="Filter presets..."
                    value={rosterSearchQuery}
                    onChange={e => setRosterSearchQuery(e.target.value)}
                    className="w-full rounded-md border border-(--ui-border-subtle) bg-(--ui-bg-card) py-1 pl-8 pr-2 text-xs text-(--ui-text-primary) placeholder-(--ui-text-tertiary) focus:border-(--ui-green)/40 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-2 space-y-1">
                {filteredMembers.map(member => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => setSelectedAgentId(member.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-all cursor-pointer border',
                      selectedAgentId === member.id
                        ? 'border-(--ui-green)/30 bg-(--ui-green)/10 shadow-xs'
                        : 'border-transparent hover:border-(--ui-border-subtle) hover:bg-(--ui-control-hover-background)'
                    )}
                  >
                    <div
                      className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white font-bold text-xs shadow-xs',
                        member.avatarColor
                      )}
                    >
                      {member.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="truncate text-xs font-medium text-(--ui-text-primary)">{member.name}</span>
                        {member.isLeader && (
                          <span className="text-[9px] font-mono px-1 rounded-sm bg-(--ui-yellow)/15 text-(--ui-yellow) border border-(--ui-yellow)/20">
                            LEADER
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-(--ui-green)">@{member.handle}</span>
                      <p className="line-clamp-1 text-[11px] text-(--ui-text-secondary) mt-0.5">{member.role}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 space-y-3">
              <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-3 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-(--ui-text-secondary)">Trans-Surface Store</span>
                <p className="text-[11px] text-(--ui-text-secondary) leading-relaxed">
                  Personas are persisted directly to <span className="font-mono text-(--ui-text-primary)">~/.zavorth/bots/</span> and shared seamlessly across Desktop, CLI, and Telegram/Discord channels.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => openBotForgeModal()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-(--ui-green) px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-(--ui-green)/90 transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Forge New Bot</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Right Area: Dynamic View Body */}
        <main className="flex flex-1 flex-col min-w-0 bg-(--ui-bg-surface) p-5 overflow-y-auto">
          {activeTab === 'bots' ? (
            <div className="space-y-5">
              {/* Bots View Action Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-(--ui-border-subtle) pb-4">
                <div>
                  <h2 className="text-sm font-semibold text-(--ui-text-primary)">Sovereign Bots Roster</h2>
                  <p className="text-xs text-(--ui-text-secondary)">
                    Autonomous persona agents compiled via natural language intent or manual specification
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex items-center">
                    <Search className="absolute left-2.5 size-3.5 text-(--ui-text-tertiary)" />
                    <input
                      type="text"
                      placeholder="Search bots by role, tool, id..."
                      value={botFilter}
                      onChange={e => $botFilterQuery.set(e.target.value)}
                      className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) py-1.5 pl-8 pr-3 text-xs text-(--ui-text-primary) placeholder-(--ui-text-tertiary) focus:border-(--ui-green)/50 focus:outline-hidden w-64"
                    />
                  </div>

                  <label className="flex items-center gap-1.5 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) px-3 py-1.5 text-xs font-medium text-(--ui-text-primary) hover:bg-(--ui-control-hover-background) transition-colors cursor-pointer shadow-xs">
                    <Upload className="size-3.5 text-(--ui-green)" />
                    <span>Import Persona</span>
                    <input
                      type="file"
                      accept=".json,.zavorth-bot.json"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        const reader = new FileReader()
                        reader.onload = async ev => {
                          const content = ev.target?.result
                          if (typeof content === 'string') {
                            await importBotPersona(content)
                          }
                        }
                        reader.readAsText(file)
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => openBotForgeModal()}
                    className="flex items-center gap-1.5 rounded-lg bg-(--ui-green) px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-(--ui-green)/90 transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Forge Bot</span>
                  </button>
                </div>
              </div>

              {/* Sovereign Bots Grid */}
              {sovereignBots.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sovereignBots.map(bot => (
                    <SovereignBotCard
                      key={bot.id}
                      bot={bot}
                      onInspectInRail={() => openBotInRail(bot.id)}
                      onEdit={() => openBotForgeModal(bot)}
                      onDelete={async () => {
                        const confirmed = window.confirm(`Delete sovereign persona @${bot.id}?`)
                        if (confirmed) {
                          await deleteBot(bot.id)
                        }
                      }}
                      onAddToSwarm={() => handleAddBotToSwarm(bot)}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-(--ui-border-subtle) p-12 text-center bg-(--ui-bg-card)">
                  <Bot className="size-10 text-(--ui-text-quaternary) mb-3" />
                  <h3 className="text-sm font-semibold text-(--ui-text-primary)">No Sovereign Bots Found</h3>
                  <p className="mt-1 text-xs text-(--ui-text-secondary) max-w-sm">
                    {botFilter
                      ? `No bots matched query "${botFilter}". Clear search to view all.`
                      : 'You do not have any registered sovereign bot personas yet. Click below to synthesize one in natural language.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => openBotForgeModal()}
                    className="mt-4 flex items-center gap-1.5 rounded-lg bg-(--ui-green) px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-(--ui-green)/90 transition-colors cursor-pointer"
                  >
                    <Sparkles className="size-3.5" />
                    <span>Forge First Bot via Intent</span>
                  </button>
                </div>
              )}
            </div>
          ) : activeTab === 'roster' ? (
            <div className="max-w-2xl space-y-5">
              {/* Profile Card */}
              <div className="flex items-start gap-4 rounded-xl border border-(--ui-border-subtle) bg-(--ui-bg-card) p-4 backdrop-blur-md">
                <div
                  className={cn(
                    'flex size-14 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-white font-bold text-xl shadow-md',
                    selectedAgent.avatarColor
                  )}
                >
                  {selectedAgent.name.charAt(0)}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-(--ui-text-primary)">{selectedAgent.name}</h2>
                    <span className="text-xs font-mono text-(--ui-green)">@{selectedAgent.handle}</span>
                  </div>
                  <p className="text-xs text-(--ui-text-secondary)">{selectedAgent.role}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="rounded-md border border-(--ui-border-subtle) bg-(--ui-bg-surface) px-2 py-0.5 text-[10px] font-mono text-(--ui-text-secondary)">
                      Model: {selectedAgent.model}
                    </span>
                    <span className="rounded-md border border-(--ui-green)/20 bg-(--ui-green)/10 px-2 py-0.5 text-[10px] font-mono text-(--ui-green)">
                      State: {selectedAgent.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Persona Capabilities and Instructions */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-(--ui-text-secondary) flex items-center gap-1.5">
                  <Wrench className="size-3.5 text-(--ui-green)" />
                  <span>Bound Capabilities & Toolsets</span>
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-2.5">
                    <CheckCircle2 className="size-4 text-(--ui-green)" />
                    <div>
                      <div className="font-medium text-(--ui-text-primary)">Filesystem Access</div>
                      <div className="text-[10px] text-(--ui-text-secondary)">Scoped workspace file reads & edits</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-2.5">
                    <CheckCircle2 className="size-4 text-(--ui-green)" />
                    <div>
                      <div className="font-medium text-(--ui-text-primary)">Terminal PTY Execution</div>
                      <div className="text-[10px] text-(--ui-text-secondary)">Node, Vitest, git inspections</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-2.5">
                    <CheckCircle2 className="size-4 text-(--ui-green)" />
                    <div>
                      <div className="font-medium text-(--ui-text-primary)">Turn Relay Protocol</div>
                      <div className="text-[10px] text-(--ui-text-secondary)">Multi-agent message dispatch</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-card) p-2.5">
                    <CheckCircle2 className="size-4 text-(--ui-green)" />
                    <div>
                      <div className="font-medium text-(--ui-text-primary)">Anti-Loop Barrier</div>
                      <div className="text-[10px] text-(--ui-text-secondary)">Repetition detector & token cap</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="flex items-center gap-2 rounded-lg bg-(--ui-green) px-3 py-1.5 text-xs font-medium text-white transition-all hover:bg-(--ui-green)/90 cursor-pointer shadow-xs"
                >
                  <MessageSquare className="size-3.5" />
                  <span>Chat with {selectedAgent.name}</span>
                </button>
              </div>
            </div>
          ) : (
            /* Group Swarm Console */
            <div className="flex flex-1 flex-col h-full space-y-4">
              {/* Group Metadata Banner */}
              <div className="flex items-center justify-between rounded-xl border border-(--ui-border-subtle) bg-(--ui-bg-card) p-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-(--ui-purple)/10 border border-(--ui-purple)/20 text-(--ui-purple)">
                    <Users className="size-4.5" />
                  </div>
                  <div>
                    <h2 className="text-xs font-semibold text-(--ui-text-primary)">{activeGroup.title}</h2>
                    <p className="text-[11px] text-(--ui-text-secondary)">{activeGroup.objective}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-[11px] text-(--ui-text-secondary)">Members:</span>
                  <div className="flex -space-x-1.5">
                    {activeGroup.members.map((m: AgentMemberEntity) => (
                      <div
                        key={m.id}
                        title={`${m.name} (@${m.handle})`}
                        className={cn(
                          'flex size-6 items-center justify-center rounded-full border-2 border-(--ui-bg-chrome) bg-linear-to-br text-[10px] font-bold text-white shadow-xs',
                          m.avatarColor
                        )}
                      >
                        {m.name.charAt(0)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Message History Feed */}
              <div className="flex-1 overflow-y-auto space-y-3 rounded-xl border border-(--ui-border-subtle) bg-(--ui-bg-card) p-4">
                {activeGroup.messages.map((msg: GroupTurnMessage) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col gap-1 rounded-lg p-3 text-xs border leading-relaxed',
                      msg.authorRole === 'user'
                        ? 'border-(--ui-green)/30 bg-(--ui-green)/10 text-(--ui-text-primary) ml-8'
                        : msg.authorRole === 'system'
                          ? 'border-(--ui-purple)/30 bg-(--ui-purple)/10 text-(--ui-text-primary)'
                          : 'border-(--ui-border-subtle) bg-(--ui-bg-surface) text-(--ui-text-primary) mr-8'
                    )}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] opacity-80">
                      <span className="font-semibold">{msg.authorName}</span>
                      <span>{new Date(msg.timestampMs).toLocaleTimeString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                ))}

                {lastTurnReason && (
                  <div className="flex items-center gap-2 rounded-md border border-(--ui-yellow)/20 bg-(--ui-yellow)/10 p-2 text-[11px] text-(--ui-yellow)">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>Governor Notice: {lastTurnReason}</span>
                  </div>
                )}
              </div>

              {/* Turn Control Console */}
              <div className="flex flex-col gap-2 rounded-xl border border-(--ui-border-subtle) bg-(--ui-bg-card) p-3 backdrop-blur-md">
                <div className="flex items-center justify-between text-xs text-(--ui-text-secondary)">
                  <span>Directive Input for Swarm Relay</span>
                  <span className="font-mono text-[10px]">Turn Strategy: Sovereign Direct Dispatch</span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={groupInputText}
                    onChange={e => setGroupInputText(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleExecuteTurn(false)}
                    placeholder="Enter engineering directive for swarm..."
                    className="flex-1 rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) px-3 py-2 text-xs text-(--ui-text-primary) placeholder-(--ui-text-tertiary) focus:border-(--ui-green)/50 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => handleExecuteTurn(false)}
                    disabled={!groupInputText.trim()}
                    className={cn(
                      'flex items-center gap-1.5 rounded-lg bg-(--ui-green) px-3 py-2 text-xs font-medium text-white transition-all shadow-xs',
                      !groupInputText.trim()
                        ? 'opacity-40 cursor-not-allowed'
                        : 'hover:bg-(--ui-green)/90 cursor-pointer'
                    )}
                  >
                    <Play className="size-3.5 fill-current" />
                    <span>Dispatch</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExecuteTurn(true)}
                    className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) px-3 py-2 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) transition-colors cursor-pointer"
                  >
                    Pass Turn
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Sovereign Bot Forge Modal */}
      <BotForgeModal />
    </div>
  )
}
