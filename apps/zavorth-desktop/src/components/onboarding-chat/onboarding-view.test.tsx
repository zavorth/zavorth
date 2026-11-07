import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { readKey, writeKey } from '@/lib/storage'
import { OnboardingView, ONBOARDING_COMPLETED_KEY } from './onboarding-view'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('OnboardingView Day-Zero Flow', () => {
  it('renders Day-Zero Guided Onboarding header and steps', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    expect(screen.getByText('Day-Zero Guided Onboarding')).toBeDefined()
    expect(screen.getByText('Welcome to Zavorth')).toBeDefined()
    expect(screen.getByText('1. Profile')).toBeDefined()
    expect(screen.getByText('2. Engine')).toBeDefined()
    expect(screen.getByText('3. Ready')).toBeDefined()
  })

  it('skipping setup marks onboarding as completed and exits', () => {
    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBeNull()

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    const skipButton = screen.getByText(/Skip setup for now/i)
    fireEvent.click(skipButton)

    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBe('1')
  })

  it('navigates through steps to Ready and completes onboarding on launch', () => {
    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBeNull()

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Step 1: Profile -> click Next
    const nextEngineBtn = screen.getByText(/Next: Engine/i)
    fireEvent.click(nextEngineBtn)

    // Step 2: Engine -> click Next: Review
    const nextReviewBtn = screen.getByText(/Next: Review/i)
    fireEvent.click(nextReviewBtn)

    // Step 3: Ready -> Launch Zavorth Workspace
    const launchBtn = screen.getByText(/Launch Zavorth Workspace/i)
    fireEvent.click(launchBtn)

    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBe('1')
  })
})
