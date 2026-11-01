import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CapabilitiesView } from './index'

describe('CapabilitiesView Component', () => {
  it('renders Zavorth Capabilities Hub header and default catalog cards', async () => {
    render(<CapabilitiesView />)

    expect(screen.getByText('Zavorth')).toBeDefined()
    expect(screen.getByText('Capabilities Hub')).toBeDefined()

    await waitFor(() => {
      expect(screen.getByText('Core Terminal & Shell')).toBeDefined()
      expect(screen.getByText('GitHub Ecosystem Bridge')).toBeDefined()
    })
  })

  it('filters capabilities when searching query', async () => {
    render(<CapabilitiesView />)

    await waitFor(() => {
      expect(screen.getByText('Core Terminal & Shell')).toBeDefined()
    })

    const searchInput = screen.getByPlaceholderText('Search tools, connectors, MCP and skills...')
    fireEvent.change(searchInput, { target: { value: 'GitHub' } })

    await waitFor(() => {
      expect(screen.getByText('GitHub Ecosystem Bridge')).toBeDefined()
      expect(screen.queryByText('Core Terminal & Shell')).toBeNull()
    })
  })

  it('switches to Connectors & Accounts tab', async () => {
    render(<CapabilitiesView />)

    const connectorsTab = screen.getByText('Connectors & Accounts')
    fireEvent.click(connectorsTab)

    await waitFor(() => {
      expect(screen.getByText('Active Connector Accounts')).toBeDefined()
      expect(screen.getByText('GitHub CLI Session')).toBeDefined()
    })
  })
})
