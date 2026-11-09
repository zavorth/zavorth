import { useState } from 'react'
import { IconCheck, IconCopy, IconFocus2, IconX } from '@tabler/icons-react'

import type { StarmapNode } from '@/types/zavorth'

import { formatDate } from './text'
import type { MemoryCard } from './types'

interface NodeInspectorProps {
  memoryCard?: MemoryCard | null
  neighbors: StarmapNode[]
  node: StarmapNode | null
  onCenterNode: (node: StarmapNode) => void
  onClose: () => void
  onSelectNode: (id: string) => void
}

function getNodeDescription(node: StarmapNode): string {
  const labelLower = node.label.toLowerCase()
  if (labelLower.includes('aegis') || labelLower.includes('security')) {
    return 'L7 semantic security firewall and parameter validation gateway ensuring policy compliance and zero privilege escalation.'
  }
  if (labelLower.includes('whitelist') || labelLower.includes('gatekeeper')) {
    return 'Adaptive whitelist enforcement intercepting sensitive OS and network boundaries with autonomous permission gating.'
  }
  if (labelLower.includes('clean code') || labelLower.includes('zero lock-in')) {
    return 'Mandatory clean-code architectural contract guaranteeing decoupled vendor-agnostic adapters and zero dead code.'
  }
  if (labelLower.includes('strict typing') || labelLower.includes('boundary')) {
    return 'Comprehensive end-to-end type validation enforcing zero untyped dynamic casting and schema boundaries across all IPC and HTTP layers.'
  }
  if (labelLower.includes('adr') || labelLower.includes('decision')) {
    return 'Formal Architectural Decision Records catalog persisting technical tradeoffs, structural invariants, and rationale.'
  }
  if (labelLower.includes('en-first') || labelLower.includes('directive')) {
    return 'Universal English-first source code, naming conventions, and documentation standards with dynamic i18n localization.'
  }
  if (labelLower.includes('pluggable') || labelLower.includes('llm')) {
    return 'Modular pluggable LLM abstraction layer providing unified orchestration and zero vendor lock-in across AI model providers.'
  }
  if (labelLower.includes('audio') || labelLower.includes('whisper')) {
    return 'Privacy-preserving local speech-to-text pipeline using high-performance Whisper quantization for offline voice duplexing.'
  }
  if (labelLower.includes('chat-first') || labelLower.includes('meta tools')) {
    return 'Chat-first runtime configuration bridge exposing system states, agent tuning, and dynamic UI panels to natural language control.'
  }
  if (labelLower.includes('floating') || labelLower.includes('alt+space')) {
    return 'Global hotkey HUD overlay providing instant accessibility, companion listening indicator, and command palette dispatch.'
  }
  if (labelLower.includes('liquid glass') || labelLower.includes('hig')) {
    return 'Apple Human Interface Guidelines glassmorphic design system featuring translucent surfaces, subtle borders, and blur filters.'
  }
  if (labelLower.includes('failsafe') || labelLower.includes('unstucker')) {
    return 'Resilient execution queue and automatic dead-process recovery engine preventing agent stalls and command freezes.'
  }
  if (labelLower.includes('swarm') || labelLower.includes('decomposition')) {
    return 'Multi-agent orchestration matrix partitioning complex engineering tasks into parallel autonomous subagents.'
  }
  if (labelLower.includes('radial') || labelLower.includes('knowledge')) {
    return 'Obsidian-inspired force-directed graph modeling memories, skills, and architectural decisions as an interconnected knowledge constellation.'
  }
  return 'Architectural component within the Zavorth sovereign agent runtime, providing modular capabilities and verified system invariants.'
}

