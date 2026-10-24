import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { registry } from '../registry'
import { Slot } from './slot'

const disposers: Array<() => void> = []

afterEach(() => {
  cleanup()
  while (disposers.length > 0) {
    const dispose = disposers.pop()
    dispose?.()
  }
  vi.restoreAllMocks()
})

describe('Slot contribution render boundary', () => {
  it('supports hot-mounting dynamic plugin renders without mutating host state', () => {
    const area = 'workspace.test.dynamic-slot'
    const id = 'stateful-widget'

    function InitialWidget() {
      const [ticks, setTicks] = useState(0)
      return (
        <button onClick={() => setTicks(val => val + 1)}>
          initial:{ticks}
        </button>
      )
    }

    function UpdatedWidget() {
      const [ticks, setTicks] = useState(10)
      const [badge] = useState('active')
      return (
        <button onClick={() => setTicks(val => val + 1)}>
          updated:{ticks}:{badge}
        </button>
      )
    }

    render(<Slot area={area} />)

    act(() => {
      disposers.push(registry.register({ area, id, render: InitialWidget, source: 'disk' }))
    })

    const initialBtn = screen.getByRole('button', { name: 'initial:0' })
    fireEvent.click(initialBtn)
    expect(screen.getByRole('button', { name: 'initial:1' })).toBeTruthy()

    act(() => {
      disposers.push(registry.register({ area, id, render: UpdatedWidget, source: 'disk' }))
    })

    const updatedBtn = screen.getByRole('button', { name: 'updated:10:active' })
    fireEvent.click(updatedBtn)
    expect(screen.getByRole('button', { name: 'updated:11:active' })).toBeTruthy()
  })

  it('isolates component runtime exceptions safely inside the boundary', () => {
    const area = 'workspace.test.error-slot'
    const id = 'failing-widget'

    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<Slot area={area} />)

    act(() => {
      disposers.push(
        registry.register({
          area,
          id,
          render: () => {
            throw new Error('Component crashed during mount')
          },
          source: 'disk'
        })
      )
    })

    expect(screen.getByRole('button', { name: id })).toBeTruthy()
  })
})
