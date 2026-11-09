import { describe, expect, it } from 'vitest'

import { CapabilityAggregate } from './CapabilityAggregate'
import { type UniversalCapabilityItem } from './CapabilityModel'

describe('CapabilityAggregate', () => {
  const baseItem: UniversalCapabilityItem = {
    id: 'tool-read-file',
    label: 'File Reader',
    kind: 'tool',
    description: 'Reads contents of a file within the workspace',
    category: 'Filesystem',
    readiness: 'ready',
    riskLevel: 'low',
    requiresApproval: false,
    enabled: true,
    parameters: [
      { name: 'path', type: 'string', required: true, description: 'Absolute file path' },
      { name: 'startLine', type: 'number', required: false }
    ],
    source: 'builtin',
    tags: ['filesystem', 'io', 'inspect'],
    executionCount: 0,
    metadata: {}
  }

  it('instantiates correctly and enforces invariants', () => {
    const aggregate = CapabilityAggregate.create(baseItem)
    expect(aggregate.id).toBe('tool-read-file')
    expect(aggregate.isReady).toBe(true)
    expect(aggregate.isGoverned).toBe(false)
  })

  it('evaluates governance status based on risk and approvals', () => {
    const governedItem: UniversalCapabilityItem = {
      ...baseItem,
      id: 'tool-terminal-exec',
      riskLevel: 'high',
      requiresApproval: true
    }
    const aggregate = CapabilityAggregate.create(governedItem)
    expect(aggregate.isGoverned).toBe(true)
  })

  it('toggles enabled state and updates readiness transitions', () => {
    const aggregate = CapabilityAggregate.create(baseItem)
    expect(aggregate.isEnabled).toBe(true)

    const disabled = aggregate.toggleEnabled()
    expect(disabled).toBe(false)
    expect(aggregate.isEnabled).toBe(false)
    expect(aggregate.readiness).toBe('disabled')
    expect(aggregate.isReady).toBe(false)

    const reEnabled = aggregate.toggleEnabled()
    expect(reEnabled).toBe(true)
    expect(aggregate.isEnabled).toBe(true)
    expect(aggregate.readiness).toBe('ready')
    expect(aggregate.isReady).toBe(true)
  })

  it('validates execution parameters against required contracts', () => {
    const aggregate = CapabilityAggregate.create(baseItem)

    const invalid = aggregate.validateParameters({})
    expect(invalid.valid).toBe(false)
    expect(invalid.missingRequired).toContain('path')

    const valid = aggregate.validateParameters({ path: '/tmp/test.txt' })
    expect(valid.valid).toBe(true)
    expect(valid.missingRequired.length).toBe(0)
  })

  it('records executions and audit timestamps', () => {
    const aggregate = CapabilityAggregate.create(baseItem)
    expect(aggregate.snapshot.executionCount).toBe(0)

    const stamp = '2026-10-22T03:00:00.000Z'
    aggregate.recordExecution(stamp)

    expect(aggregate.snapshot.executionCount).toBe(1)
    expect(aggregate.snapshot.lastExecutedAt).toBe(stamp)
  })
})
