import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  $activeExecutionTarget,
  $autoOffloadEnabled,
  setExecutionTarget
} from '@/store/hardware-offloading'
import { $sovereignMeshState } from '@/store/sovereign-mesh'

import { ExecutionNodeSettings } from './execution-node-settings'

describe('ExecutionNodeSettings', () => {
  it('renders Local Host as active by default', () => {
    setExecutionTarget('local')
    render(<ExecutionNodeSettings />)

    expect(screen.getByText('Compute Node & Remote Execution')).toBeDefined()
    expect(screen.getByText('Local Host')).toBeDefined()
    expect(screen.getByText('Direct host machine execution')).toBeDefined()
  })

  it('renders paired remote mesh nodes and allows selecting an online worker', () => {
    $sovereignMeshState.set({
      devices: [
        {
          id: 'vps-frankfurt',
          name: 'VPS Frankfurt',
          type: 'vps',
          platform: 'linux',
          ipOrHost: '192.168.1.100',
          pairedAt: Date.now(),
          lastSeenAt: Date.now(),
          status: 'online',
          publicKey: 'key123'
        }
      ],
      activePairingCode: null,
      isModalOpen: false
    })

    render(<ExecutionNodeSettings />)

    expect(screen.getByText('VPS Frankfurt')).toBeDefined()
    const vpsCard = screen.getByText('VPS Frankfurt').closest('[role="button"]')
    expect(vpsCard).not.toBeNull()

    if (vpsCard) {
      fireEvent.click(vpsCard)
      expect($activeExecutionTarget.get()).toBe('vps-frankfurt')
    }
  })

  it('toggles adaptive offload preference', () => {
    $autoOffloadEnabled.set(true)
    render(<ExecutionNodeSettings />)

    const toggle = screen.getByRole('switch')
    expect(toggle).toBeDefined()
    fireEvent.click(toggle)
    expect($autoOffloadEnabled.get()).toBe(false)
  })
})
