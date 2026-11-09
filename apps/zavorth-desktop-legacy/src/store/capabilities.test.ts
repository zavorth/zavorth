import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  $capabilitiesFilterCategory,
  $capabilitiesList,
  $capabilitiesSearchQuery,
  $capabilitiesStats,
  $filteredCapabilities,
  $selectedCapability,
  $selectedCapabilityId,
  loadCapabilities,
  openCapabilityInRail,
  runSandboxTest,
  toggleCapabilityActive
} from './capabilities'
import { $previewTabs } from './preview'
import { type UniversalCapabilityItem } from '@/domain/capability/CapabilityModel'

describe('capabilities store', () => {
  const originalWindow = globalThis.window

  const mockItems: UniversalCapabilityItem[] = [
    {
      id: 'tool:read_file',
      label: 'File Reader',
      kind: 'tool',
      description: 'Read file',
      category: 'Filesystem',
      readiness: 'ready',
      riskLevel: 'low',
      requiresApproval: false,
      enabled: true,
      parameters: [{ name: 'Path', type: 'string', required: true }],
      source: 'builtin',
      tags: ['filesystem'],
      executionCount: 10,
      metadata: {}
    },
    {
      id: 'mcp:rea',
      label: 'REA MCP',
      kind: 'mcp',
      description: 'Reverse engineer targets',
      category: 'MCP',
      readiness: 'ready',
      riskLevel: 'medium',
      requiresApproval: false,
      enabled: true,
      parameters: [],
      source: 'mcp',
      tags: ['mcp', 'reverse-engineer'],
      executionCount: 2,
      metadata: {}
    },
    {
      id: 'skill:clean-code',
      label: 'Clean Code Skill',
      kind: 'skill',
      description: 'Refactor code',
      category: 'Skills',
      readiness: 'ready',
      riskLevel: 'low',
      requiresApproval: false,
      enabled: true,
      parameters: [],
      source: 'skill',
      tags: ['clean-code'],
      executionCount: 5,
      metadata: {}
    },
    {
      id: 'tool:run_command',
      label: 'Command Runner',
      kind: 'tool',
      description: 'Execute shell commands',
      category: 'PTY',
      readiness: 'ready',
      riskLevel: 'high',
      requiresApproval: true,
      enabled: true,
      parameters: [{ name: 'CommandLine', type: 'string', required: true }],
      source: 'builtin',
      tags: ['shell'],
      executionCount: 1,
      metadata: {}
    }
  ]

  beforeEach(() => {
    $capabilitiesList.set([])
    $selectedCapabilityId.set(null)
    $capabilitiesFilterCategory.set('all')
    $capabilitiesSearchQuery.set('')
    $previewTabs.set([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
    globalThis.window = originalWindow
  })

  it('filters capabilities by category correctly', () => {
    $capabilitiesList.set(mockItems)

    expect($filteredCapabilities.get().length).toBe(4)

    $capabilitiesFilterCategory.set('mcp')
    expect($filteredCapabilities.get().length).toBe(1)
    expect($filteredCapabilities.get()[0].id).toBe('mcp:rea')

    $capabilitiesFilterCategory.set('skills')
    expect($filteredCapabilities.get().length).toBe(1)
    expect($filteredCapabilities.get()[0].id).toBe('skill:clean-code')

    $capabilitiesFilterCategory.set('governed')
    expect($filteredCapabilities.get().length).toBe(1)
    expect($filteredCapabilities.get()[0].id).toBe('tool:run_command')

    $capabilitiesFilterCategory.set('tools')
    expect($filteredCapabilities.get().length).toBe(2)
  })

  it('filters capabilities by text search', () => {
    $capabilitiesList.set(mockItems)

    $capabilitiesSearchQuery.set('reverse')
    expect($filteredCapabilities.get().length).toBe(1)
    expect($filteredCapabilities.get()[0].id).toBe('mcp:rea')

    $capabilitiesSearchQuery.set('shell')
    expect($filteredCapabilities.get().length).toBe(1)
    expect($filteredCapabilities.get()[0].id).toBe('tool:run_command')
  })

  it('calculates summary statistics accurately', () => {
    $capabilitiesList.set(mockItems)

    const stats = $capabilitiesStats.get()
    expect(stats.total).toBe(4)
    expect(stats.ready).toBe(4)
    expect(stats.mcpCount).toBe(1)
    expect(stats.skillCount).toBe(1)
    expect(stats.toolCount).toBe(2)
    expect(stats.highRiskCount).toBe(1)
  })

  it('toggles capability active state and syncs with IPC', async () => {
    const mockSetActive = vi.fn().mockResolvedValue({ ok: true })
    globalThis.window = {
      zavorthDesktop: {
        capabilities: {
          setActive: mockSetActive
        }
      }
    } as unknown as Window & typeof globalThis

    $capabilitiesList.set(mockItems)
    const nextState = await toggleCapabilityActive('tool:read_file')
    expect(nextState).toBe(false)
    expect(mockSetActive).toHaveBeenCalledWith({ capabilityId: 'tool:read_file', enabled: false })

    const updated = $capabilitiesList.get().find(c => c.id === 'tool:read_file')
    expect(updated?.enabled).toBe(false)
    expect(updated?.readiness).toBe('disabled')
  })

  it('runs sandbox test and increments execution count', async () => {
    const mockTest = vi.fn().mockResolvedValue({
      capabilityId: 'tool:read_file',
      ok: true,
      durationMs: 15,
      output: { status: 'ok' },
      timestamp: '2026-10-22T03:00:00Z'
    })
    globalThis.window = {
      zavorthDesktop: {
        capabilities: {
          testSandbox: mockTest
        }
      }
    } as unknown as Window & typeof globalThis

    $capabilitiesList.set(mockItems)
    const res = await runSandboxTest('tool:read_file', { Path: '/test.ts' })
    expect(res.ok).toBe(true)
    expect(mockTest).toHaveBeenCalled()

    const item = $capabilitiesList.get().find(c => c.id === 'tool:read_file')
    expect(item?.executionCount).toBe(11)
  })

  it('opens capability in right rail preview tabs', () => {
    $capabilitiesList.set(mockItems)
    openCapabilityInRail('tool:read_file')

    expect($selectedCapabilityId.get()).toBe('tool:read_file')
    const tabs = $previewTabs.get()
    expect(tabs.length).toBe(1)
    expect(tabs[0].target.kind).toBe('capability')
    expect(tabs[0].target.label).toBe('File Reader')
    expect(tabs[0].target.capabilityId).toBe('tool:read_file')
  })
})
