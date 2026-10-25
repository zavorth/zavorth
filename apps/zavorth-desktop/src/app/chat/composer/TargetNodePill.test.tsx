import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { $sovereignMeshState, pairDevice } from '@/store/sovereign-mesh'
import {
  $activeExecutionTarget,
  $batteryTelemetry,
  setExecutionTarget,
  updateBatteryTelemetry
} from '@/store/hardware-offloading'

import { TargetNodePill } from './TargetNodePill'

describe('TargetNodePill', () => {
  beforeEach(() => {
    $activeExecutionTarget.set('local')
    $batteryTelemetry.set({ level: 0.9, charging: true, low: false })
    $sovereignMeshState.set({ devices: [], activePairingCode: null, isModalOpen: false })
  })

  it('renders local host label by default', () => {
    render(<TargetNodePill />)
    expect(screen.getByText('Local Host')).toBeDefined()
  })

  it('opens target options popover on click and shows connected devices', () => {
    pairDevice({
      name: 'Server Worker 1',
      type: 'worker',
      platform: 'Linux x86_64',
      ipOrHost: '10.0.0.8'
    })

    render(<TargetNodePill />)

    const button = screen.getByLabelText('Target Execution Node')
    fireEvent.click(button)

    expect(screen.getByText('Execution Target Node')).toBeDefined()
    expect(screen.getByText('Local Host (This Machine)')).toBeDefined()
    expect(screen.getByText('Server Worker 1')).toBeDefined()
  })

  it('switches execution target when a node is selected', () => {
    const dev = pairDevice({
      name: 'Ubuntu VPS',
      type: 'vps',
      platform: 'Linux',
      ipOrHost: '192.168.1.50'
    })

    render(<TargetNodePill />)

    const button = screen.getByLabelText('Target Execution Node')
    fireEvent.click(button)

    const vpsOption = screen.getByText('Ubuntu VPS')
    fireEvent.click(vpsOption)

    expect($activeExecutionTarget.get()).toBe(dev.id)
    expect(screen.getByText('Ubuntu VPS (VPS)')).toBeDefined()
  })
})
