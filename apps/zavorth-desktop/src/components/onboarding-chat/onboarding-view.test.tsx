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

describe('OnboardingView Clean Flow', () => {
  it('renders welcome dialog and curated provider list', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Verify main header and initial providers
    expect(screen.getByRole('heading', { level: 2 })).toBeDefined()
    expect(screen.getByText('Ollama')).toBeDefined()
    expect(screen.getByText('Anthropic Claude')).toBeDefined()
    expect(screen.getByText('OpenAI GPT')).toBeDefined()
    expect(screen.getByText('Google Gemini')).toBeDefined()
  })

  it('skipping setup marks onboarding as completed and exits', () => {
    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBeNull()

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Click "I'll choose a provider later" / "Configurar provedor mais tarde"
    const chooseLaterBtn = screen.getByRole('button', { name: /choose.*later|configurar.*tarde/i })
    fireEvent.click(chooseLaterBtn)

    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBe('1')
  })

  it('allows selecting a provider, saving connection, and launching workspace', () => {
    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBeNull()

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Click on Ollama
    const ollamaBtn = screen.getByText('Ollama')
    fireEvent.click(ollamaBtn)

    // In configuring state: click "Salvar e conectar"
    const saveBtn = screen.getByRole('button', { name: /salvar.*conectar|save.*connect/i })
    fireEvent.click(saveBtn)

    // In ready state: click "Começar" / "Begin"
    const launchBtn = screen.getByTestId('onboarding-launch-btn')
    fireEvent.click(launchBtn)

    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBe('1')
  })

  it('expands additional providers when other providers button is clicked', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    const otherBtn = screen.getByRole('button', { name: /other providers|outros provedores|ver todos os provedores/i })
    fireEvent.click(otherBtn)

    expect(screen.getByText('Mistral AI')).toBeDefined()
    expect(screen.getByText('xAI Grok')).toBeDefined()
    expect(screen.getByText('Perplexity AI')).toBeDefined()
  })

  it('supports keyboard navigation via arrow keys and enter to select provider', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Press ArrowDown to navigate to Anthropic Claude (index 1)
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    // Press Enter to select
    fireEvent.keyDown(window, { key: 'Enter' })

    // Verify configuring view opened for Claude
    expect(screen.getByText('Anthropic Claude')).toBeDefined()
    expect(screen.getByRole('button', { name: /salvar.*conectar|save.*connect/i })).toBeDefined()

    // Press Escape to return to picker
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByText('Ollama')).toBeDefined()
  })
})
