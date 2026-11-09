import { useState } from 'react'
import { IconArrowRight, IconCheck, IconCopy, IconFocus2, IconPin, IconX } from '@tabler/icons-react'

import type { StarmapNode } from '@/types/zavorth'

import { getCategoryStyle } from './color'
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

  const catStyle = getCategoryStyle(node.category, node.kind)
  const isMemory = node.kind === 'memory'
  const dateStr = formatDate(node.timestamp)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.label)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
      setCopied(false)
    }
  }

  return (
    <aside
      aria-label="Node Inspector"
      className="pointer-events-auto absolute bottom-0 right-0 top-0 z-30 flex w-84 flex-col border-s border-zinc-800/80 bg-zinc-950/95 shadow-2xl backdrop-blur-2xl transition-all duration-300 ease-out sm:w-96 [-webkit-app-region:no-drag]"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-zinc-800/60 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className="flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: `${catStyle.hex}18`,
                borderColor: `${catStyle.hex}44`,
                borderWidth: '1px',
                color: catStyle.hex
              }}
            >
              <span className="size-1.5 rounded-full" style={{ backgroundColor: catStyle.hex }} />
              {catStyle.label}
            </span>
            <span className="rounded border border-zinc-800 bg-zinc-900/60 px-2 py-0.5 text-[10px] font-mono text-zinc-400 uppercase">
              {isMemory ? 'Episodic Memory' : 'Core Directive'}
            </span>
          </div>

          <button
            aria-label="Close inspector"
            className="cursor-pointer rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
            onClick={onClose}
            title="Close inspector (Esc)"
            type="button"
          >
            <IconX className="size-4" />
          </button>
        </div>

        {/* Node Title */}
        <h2 className="text-base font-semibold leading-snug tracking-tight text-zinc-100 select-text">
          {node.label}
        </h2>

        {/* Metadata Chips */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
          <span className="font-mono text-[11px] text-zinc-400">{dateStr}</span>
          <span className="text-zinc-600">·</span>
          <span className="font-mono text-[11px] text-zinc-300">
            {node.useCount > 0 ? `${node.useCount} references` : '1 reference'}
          </span>
          <span className="text-zinc-600">·</span>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Verified
          </span>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Memory Body or Architectural Description */}
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-zinc-500">
            {isMemory ? 'Knowledge Snippet' : 'Specification & Role'}
          </span>
          {isMemory && memoryCard?.body ? (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/60 p-3.5 text-xs font-mono text-zinc-300 leading-relaxed whitespace-pre-wrap select-text">
              {memoryCard.body}
            </div>
          ) : (
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3.5 text-xs text-zinc-300 leading-relaxed select-text">
              {getNodeDescription(node)}
            </div>
          )}
        </div>

        {/* Connected Notes (Local Knowledge Graph) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono font-semibold uppercase tracking-wider text-zinc-500">
            <span>Connected Notes ({neighbors.length})</span>
            <span className="text-[10px] font-mono text-zinc-600">Graph Links</span>
          </div>

          {neighbors.length > 0 ? (
            <div className="space-y-1.5">
              {neighbors.map(neighbor => {
                const neighborCat = getCategoryStyle(neighbor.category, neighbor.kind)
                return (
                  <button
                    className="group flex w-full cursor-pointer items-center justify-between rounded-lg border border-zinc-800/60 bg-zinc-900/30 p-2.5 text-start transition-all hover:border-zinc-700 hover:bg-zinc-800/50"
                    key={neighbor.id}
                    onClick={() => {
                      onSelectNode(neighbor.id)
                      onCenterNode(neighbor)
                    }}
                    type="button"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: neighborCat.hex }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-zinc-200 group-hover:text-zinc-100">
                          {neighbor.label}
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono">
                          {neighborCat.label}
                        </p>
                      </div>
                    </div>
                    <IconArrowRight className="size-3.5 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300" />
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 italic py-1">No direct links declared.</p>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2 border-t border-zinc-800/60 p-4 bg-zinc-950/80">
        <button
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
          onClick={() => onCenterNode(node)}
          type="button"
        >
          <IconFocus2 className="size-3.5 text-zinc-400" />
          Center in Graph
        </button>
        <button
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
          onClick={handleCopy}
          title="Copy node label"
          type="button"
        >
          {copied ? <IconCheck className="size-3.5 text-emerald-400" /> : <IconCopy className="size-3.5 text-zinc-400" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </aside>
  )
}
