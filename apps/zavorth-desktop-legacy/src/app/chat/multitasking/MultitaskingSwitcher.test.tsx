import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as presetsModule from '@/components/pane-shell/tree/presets'
import { $activePresetId } from '@/components/pane-shell/tree/store'
import { $isSideChatOpen, closeSideChat } from '@/store/side-chat'

import { MultitaskingSwitcher } from './MultitaskingSwitcher'

describe('MultitaskingSwitcher', () => {
  beforeEach(() => {
    $activePresetId.set('default')
    closeSideChat()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders all multitasking preset controls', () => {
    render(<MultitaskingSwitcher />)

    expect(screen.getByLabelText('Single view')).toBeDefined()
    expect(screen.getByLabelText('Split view (50/50)')).toBeDefined()
    expect(screen.getByLabelText('Quad grid view')).toBeDefined()
    expect(screen.getByLabelText('Toggle side chat drawer')).toBeDefined()
  })

  it('applies Single view preset when clicked', () => {
    const applySpy = vi.spyOn(presetsModule, 'applyLayoutPreset').mockImplementation(() => undefined)

    render(<MultitaskingSwitcher />)
    fireEvent.click(screen.getByLabelText('Single view'))

    expect(applySpy).toHaveBeenCalledWith('focus', expect.anything())
  })

  it('applies Split view preset when clicked', () => {
    const applySpy = vi.spyOn(presetsModule, 'applyLayoutPreset').mockImplementation(() => undefined)

    render(<MultitaskingSwitcher />)
    fireEvent.click(screen.getByLabelText('Split view (50/50)'))

    expect(applySpy).toHaveBeenCalledWith('split', expect.anything())
  })

  it('applies Quad grid view preset when clicked', () => {
    const applySpy = vi.spyOn(presetsModule, 'applyLayoutPreset').mockImplementation(() => undefined)

    render(<MultitaskingSwitcher />)
    fireEvent.click(screen.getByLabelText('Quad grid view'))

    expect(applySpy).toHaveBeenCalledWith('quad', expect.anything())
  })

  it('toggles side chat drawer when side chat button is clicked', () => {
    expect($isSideChatOpen.get()).toBe(false)

    render(<MultitaskingSwitcher sessionId="session-1" />)
    fireEvent.click(screen.getByLabelText('Toggle side chat drawer'))

    expect($isSideChatOpen.get()).toBe(true)

    fireEvent.click(screen.getByLabelText('Toggle side chat drawer'))
    expect($isSideChatOpen.get()).toBe(false)
  })
})
