import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registry } from '../registry'
import { Slot } from './slot'

const activeSubscriptions: Array<() => void> = []

afterEach(() => {
  cleanup()
  activeSubscriptions.splice(0).forEach(unsubscribe => unsubscribe())
  vi.restoreAllMocks()
})

describe('Slot contribution render isolation', () => {
  it('mounts and hot-reloads hook-based contribution renders cleanly', () => {
    const areaId = 'test.plugin-hook-boundary'
    const contributionId = 'stateful-plugin'

    function PrimaryComponent() {
      const [count, setCount] = useState(0)
      return (
        <button onClick={() => setCount(val => val + 1)}>
          first:{count}
        </button>
      )
    }

    function UpdatedComponent() {
      const [count, setCount] = useState(10)
      const [status] = useState('ready')
      return (
        <button onClick={() => setCount(val => val + 1)}>
          reloaded:{count}:{status}
        </button>
      )
    }

    render(<Slot area={areaId} />)

    act(() => {
      activeSubscriptions.push(
        registry.register({ area: areaId, id: contributionId, render: PrimaryComponent, source: 'disk' })
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'first:0' }))
    expect(screen.getByRole('button', { name: 'first:1' })).toBeTruthy()

    act(() => {
      activeSubscriptions.push(
        registry.register({ area: areaId, id: contributionId, render: UpdatedComponent, source: 'disk' })
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'reloaded:10:ready' }))
    expect(screen.getByRole('button', { name: 'reloaded:11:ready' })).toBeTruthy()
  })

  it('contains render exceptions safely within individual slot boundaries', () => {
    const areaId = 'test.plugin-error-boundary'
    const contributionId = 'broken-plugin'

    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<Slot area={areaId} />)

    act(() => {
      activeSubscriptions.push(
        registry.register({
          area: areaId,
          id: contributionId,
          render: () => {
            throw new Error('plugin render failed')
          },
          source: 'disk'
        })
      )
    })

    expect(screen.getByRole('button', { name: contributionId })).toBeTruthy()
  })
})
