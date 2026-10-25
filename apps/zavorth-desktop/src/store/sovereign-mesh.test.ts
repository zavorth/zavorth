import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  $sovereignMeshState,
  closeMeshModal,
  disconnectDevice,
  formatChannelPairingMessage,
  generateMeshPairingCode,
  getActivePairingCode,
  openMeshModal,
  pairDevice,
  revokeAllDevices
} from './sovereign-mesh'

describe('sovereign-mesh store', () => {
  beforeEach(() => {
    $sovereignMeshState.set({
      devices: [],
      activePairingCode: null,
      isModalOpen: false
    })
  })

  it('generates a 6-digit cryptographic pairing code with 60s expiration', () => {
    const codeState = generateMeshPairingCode()

    expect(codeState.code).toMatch(/^\d{6}$/)
    expect(codeState.formattedCode).toMatch(/^\d{3}\s\d{3}$/)
    expect(codeState.totalDurationSeconds).toBe(60)
    expect(codeState.expiresAt).toBeGreaterThan(Date.now())
    expect(codeState.expiresAt).toBeLessThanOrEqual(Date.now() + 60_000)
  })

  it('reuses active pairing code if still valid, and regenerates when expired', () => {
    const initial = getActivePairingCode()
    const reused = getActivePairingCode()
    expect(reused.code).toBe(initial.code)

    // Fast-forward time past 60s
    vi.useFakeTimers()
    vi.advanceTimersByTime(65_000)

    const refreshed = getActivePairingCode()
    expect(refreshed.code).not.toBe(initial.code)

    vi.useRealTimers()
  })

  it('pairs and lists remote devices cleanly', () => {
    const device = pairDevice({
      name: 'Primary VPS (Ubuntu 24.04)',
      type: 'vps',
      platform: 'Linux x86_64',
      ipOrHost: '192.168.1.150'
    })

    expect(device.id).toBeDefined()
    expect(device.name).toBe('Primary VPS (Ubuntu 24.04)')
    expect(device.status).toBe('online')
    expect($sovereignMeshState.get().devices).toHaveLength(1)
  })

  it('disconnects specific device granularly', () => {
    const d1 = pairDevice({
      name: 'Laptop M2',
      type: 'laptop',
      platform: 'macOS ARM64',
      ipOrHost: '192.168.1.101'
    })
    const d2 = pairDevice({
      name: 'Compute Box',
      type: 'worker',
      platform: 'Linux x86_64',
      ipOrHost: '192.168.1.200'
    })

    expect($sovereignMeshState.get().devices).toHaveLength(2)

    const disconnected = disconnectDevice(d1.id)
    expect(disconnected).toBe(true)

    const remaining = $sovereignMeshState.get().devices
    expect(remaining).toHaveLength(1)
    expect(remaining[0].id).toBe(d2.id)
  })

  it('revokes all devices in emergency action', () => {
    pairDevice({ name: 'Node 1', type: 'vps', platform: 'Linux', ipOrHost: '10.0.0.1' })
    pairDevice({ name: 'Node 2', type: 'laptop', platform: 'Windows', ipOrHost: '10.0.0.2' })

    expect($sovereignMeshState.get().devices).toHaveLength(2)

    const revokedCount = revokeAllDevices()
    expect(revokedCount).toBe(2)
    expect($sovereignMeshState.get().devices).toHaveLength(0)
  })

  it('manages modal open/close state', () => {
    openMeshModal()
    expect($sovereignMeshState.get().isModalOpen).toBe(true)
    expect($sovereignMeshState.get().activePairingCode).toBeDefined()

    closeMeshModal()
    expect($sovereignMeshState.get().isModalOpen).toBe(false)
  })

  it('formats clean mono text for messaging channels without emojis', () => {
    const codeState = generateMeshPairingCode()
    const message = formatChannelPairingMessage(codeState)

    expect(message).toContain('ZAVORTH SOVEREIGN MESH PAIRING')
    expect(message).toContain(`Pairing Code: ${codeState.formattedCode}`)
    expect(message).toContain(`zavorth pair ${codeState.code}`)
    expect(message).not.toMatch(/[\u{1F300}-\u{1F9FF}]/u) // Zero emojis check
  })
})
