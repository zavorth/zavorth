import { beforeEach, describe, expect, it } from 'vitest'

import { $sovereignMeshState, pairDevice } from './sovereign-mesh'
import {
  $activeExecutionTarget,
  $autoOffloadEnabled,
  $batteryTelemetry,
  evaluateAutoOffload,
  getActiveExecutionTarget,
  getExecutionTargetDirective,
  getExecutionTargetLabel,
  isOffloadingActive,
  setExecutionTarget,
  updateBatteryTelemetry
} from './hardware-offloading'

describe('hardware-offloading store', () => {
  beforeEach(() => {
    $activeExecutionTarget.set('local')
    $autoOffloadEnabled.set(true)
    $batteryTelemetry.set({ level: 1.0, charging: true, low: false })
    $sovereignMeshState.set({ devices: [], activePairingCode: null, isModalOpen: false })
  })

  it('manages active execution target cleanly', () => {
    expect(getActiveExecutionTarget()).toBe('local')
    expect(isOffloadingActive()).toBe(false)
    expect(getExecutionTargetLabel('local')).toBe('Local Host')
    expect(getExecutionTargetDirective('local')).toBeNull()

    setExecutionTarget('node-vps-99')
    expect(getActiveExecutionTarget()).toBe('node-vps-99')
    expect(isOffloadingActive()).toBe(true)
  })

  it('generates execution target directive when paired node is set', () => {
    const node = pairDevice({
      name: 'VPS Cluster 1',
      type: 'vps',
      platform: 'Linux x86_64',
      ipOrHost: '10.0.0.5'
    })

    setExecutionTarget(node.id)
    expect(getExecutionTargetLabel(node.id)).toContain('VPS Cluster 1 (VPS)')

    const directive = getExecutionTargetDirective(node.id)
    expect(directive).toBeDefined()
    expect(directive).toContain('TARGET NODE DIRECTIVE:')
    expect(directive).toContain('VPS Cluster 1')
    expect(directive).toContain('10.0.0.5')
  })

  it('evaluates auto-offload based on low battery telemetry', () => {
    const worker = pairDevice({
      name: 'Homelab Server',
      type: 'worker',
      platform: 'Linux x86_64',
      ipOrHost: '192.168.1.100'
    })

    // Battery healthy
    updateBatteryTelemetry(0.85, true)
    const healthyEvaluation = evaluateAutoOffload('simple text')
    expect(healthyEvaluation.offloadRecommended).toBe(false)

    // Battery critically low and discharging
    updateBatteryTelemetry(0.12, false)
    const lowBatteryEval = evaluateAutoOffload('simple text')
    expect(lowBatteryEval.offloadRecommended).toBe(true)
    expect(lowBatteryEval.candidateNode?.id).toBe(worker.id)
    expect(lowBatteryEval.reason).toContain('Battery low (12%)')
  })

  it('detects heavy compute keywords for offloading recommendation', () => {
    const worker = pairDevice({
      name: 'Dedicated Build Box',
      type: 'worker',
      platform: 'Linux x86_64',
      ipOrHost: '10.10.10.1'
    })

    const heavyEval = evaluateAutoOffload('Execute cargo build --release and run test suite')
    expect(heavyEval.offloadRecommended).toBe(true)
    expect(heavyEval.candidateNode?.id).toBe(worker.id)
    expect(heavyEval.reason).toContain('Heavy compilation/test workload detected')
  })
})
