import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { readKey } from '@/lib/storage'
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
    expect(screen.getByText('1. Bootstrap')).toBeDefined()
    expect(screen.getByText('2. Profile')).toBeDefined()
    expect(screen.getByText('3. Providers & Hub')).toBeDefined()
    expect(screen.getByText('4. Ready')).toBeDefined()
    expect(screen.getByText('Sovereign Runtime Initialization')).toBeDefined()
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

    // Step 1: Bootstrap -> click Continue
    const continueBtn1 = screen.getByText(/Continue/i)
    fireEvent.click(continueBtn1)

    // Step 2: Profile -> click Continue
    const continueBtn2 = screen.getByText(/Continue/i)
    fireEvent.click(continueBtn2)

    // Step 3: Providers & Hub -> click Continue
    const continueBtn3 = screen.getByText(/Continue/i)
    fireEvent.click(continueBtn3)

    // Step 4: Ready -> Launch Zavorth Workspace
    const launchBtn = screen.getByText(/Launch Zavorth Workspace/i)
    fireEvent.click(launchBtn)

    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBe('1')
  })

  it('filters providers and opens configuration drawer in the provider hub', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Navigate to Providers & Hub
    const providersStepBtn = screen.getByText('3. Providers & Hub')
    fireEvent.click(providersStepBtn)

    expect(screen.getByText(/Inference Engine & Provider Hub/i)).toBeDefined()
    expect(screen.getByPlaceholderText(/Search 70\+ providers/i)).toBeDefined()

    // Test search filter
    const searchInput = screen.getByPlaceholderText(/Search 70\+ providers/i)
    fireEvent.change(searchInput, { target: { value: 'Claude' } })

    expect(screen.getByText('Anthropic Claude')).toBeDefined()

    // Click on provider card to open configuration drawer
    const claudeBtn = screen.getByText('Anthropic Claude')
    fireEvent.click(claudeBtn)

    expect(screen.getByText(/Configure Anthropic Claude/i)).toBeDefined()
    expect(screen.getByText(/Save & Set as Primary Engine/i)).toBeDefined()
  })
})
