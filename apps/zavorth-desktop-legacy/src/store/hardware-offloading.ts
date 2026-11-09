import { atom } from 'nanostores'

import { $sovereignMeshState, type PairedMeshDevice } from './sovereign-mesh'

export type ExecutionTargetId = 'local' | string

export interface BatteryTelemetry {
  level: number // 0.0 to 1.0 (e.g. 0.85 = 85%)
  charging: boolean
  low: boolean // true when < 0.20 and not charging
}

export const $activeExecutionTarget = atom<ExecutionTargetId>('local')
export const $autoOffloadEnabled = atom<boolean>(true)
export const $batteryTelemetry = atom<BatteryTelemetry>({
  level: 1.0,
  charging: true,
  low: false
})

const HEAVY_COMPUTE_KEYWORDS = [
  'compile',
  'build',
  'cargo build',
  'docker build',
  'benchmark',
  'test suite',
  'heavy compute',
  'train model',
  'large dataset'
]

export function setExecutionTarget(target: ExecutionTargetId): void {
  $activeExecutionTarget.set(target)
}

export function getActiveExecutionTarget(): ExecutionTargetId {
  return $activeExecutionTarget.get()
}

export function isOffloadingActive(): boolean {
  return $activeExecutionTarget.get() !== 'local'
}

export function updateBatteryTelemetry(level: number, charging: boolean): void {
  const normalizedLevel = Math.max(0, Math.min(1, level))
  const low = normalizedLevel <= 0.2 && !charging

  $batteryTelemetry.set({
    level: normalizedLevel,
    charging,
    low
  })

  // If auto-offload is enabled and battery is critically low, automatically switch to first online mesh node
  if (low && $autoOffloadEnabled.get() && $activeExecutionTarget.get() === 'local') {
    const devices = $sovereignMeshState.get().devices
    const onlineWorker = devices.find(d => d.status === 'online')
    if (onlineWorker) {
      setExecutionTarget(onlineWorker.id)
    }
  }
}

export function getExecutionTargetDevice(targetId: ExecutionTargetId): PairedMeshDevice | null {
  if (targetId === 'local') {
    return null
  }
  const devices = $sovereignMeshState.get().devices
  return devices.find(d => d.id === targetId) || null
}

export function getExecutionTargetLabel(targetId: ExecutionTargetId): string {
  if (targetId === 'local') {
    return 'Local Host'
  }
  const device = getExecutionTargetDevice(targetId)
  return device ? `${device.name} (${device.type.toUpperCase()})` : 'Remote Node'
}

/**
 * Checks whether heavy workload or battery constraint suggests offloading to a mesh node.
 */
export function evaluateAutoOffload(promptText?: string): {
  offloadRecommended: boolean
  candidateNode?: PairedMeshDevice
  reason?: string
} {
  const devices = $sovereignMeshState.get().devices
  const onlineWorker = devices.find(d => d.status === 'online' && (d.type === 'vps' || d.type === 'worker' || d.type === 'desktop'))

  if (!onlineWorker) {
    return { offloadRecommended: false }
  }

  const battery = $batteryTelemetry.get()
  if (battery.low) {
    return {
      offloadRecommended: true,
      candidateNode: onlineWorker,
      reason: `Battery low (${Math.round(battery.level * 100)}%). Offload recommended to preserve device power.`
    }
  }

  if (promptText) {
    const lower = promptText.toLowerCase()
    const isHeavy = HEAVY_COMPUTE_KEYWORDS.some(k => lower.includes(k))
    if (isHeavy) {
      return {
        offloadRecommended: true,
        candidateNode: onlineWorker,
        reason: 'Heavy compilation/test workload detected. Offloading to remote compute node.'
      }
    }
  }

  return { offloadRecommended: false }
}

/**
 * Builds the Target Node Directive to inject into the execution prompt.
 */
export function getExecutionTargetDirective(targetId: ExecutionTargetId): string | null {
  if (targetId === 'local') {
    return null
  }

  const device = getExecutionTargetDevice(targetId)
  if (!device) {
    return null
  }

  return `TARGET NODE DIRECTIVE: Execute all terminal, bash, tool, and file operations on remote mesh node "${device.name}" (Host: ${device.ipOrHost}, Platform: ${device.platform}) via Sovereign Mesh Offloading. Stream artifacts and output back to the primary workspace.`
}
