import React, { useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  Wrench,
  FileText,
  Terminal,
  Search,
  Database,
  Globe,
  Cpu,
  Layers3 as Layers,
  Shield,
  Play,
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
  Code2
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import {
  $capabilitiesList,
  $isTestingSandbox,
  $sandboxTestResult,
  runSandboxTest,
  toggleCapabilityActive
} from '@/store/capabilities'
import { cn } from '@/lib/utils'

export interface CapabilityInspectorPaneProps {
  capabilityId: string
}

function renderKindIcon(kind: string, id: string) {
  if (id.includes('read_file') || id.includes('write_file') || id.includes('edit_file')) {
    return <FileText className="size-5 text-emerald-400" />
  }
  if (id.includes('command') || id.includes('terminal')) {
    return <Terminal className="size-5 text-indigo-400" />
  }
  if (id.includes('search') || id.includes('grep')) {
    return <Search className="size-5 text-cyan-400" />
  }
  if (id.includes('database') || id.includes('sql')) {
    return <Database className="size-5 text-amber-400" />
  }
  if (id.includes('browser') || id.includes('playwright')) {
    return <Globe className="size-5 text-sky-400" />
  }
  if (kind === 'mcp') {
    return <Cpu className="size-5 text-violet-400" />
  }
  if (kind === 'skill') {
    return <Sparkles className="size-5 text-rose-400" />
  }
  return <Wrench className="size-5 text-zinc-400" />
}

export const CapabilityInspectorPane: React.FC<CapabilityInspectorPaneProps> = ({ capabilityId }) => {
  const capabilities = useStore($capabilitiesList)
  const isTesting = useStore($isTestingSandbox)
  const testResult = useStore($sandboxTestResult)

  const capability = capabilities.find(c => c.id === capabilityId)
  const [activeTab, setActiveTab] = useState<'schema' | 'sandbox' | 'audit'>('sandbox')
  const [paramValues, setParamValues] = useState<Record<string, unknown>>({})

  if (!capability) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <Wrench className="size-8 text-zinc-600 mb-2" />
        <h3 className="text-xs font-semibold text-zinc-300">Capability Not Found</h3>
        <p className="mt-1 text-[11px] text-zinc-500">
          Capability @{capabilityId} is not available in the active runtime registry.
        </p>
      </div>
    )
  }

  const handleParamChange = (name: string, value: unknown) => {
    setParamValues(prev => ({ ...prev, [name]: value }))
  }

  const handleExecuteSandbox = async () => {
    await runSandboxTest(capability.id, paramValues)
  }

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-100 overflow-y-auto p-4 space-y-4">
      {/* Header Profile Box */}
      <div className="rounded-xl border border-white/10 bg-zinc-900/60 p-4 backdrop-blur-md">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl border border-white/10 bg-zinc-800/80 shadow-xs">
              {renderKindIcon(capability.kind, capability.id)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-zinc-100">{capability.label}</h2>
                <span className="font-mono text-xs text-zinc-400">@{capability.id}</span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">{capability.category}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide',
                capability.enabled
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-400'
              )}
            >
              {capability.readiness}
            </span>

            <button
              type="button"
              onClick={() => toggleCapabilityActive(capability.id)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer border',
                capability.enabled
                  ? 'border-white/10 bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300'
              )}
            >
              {capability.enabled ? 'Disable' : 'Enable'}
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-zinc-300 border-t border-white/5 pt-2.5">
          {capability.description}
        </p>
      </div>

      {/* Pane Tabs */}
      <div className="flex border-b border-white/10 bg-zinc-900/30 rounded-lg p-1">
        <button
          type="button"
          onClick={() => setActiveTab('sandbox')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer',
            activeTab === 'sandbox'
              ? 'bg-zinc-800 text-zinc-100 shadow-xs border border-white/10'
              : 'text-zinc-400 hover:text-zinc-200'
          )}
        >
          <Play className="size-3 text-emerald-400" />
          <span>Sandbox Console</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('schema')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer',
            activeTab === 'schema'
              ? 'bg-zinc-800 text-zinc-100 shadow-xs border border-white/10'
              : 'text-zinc-400 hover:text-zinc-200'
          )}
        >
          <Code2 className="size-3 text-sky-400" />
          <span>Schema ({capability.parameters?.length ?? 0})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer',
            activeTab === 'audit'
              ? 'bg-zinc-800 text-zinc-100 shadow-xs border border-white/10'
              : 'text-zinc-400 hover:text-zinc-200'
          )}
        >
          <Shield className="size-3 text-amber-400" />
          <span>Governance</span>
        </button>
      </div>

      {/* Tab: Sandbox Console */}
      {activeTab === 'sandbox' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-zinc-900/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Sandbox Test Parameters</span>
              <span className="text-[10px] font-mono text-emerald-400">Isolated Dry-Run</span>
            </div>

            {capability.parameters && capability.parameters.length > 0 ? (
              <div className="space-y-2.5">
                {capability.parameters.map(param => (
                  <div key={param.name}>
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-mono text-zinc-300">
                        {param.name} {param.required && <span className="text-rose-400">*</span>}
                      </label>
                      <span className="text-[10px] font-mono text-zinc-500">{param.type}</span>
                    </div>
                    <input
                      type="text"
                      placeholder={param.description || `Enter ${param.name}`}
                      value={(paramValues[param.name] as string) || ''}
                      onChange={e => handleParamChange(param.name, e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950/80 px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:border-emerald-500/50 focus:outline-hidden font-mono"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 italic">This capability takes no mandatory parameters.</p>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handleExecuteSandbox}
                disabled={isTesting}
                className={cn(
                  'flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2 text-xs font-medium text-white shadow-xs transition-all',
                  isTesting ? 'opacity-50 cursor-not-allowed' : 'hover:bg-emerald-500 cursor-pointer'
                )}
              >
                {isTesting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Executing in Sandbox...</span>
                  </>
                ) : (
                  <>
                    <Play className="size-3.5 fill-current" />
                    <span>Run Sandbox Test</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Test Results Output */}
          {testResult && (
            <div className="rounded-xl border border-white/10 bg-zinc-900/40 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {testResult.ok ? (
                    <CheckCircle2 className="size-4 text-emerald-400" />
                  ) : (
                    <AlertCircle className="size-4 text-rose-400" />
                  )}
                  <span className={testResult.ok ? 'text-emerald-300' : 'text-rose-300'}>
                    {testResult.ok ? 'Sandbox Evaluation Passed' : 'Evaluation Failed'}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-zinc-400">{testResult.durationMs}ms latency</span>
              </div>

              {testResult.error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
                  {testResult.error}
                </div>
              )}

              {testResult.output != null && (
                <pre className="rounded-lg border border-white/5 bg-zinc-950/80 p-3 font-mono text-[11px] text-zinc-300 overflow-x-auto max-h-48">
                  {JSON.stringify(testResult.output, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: Schema & Parameters */}
      {activeTab === 'schema' && (
        <div className="rounded-xl border border-white/10 bg-zinc-900/40 p-4 space-y-3">
          <span className="text-xs font-semibold text-zinc-200">Parameter Definitions</span>
          {capability.parameters && capability.parameters.length > 0 ? (
            <div className="space-y-2">
              {capability.parameters.map(param => (
                <div key={param.name} className="rounded-lg border border-white/5 bg-zinc-950/60 p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-emerald-400">{param.name}</span>
                    <span className="font-mono text-[10px] text-zinc-400">{param.type}</span>
                  </div>
                  {param.description && <p className="text-[11px] text-zinc-400 mt-1">{param.description}</p>}
                  <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                    <span>Required: {param.required ? 'Yes' : 'No'}</span>
                    {param.defaultValue !== undefined && <span>Default: {String(param.defaultValue)}</span>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 italic">No formal parameters specified.</p>
          )}
        </div>
      )}

      {/* Tab: Governance & Audit */}
      {activeTab === 'audit' && (
        <div className="rounded-xl border border-white/10 bg-zinc-900/40 p-4 space-y-3 text-xs">
          <span className="font-semibold text-zinc-200">Governance & Security Posture</span>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-white/5 bg-zinc-950/60 p-2.5">
              <span className="text-[10px] text-zinc-400 block">Risk Tier</span>
              <span className="font-mono font-semibold text-zinc-200 uppercase">{capability.riskLevel}</span>
            </div>

            <div className="rounded-lg border border-white/5 bg-zinc-950/60 p-2.5">
              <span className="text-[10px] text-zinc-400 block">Approval Required</span>
              <span className="font-mono font-semibold text-zinc-200">
                {capability.requiresApproval ? 'Yes (Governor)' : 'No (Autonomous)'}
              </span>
            </div>

            <div className="rounded-lg border border-white/5 bg-zinc-950/60 p-2.5">
              <span className="text-[10px] text-zinc-400 block">Execution Count</span>
              <span className="font-mono font-semibold text-zinc-200">{capability.executionCount}</span>
            </div>

            <div className="rounded-lg border border-white/5 bg-zinc-950/60 p-2.5">
              <span className="text-[10px] text-zinc-400 block">Source Origin</span>
              <span className="font-mono font-semibold text-zinc-200">{capability.source}</span>
            </div>
          </div>

          {capability.lastExecutedAt && (
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-mono pt-1">
              <Clock className="size-3" />
              <span>Last Invoked: {new Date(capability.lastExecutedAt).toLocaleString()}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
