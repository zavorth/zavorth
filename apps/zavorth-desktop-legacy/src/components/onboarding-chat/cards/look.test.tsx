import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { LookCard } from '@/components/onboarding-chat/cards/setup'
import { $onboardingAnswers, DEFAULT_ANSWERS, loadAnswers } from '@/store/onboarding-answers'
import { $accentOverride, setAccentOverride } from '@/themes/accent-override'

vi.mock('@/themes', () => ({ useTheme: () => ({ renderedMode: 'dark' }) }))
vi.mock('@/app/chat/composer/focus', () => ({ requestComposerSubmit: vi.fn(() => true) }))

afterEach(() => {
  cleanup()
  $onboardingAnswers.set({ ...DEFAULT_ANSWERS, committed: [] })
  setAccentOverride(null)
  localStorage.clear()
  vi.clearAllMocks()
})

it('applies and persists an accent swatch through the same Continue path', () => {
  const view = render(<LookCard attrs={{}} locked={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'GitHub green' }))
  expect($accentOverride.get()).toBe('#2ea043')
  expect(loadAnswers().accent).toBe('#2ea043')

  view.unmount()
  act(() => {
    $onboardingAnswers.set(loadAnswers())
  })
  render(<LookCard attrs={{}} locked={false} />)
  expect(loadAnswers().accent).toBe('#2ea043')
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(requestComposerSubmit).toHaveBeenCalledWith('[setup] accent color: GitHub green', expect.any(Object))
  expect(loadAnswers().committed).toContain('look')
})

it('switches between presets and resets default Zavorth blue properly', () => {
  render(<LookCard attrs={{}} locked={false} />)

  fireEvent.click(screen.getByRole('button', { name: 'Cyber cyan' }))
  expect($accentOverride.get()).toBe('#00d5ff')
  expect(loadAnswers().accent).toBe('#00d5ff')

  fireEvent.click(screen.getByRole('button', { name: 'Zavorth blue' }))
  expect($accentOverride.get()).toBeNull()
  expect(loadAnswers().accent).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(requestComposerSubmit).toHaveBeenCalledWith('[setup] accent color: Zavorth blue', expect.any(Object))
  expect(loadAnswers().committed).toContain('look')
})
