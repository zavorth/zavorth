import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  $sovereignMeshState,
  closeMeshModal,
  generateMeshPairingCode,
  openMeshModal,
  pairDevice
} from '@/store/sovereign-mesh'

import { SovereignMeshModal } from './SovereignMeshModal'

describe('SovereignMeshModal', () => {
  beforeEach(() => {
    closeMeshModal()
    $sovereignMeshState.set({
      devices: [],
      activePairingCode: null,
      isModalOpen: false
    })
  })

  it('renders nothing when modal is closed', () => {
    const { container } = render(<SovereignMeshModal />)
    expect(container.firstChild).toBeNull()
  })

  it('renders pairing code and empty state when open without devices', () => {
    openMeshModal()

    render(<SovereignMeshModal />)

    expect(screen.getByText('Sovereign Mesh Hub')).toBeDefined()
    expect(screen.getByText('Rotating Pairing Code (TOTP)')).toBeDefined()
    expect(screen.getByText('Copy Code')).toBeDefined()
    expect(screen.getByText('No Remote Devices Paired')).toBeDefined()
  })

  it('renders connected devices list and allows disconnecting', () => {
    pairDevice({
      name: 'Production VPS',
      type: 'vps',
      platform: 'Linux x86_64',
      ipOrHost: '10.0.0.12'
    })

    openMeshModal()

    render(<SovereignMeshModal />)

    expect(screen.getByText('Production VPS')).toBeDefined()
    expect(screen.getByText('Linux x86_64 | 10.0.0.12')).toBeDefined()

    const disconnectBtn = screen.getByLabelText('Disconnect Production VPS')
    fireEvent.click(disconnectBtn)

    expect(screen.queryByText('Production VPS')).toBeNull()
    expect(screen.getByText('No Remote Devices Paired')).toBeDefined()
  })

  it('allows emergency revocation of all devices', () => {
    pairDevice({ name: 'Node A', type: 'laptop', platform: 'macOS', ipOrHost: '192.168.1.10' })
    pairDevice({ name: 'Node B', type: 'worker', platform: 'Linux', ipOrHost: '192.168.1.20' })

    openMeshModal()

    render(<SovereignMeshModal />)

    expect(screen.getByText('Node A')).toBeDefined()
    expect(screen.getByText('Node B')).toBeDefined()

    const revokeAllBtn = screen.getByLabelText('Revoke all devices')
    fireEvent.click(revokeAllBtn)

    expect(screen.queryByText('Node A')).toBeNull()
    expect(screen.queryByText('Node B')).toBeNull()
    expect(screen.getByText('No Remote Devices Paired')).toBeDefined()
  })
})
