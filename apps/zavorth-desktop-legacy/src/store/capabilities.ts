import { atom, computed } from 'nanostores'

import {
  type UniversalCapabilityItem,
  type SandboxTestResult,
  type CapabilitySummaryStats
} from '@/domain/capability/CapabilityModel'
import { CapabilityAggregate } from '@/domain/capability/CapabilityAggregate'
import { openPreview } from './preview'

export const $capabilitiesList = atom<UniversalCapabilityItem[]>([])
export const $selectedCapabilityId = atom<string | null>(null)
export const $capabilitiesFilterCategory = atom<string>('all')
export const $capabilitiesSearchQuery = atom<string>('')
export const $isTestingSandbox = atom<boolean>(false)
export const $sandboxTestResult = atom<SandboxTestResult | null>(null)
export const $capabilitiesError = atom<string | null>(null)

export const $selectedCapability = computed(
  [$capabilitiesList, $selectedCapabilityId],
  (list, id) => {
    if (!id) return null
    return list.find(c => c.id === id) ?? null
  }
)

export const $filteredCapabilities = computed(
  [$capabilitiesList, $capabilitiesFilterCategory, $capabilitiesSearchQuery],
  (list, category, query) => {
    const q = String(query || '').trim().toLowerCase()
    return list.filter(item => {
      // Category filter
      if (category !== 'all') {
        if (category === 'tools' && item.kind !== 'tool') return false
        if (category === 'mcp' && item.kind !== 'mcp') return false
        if (category === 'skills' && item.kind !== 'skill') return false
        if (category === 'governed' && item.riskLevel !== 'high' && item.riskLevel !== 'critical' && !item.requiresApproval) {
          return false
        }
      }

      // Text search filter
      if (!q) return true
      return (
        item.id.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some(t => t.toLowerCase().includes(q))
      )
    })
  }
)

export const $capabilitiesStats = computed([$capabilitiesList], (list): CapabilitySummaryStats => {
  return {
    total: list.length,
    ready: list.filter(c => c.enabled && c.readiness === 'ready').length,
    needsConfig: list.filter(c => c.readiness === 'needs_configuration').length,
    disabled: list.filter(c => !c.enabled || c.readiness === 'disabled').length,
    mcpCount: list.filter(c => c.kind === 'mcp').length,
    skillCount: list.filter(c => c.kind === 'skill').length,
    toolCount: list.filter(c => c.kind === 'tool').length,
    highRiskCount: list.filter(c => c.riskLevel === 'high' || c.riskLevel === 'critical' || c.requiresApproval).length
  }
})

export async function loadCapabilities(): Promise<UniversalCapabilityItem[]> {
  try {
    if (window?.zavorthDesktop?.capabilities?.list) {
      const result = await window.zavorthDesktop.capabilities.list()
      if (Array.isArray(result) && result.length > 0) {
        $capabilitiesList.set(result)
        return result
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $capabilitiesError.set(message)
  }

  // Fallback core capabilities
  const defaults: UniversalCapabilityItem[] = [
    {
      id: 'tool:read_file',
      label: 'File Reader',
      kind: 'tool',
      description: 'Reads contents of any file in workspace.',
      category: 'Filesystem',
      readiness: 'ready',
      riskLevel: 'low',
      requiresApproval: false,
      enabled: true,
      parameters: [{ name: 'Path', type: 'string', required: true }],
      source: 'builtin',
      tags: ['filesystem', 'io'],
      executionCount: 100,
      metadata: {}
    },
    {
      id: 'tool:run_command',
      label: 'Command Runner',
      kind: 'tool',
      description: 'Executes processes in background or foreground.',
      category: 'Execution',
      readiness: 'ready',
      riskLevel: 'high',
      requiresApproval: true,
      enabled: true,
      parameters: [{ name: 'CommandLine', type: 'string', required: true }],
      source: 'builtin',
      tags: ['terminal', 'pty'],
      executionCount: 50,
      metadata: {}
    }
  ]

  $capabilitiesList.set(defaults)
  return defaults
}

export async function toggleCapabilityActive(id: string): Promise<boolean> {
  const currentList = $capabilitiesList.get()
  const target = currentList.find(c => c.id === id)
  if (!target) return false

  const aggregate = CapabilityAggregate.create(target)
  const nextEnabled = aggregate.toggleEnabled()
  const updatedItem = aggregate.toJSON()

  if (window?.zavorthDesktop?.capabilities?.setActive) {
    try {
      await window.zavorthDesktop.capabilities.setActive({
        capabilityId: id,
        enabled: nextEnabled
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      $capabilitiesError.set(message)
    }
  }

  $capabilitiesList.set(currentList.map(c => (c.id === id ? updatedItem : c)))
  return nextEnabled
}

export async function runSandboxTest(
  id: string,
  params: Record<string, unknown>
): Promise<SandboxTestResult> {
  $isTestingSandbox.set(true)
  $sandboxTestResult.set(null)
  $capabilitiesError.set(null)

  try {
    if (window?.zavorthDesktop?.capabilities?.testSandbox) {
      const res = await window.zavorthDesktop.capabilities.testSandbox({
        capabilityId: id,
        parameters: params
      })
      $sandboxTestResult.set(res)
      $isTestingSandbox.set(false)

      if (res.ok) {
        // Increment execution count in memory
        const currentList = $capabilitiesList.get()
        $capabilitiesList.set(
          currentList.map(c => {
            if (c.id === id) {
              const agg = CapabilityAggregate.create(c)
              agg.recordExecution(res.timestamp)
              return agg.toJSON()
            }
            return c
          })
        )
      }
      return res
    }

    // In-memory fallback
    const res: SandboxTestResult = {
      capabilityId: id,
      ok: true,
      durationMs: 12,
      output: { status: 'mock_sandbox_pass', params },
      timestamp: new Date().toISOString()
    }
    $sandboxTestResult.set(res)
    $isTestingSandbox.set(false)
    return res
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const errRes: SandboxTestResult = {
      capabilityId: id,
      ok: false,
      durationMs: 0,
      error: message,
      timestamp: new Date().toISOString()
    }
    $sandboxTestResult.set(errRes)
    $capabilitiesError.set(message)
    $isTestingSandbox.set(false)
    return errRes
  }
}

export async function synthesizeSkill(
  name: string,
  description: string,
  instructions: string
): Promise<{ ok: boolean; path?: string; error?: string }> {
  try {
    if (window?.zavorthDesktop?.capabilities?.synthesizeSkill) {
      const res = await window.zavorthDesktop.capabilities.synthesizeSkill({
        name,
        description,
        instructions
      })
      if (res.ok) {
        await loadCapabilities()
      }
      return res
    }
    return { ok: false, error: 'IPC synthesizeSkill is not available' }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: message }
  }
}

export function openCapabilityInRail(id: string): void {
  const list = $capabilitiesList.get()
  const item = list.find(c => c.id === id)
  const label = item ? item.label : id
  $selectedCapabilityId.set(id)

  openPreview({
    kind: 'capability',
    previewKind: 'capability',
    label,
    source: 'manual',
    url: `capability://${id}`,
    capabilityId: id
  })
}