export function NodeInspector({
  memoryCard,
  neighbors,
  node,
  onCenterNode,
  onClose,
  onSelectNode
}: NodeInspectorProps) {
  const [copied, setCopied] = useState(false)

  if (!node) {
    return null
  }

  const isMemory = node.kind === 'memory'
  const dateStr = formatDate(node.timestamp)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.label)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <aside
      aria-label="Node Inspector"
      className="pointer-events-auto absolute bottom-0 right-0 top-0 z-30 flex w-80 flex-col border-s border-zinc-800/80 bg-zinc-950/95 shadow-2xl backdrop-blur-2xl transition-all duration-300 ease-out sm:w-92 [-webkit-app-region:no-drag]"
    >
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-zinc-800/50 p-5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
            {isMemory ? 'Episodic Memory' : `Directive · ${node.category}`}
          </span>
          <button
            aria-label="Close inspector"
            className="cursor-pointer rounded p-1 text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-200 transition-colors"
            onClick={onClose}
            title="Close (Esc)"
            type="button"
          >
            <IconX className="size-4" />
          </button>
        </div>

        {/* Note Title */}
        <h2 className="text-base font-semibold leading-snug tracking-tight text-zinc-100 select-text">
          {node.label}
        </h2>

        {/* Clean Meta Row */}
        <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-500 pt-0.5">
          <span>{dateStr}</span>
          <span className="text-zinc-700">·</span>
          <span>{node.useCount > 0 ? `${node.useCount} references` : '1 reference'}</span>
          <span className="text-zinc-700">·</span>
          <span className="text-zinc-400">Verified</span>
        </div>
      </div>

      {/* Scrollable Document Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Specification / Memory Prose */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-mono font-medium uppercase tracking-wider text-zinc-500">
            {isMemory ? 'Knowledge Snippet' : 'Specification'}
          </p>
          <div className="text-xs text-zinc-300 leading-relaxed font-sans select-text">
            {isMemory && memoryCard?.body ? (
              <pre className="font-mono text-[11px] text-zinc-300 whitespace-pre-wrap leading-relaxed">
                {memoryCard.body}
              </pre>
            ) : (
              getNodeDescription(node)
            )}
          </div>
        </div>

        {/* Linked Mentions (Obsidian Backlinks style) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono font-medium uppercase tracking-wider text-zinc-500">
            <span>Linked Mentions ({neighbors.length})</span>
            <span className="text-zinc-600">Backlinks</span>
          </div>

          {neighbors.length > 0 ? (
            <div className="divide-y divide-zinc-800/40 border-y border-zinc-800/40">
              {neighbors.map(neighbor => (
                <button
                  className="group flex w-full cursor-pointer items-center justify-between py-2.5 px-2 text-start transition-colors hover:bg-zinc-800/30 rounded"
                  key={neighbor.id}
                  onClick={() => {
                    onSelectNode(neighbor.id)
                    onCenterNode(neighbor)
                  }}
                  type="button"
                >
                  <span className="truncate text-xs font-medium text-zinc-300 group-hover:text-zinc-100">
                    {neighbor.label}
                  </span>
                  <span className="shrink-0 ml-3 text-[10px] font-mono text-zinc-500 uppercase">
                    {neighbor.category}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 italic py-1">No direct links declared.</p>
          )}
        </div>
      </div>

      {/* Clean Action Bar */}
      <div className="flex items-center gap-2 border-t border-zinc-800/50 p-4 bg-zinc-950/80">
        <button
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded border border-zinc-800/80 bg-zinc-900/60 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800/60 hover:text-zinc-100 transition-colors"
          onClick={() => onCenterNode(node)}
          type="button"
        >
          <IconFocus2 className="size-3.5 text-zinc-400" />
          Center in Graph
        </button>
        <button
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-zinc-800/80 bg-zinc-900/60 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800/60 hover:text-zinc-100 transition-colors"
          onClick={handleCopy}
          title="Copy node label"
          type="button"
        >
          {copied ? <IconCheck className="size-3.5 text-zinc-200" /> : <IconCopy className="size-3.5 text-zinc-400" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </aside>
  )
}
