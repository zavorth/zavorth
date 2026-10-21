import { useState, useMemo } from 'react'
import {
  Bot,
  Users,
  ShieldCheck,
  Cpu,
  Plus,
  Play,
  Sparkles,
  Search,
  MessageSquare,
  Wrench,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react'
import { useNavigate } from 'react-router'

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

  const [members] = useState<AgentMemberEntity[]>(INITIAL_MEMBERS)
  const [selectedAgentId, setSelectedAgentId] = useState<string>('agent-architect')
  const [activeTab, setActiveTab] = useState<'roster' | 'group'>('roster')
  const [searchQuery, setSearchQuery] = useState('')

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
    const q = searchQuery.toLowerCase().trim()
    if (!q) return members
    return members.filter(
      m => m.name.toLowerCase().includes(q) || m.handle.toLowerCase().includes(q) || m.role?.toLowerCase().includes(q)
    )
  }, [members, searchQuery])

  const handleSendGroupMessage = (isPass = false) => {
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
    <div className="flex h-full w-full flex-col bg-zinc-950 text-zinc-100 select-none overflow-hidden">
      {/* Studio Header Ribbon */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-zinc-900/60 px-4 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Bot className="size-4" />
          </div>
          <div>
            <h1 className="text-xs font-semibold tracking-wide text-zinc-100">
              {t.agents?.title ?? 'Agents'} & Multi-Bot Swarm Studio
            </h1>
            <p className="text-[10px] text-zinc-400">
              Domain-Driven Design (DDD) • Sovereign Turn Orchestration • Anti-Loop Barrier
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md bg-zinc-900/80 px-2 py-1 text-[11px] font-mono border border-white/10">
            <ShieldCheck className="size-3 text-emerald-400" />
            <span className="text-zinc-400">Governor:</span>
            <span className="text-emerald-300 font-medium">Armed</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-md bg-zinc-900/80 px-2 py-1 text-[11px] font-mono border border-white/10">
            <Cpu className="size-3 text-indigo-400" />
            <span className="text-zinc-400">Tokens:</span>
            <span className="text-indigo-300 font-medium">
              {activeGroup.totalTokensUsed} / {activeGroup.budgetConfig.maxTotalTokens}
            </span>
          </div>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex flex-1 min-h-0">
        {/* Left Sidebar: Navigation & Roster */}
        <aside className="flex w-72 shrink-0 flex-col border-r border-white/10 bg-zinc-900/40">
          <div className="flex items-center gap-1 p-2 border-b border-white/5">
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer',
                activeTab === 'roster'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <Users className="size-3.5" />
              <span>Personas ({members.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('group')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer',
                activeTab === 'group'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <Sparkles className="size-3.5" />
              <span>Swarm Room</span>
            </button>
          </div>

          {activeTab === 'roster' ? (
            <div className="flex flex-1 flex-col min-h-0">
              <div className="p-2">
                <div className="relative flex items-center">
                  <Search className="absolute left-2.5 size-3.5 text-zinc-500" />
                  <input
                    type="text"
                    placeholder="Filter agent personas..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full rounded-md border border-white/10 bg-zinc-900/80 py-1 pl-8 pr-2 text-xs text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/40 focus:outline-hidden"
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
                        ? 'border-emerald-500/30 bg-emerald-500/10 shadow-xs'
                        : 'border-transparent hover:border-white/5 hover:bg-zinc-900/50'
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
                        <span className="truncate text-xs font-medium text-zinc-200">{member.name}</span>
                        {member.isLeader && (
                          <span className="text-[9px] font-mono px-1 rounded-sm bg-amber-500/15 text-amber-300 border border-amber-500/20">
                            LEADER
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-emerald-400">@{member.handle}</span>
                      <p className="line-clamp-1 text-[11px] text-zinc-400 mt-0.5">{member.role}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 space-y-3">
              <div className="rounded-lg border border-white/10 bg-zinc-900/50 p-2.5 space-y-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">Active Room</span>
                <h3 className="text-xs font-semibold text-zinc-100">{activeGroup.title}</h3>
                <p className="text-[11px] text-zinc-400">{activeGroup.objective}</p>
                <div className="flex items-center gap-1.5 pt-1 text-[10px] text-zinc-400">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Status: {activeGroup.status}</span>
                  <span>•</span>
                  <span>Round {activeGroup.currentRound}</span>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Right Area: Persona Inspector or Group Room Console */}
        <main className="flex flex-1 flex-col min-w-0 bg-zinc-950/70 p-4 overflow-y-auto">
          {activeTab === 'roster' ? (
            <div className="max-w-2xl space-y-5">
              {/* Profile Card */}
              <div className="flex items-start gap-4 rounded-xl border border-white/10 bg-zinc-900/40 p-4 backdrop-blur-md">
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
                    <h2 className="text-base font-semibold text-zinc-100">{selectedAgent.name}</h2>
                    <span className="text-xs font-mono text-emerald-400">@{selectedAgent.handle}</span>
                  </div>
                  <p className="text-xs text-zinc-300">{selectedAgent.role}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="rounded-md border border-white/10 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                      Model: {selectedAgent.model}
                    </span>
                    <span className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                      State: {selectedAgent.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Persona Capabilities and Instructions */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                  <Wrench className="size-3.5 text-emerald-400" />
                  <span>Bound Capabilities & Toolsets</span>
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-2 rounded-lg border border-white/5 bg-zinc-900/50 p-2.5">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    <div>
                      <div className="font-medium text-zinc-200">Filesystem Access</div>
                      <div className="text-[10px] text-zinc-400">Scoped workspace file reads & edits</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/5 bg-zinc-900/50 p-2.5">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    <div>
                      <div className="font-medium text-zinc-200">Terminal PTY Execution</div>
                      <div className="text-[10px] text-zinc-400">Node, Vitest, git inspections</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/5 bg-zinc-900/50 p-2.5">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    <div>
                      <div className="font-medium text-zinc-200">Turn Relay Protocol</div>
                      <div className="text-[10px] text-zinc-400">Multi-agent message dispatch</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-white/5 bg-zinc-900/50 p-2.5">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    <div>
                      <div className="font-medium text-zinc-200">Anti-Loop Barrier</div>
                      <div className="text-[10px] text-zinc-400">Repetition detector & token cap</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-all hover:bg-emerald-500 cursor-pointer shadow-xs"
                >
                  <MessageSquare className="size-3.5" />
                  <span>Chat with {selectedAgent.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('group')}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-all hover:bg-zinc-800 cursor-pointer"
                >
                  <Users className="size-3.5" />
                  <span>Open Swarm Room</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col min-h-0 space-y-3">
              {/* Swarm Room Timeline */}
              <div className="flex-1 overflow-y-auto space-y-2 rounded-xl border border-white/10 bg-zinc-900/40 p-3 min-h-[300px]">
                {activeGroup.messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center p-6 space-y-2">
                    <Sparkles className="size-8 text-emerald-400/80" />
                    <h4 className="text-xs font-semibold text-zinc-200">Swarm Room Initialized</h4>
                    <p className="text-[11px] text-zinc-400 max-w-sm">
                      Send a message or directive to begin multi-agent turn coordination. Mention specific agents with{' '}
                      <span className="text-emerald-400 font-mono">@architect</span> or{' '}
                      <span className="text-emerald-400 font-mono">@engineer</span> to prioritize them.
                    </p>
                  </div>
                ) : (
                  activeGroup.messages.map(msg => (
                    <div
                      key={msg.id}
                      className={cn(
                        'rounded-lg p-2.5 text-xs border transition-all',
                        msg.authorRole === 'user'
                          ? 'border-emerald-500/20 bg-emerald-500/5 text-zinc-100 ml-6'
                          : 'border-white/5 bg-zinc-900/60 text-zinc-200 mr-6'
                      )}
                    >
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                        <span className="font-semibold text-emerald-400">{msg.authorName}</span>
                        <span className="font-mono">{new Date(msg.timestampMs).toLocaleTimeString()}</span>
                      </div>
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ))
                )}
              </div>

              {lastTurnReason && (
                <div className="flex items-center gap-2 rounded-md bg-zinc-900/80 px-2.5 py-1 text-[10px] font-mono border border-white/5 text-zinc-400">
                  <span className="text-emerald-400 font-bold">Turn Reason:</span>
                  <span>{lastTurnReason}</span>
                </div>
              )}

              {/* Swarm Composer */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Send directive to swarm room (e.g. '@architect please review @engineer code')..."
                  value={groupInputText}
                  onChange={e => setGroupInputText(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSendGroupMessage()
                    }
                  }}
                  className="flex-1 rounded-lg border border-white/10 bg-zinc-900/90 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500/40 focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() => handleSendGroupMessage(false)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition-all hover:bg-emerald-500 cursor-pointer shadow-xs"
                >
                  <Play className="size-3.5 fill-current" />
                  <span>Send</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendGroupMessage(true)}
                  className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition-all hover:bg-zinc-800 cursor-pointer"
                >
                  Pass Turn
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
