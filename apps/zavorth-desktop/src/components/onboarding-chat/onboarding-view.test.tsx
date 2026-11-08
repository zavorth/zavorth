import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { readKey } from '@/lib/storage'
import { OnboardingView, ONBOARDING_COMPLETED_KEY } from './onboarding-view'

const mockSetEnvVar = vi.fn().mockResolvedValue({ ok: true })
const mockSaveCustomEndpoint = vi.fn().mockResolvedValue({ endpoints: [], active_id: 'custom-1' })
const mockValidateCustomEndpoint = vi.fn().mockResolvedValue({ ok: true, reachable: true, message: 'OK', models: ['qwen2.5:14b', 'deepseek-r1:14b'] })
const mockSetMainModelAssignment = vi.fn().mockResolvedValue({ ok: true })
const mockOpenExternalLink = vi.fn()

vi.mock('@/zavorth', () => ({
  setEnvVar: (...args: unknown[]) => mockSetEnvVar(...args),
  saveCustomEndpoint: (...args: unknown[]) => mockSaveCustomEndpoint(...args),
  validateCustomEndpoint: (...args: unknown[]) => mockValidateCustomEndpoint(...args)
}))

vi.mock('@/store/cron-model-impact', () => ({
  setMainModelAssignment: (...args: unknown[]) => mockSetMainModelAssignment(...args)
}))

vi.mock('@/lib/external-link', () => ({
  openExternalLink: (...args: unknown[]) => mockOpenExternalLink(...args)
}))

// AegisCanvasMascot boots a canvas animation loop via AegisOrbBot.
// jsdom provides no 2D canvas context or layout engine, so the live engine
// is replaced by a lightweight inert stub that renders an accessible canvas
// element — enough to verify structural presence without geometry side effects.
vi.mock('./aegis-canvas-mascot', () => ({
  AegisCanvasMascot: ({ className, size = 48 }: { className?: string; size?: number }) => (
    <canvas
      aria-label="Aegis Sentinel Mascot"
      role="img"
      className={className}
      style={{ width: `${size}px`, height: `${size}px` }}
      data-testid="aegis-canvas-mascot"
    />
  ),
}))

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.clearAllMocks()
})

describe('OnboardingView Clean Flow', () => {
  it('renders welcome dialog, ZAVORTH title, clean mascot and curated provider list', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Verify main header and ZAVORTH title
    expect(screen.getByText('ZAVORTH')).toBeDefined()
    expect(screen.getByText(/connect your model|conecte seu modelo/i)).toBeDefined()

    // Verify real Aegis Dynamic Island 3D canvas mascot is rendered
    const mascot = screen.getByRole('img', { name: 'Aegis Sentinel Mascot' })
    expect(mascot).toBeDefined()
    expect(mascot.tagName.toLowerCase()).toBe('canvas')

    // Curated providers
    expect(screen.getAllByText('Ollama').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Anthropic Claude').length).toBeGreaterThan(0)
    expect(screen.getAllByText('OpenAI GPT').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Google Gemini').length).toBeGreaterThan(0)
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

  it('allows selecting a provider, saving connection, and launching workspace', async () => {
    expect(readKey(ONBOARDING_COMPLETED_KEY)).toBeNull()

    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Click on Ollama row
    const ollamaBtn = screen.getByTestId('onboarding-continue-btn')
    fireEvent.click(ollamaBtn)

    // In configuring state: click "Salvar e conectar"
    const saveBtn = screen.getByRole('button', { name: /salvar.*conectar|save.*connect/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(mockSetMainModelAssignment).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'ollama' })
      )
    })

    // In ready state: click "Começar" / "Begin"
    const launchBtn = await screen.findByTestId('onboarding-launch-btn')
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

    expect(screen.getAllByText('Mistral AI').length).toBeGreaterThan(0)
    expect(screen.getAllByText('xAI Grok').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Perplexity AI').length).toBeGreaterThan(0)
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
    expect(screen.getAllByText('Anthropic Claude').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /salvar.*conectar|save.*connect/i })).toBeDefined()

    // Press Escape to return to picker
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getAllByText('Ollama').length).toBeGreaterThan(0)
  })

  it('supports category filtering across Nuvem, Local, Silício, and Hub', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Expand full directory
    const otherBtn = screen.getByRole('button', { name: /ver todos os provedores/i })
    fireEvent.click(otherBtn)

    // Click "Nuvem" tab
    const nuvemTab = screen.getByRole('button', { name: 'Nuvem' })
    fireEvent.click(nuvemTab)
    expect(screen.getAllByText('OpenAI GPT').length).toBeGreaterThan(0)
    expect(screen.queryByText('Groq Cloud')).toBeNull() // Groq is silicon

    // Click "Silício" tab
    const siliconTab = screen.getByRole('button', { name: 'Silício' })
    fireEvent.click(siliconTab)
    expect(screen.getAllByText('Groq Cloud').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Cerebras Inference').length).toBeGreaterThan(0)
    expect(screen.queryByText('OpenAI GPT')).toBeNull()

    // Click "Hub" tab
    const hubTab = screen.getByRole('button', { name: 'Hub' })
    fireEvent.click(hubTab)
    expect(screen.getAllByText('OpenRouter').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Together AI').length).toBeGreaterThan(0)
    expect(screen.queryByText('Groq Cloud')).toBeNull()

    // Click "Local" tab
    const localTab = screen.getByRole('button', { name: 'Local' })
    fireEvent.click(localTab)
    expect(screen.getAllByText('Ollama').length).toBeGreaterThan(0)
    expect(screen.getAllByText('LM Studio').length).toBeGreaterThan(0)
    expect(screen.getAllByText('vLLM Engine').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Servidor OpenAI Compatível / Custom').length).toBeGreaterThan(0)
  })

  it('filters providers by search query', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Expand catalog
    const otherBtn = screen.getByRole('button', { name: /ver todos os provedores/i })
    fireEvent.click(otherBtn)

    const searchInput = screen.getByPlaceholderText(/buscar provedor/i)
    fireEvent.change(searchInput, { target: { value: 'Mistral' } })

    expect(screen.getAllByText('Mistral AI').length).toBeGreaterThan(0)
    expect(screen.queryByText('OpenAI GPT')).toBeNull()
  })

  it('configures and saves custom OpenAI-compatible endpoint with full parameters', async () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Expand catalog
    const otherBtn = screen.getByRole('button', { name: /ver todos os provedores/i })
    fireEvent.click(otherBtn)

    // Select custom provider
    const customRow = screen.getAllByText('Servidor OpenAI Compatível / Custom')[0]
    fireEvent.click(customRow)

    // Fill in custom endpoint details
    const nameInput = screen.getByPlaceholderText(/LM Studio, vLLM/i)
    fireEvent.change(nameInput, { target: { value: 'Meu vLLM Servidor' } })

    const urlInput = screen.getByPlaceholderText(/http:\/\/localhost:8000\/v1/i)
    fireEvent.change(urlInput, { target: { value: 'http://192.168.1.100:8000/v1' } })

    const modelInput = screen.getByPlaceholderText(/llama-3.3-70b-instruct/i)
    fireEvent.change(modelInput, { target: { value: 'meta-llama/Llama-3.3-70B-Instruct' } })

    const tokenInput = screen.getByPlaceholderText(/sk-\.\.\. ou token/i)
    fireEvent.change(tokenInput, { target: { value: 'custom-bearer-secret' } })

    // Save connection
    const saveBtn = screen.getByRole('button', { name: /salvar e conectar/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      // Verify canonical saveCustomEndpoint called
      expect(mockSaveCustomEndpoint).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Meu vLLM Servidor',
          base_url: 'http://192.168.1.100:8000/v1',
          model: 'meta-llama/Llama-3.3-70B-Instruct',
          api_key: 'custom-bearer-secret'
        })
      )
    })

    // Verify setMainModelAssignment called
    expect(mockSetMainModelAssignment).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'custom',
        model: 'meta-llama/Llama-3.3-70B-Instruct',
        base_url: 'http://192.168.1.100:8000/v1',
        api_key: 'custom-bearer-secret'
      })
    )

    expect(readKey('zavorth.provider.active')).toBe('custom')
    expect(readKey('zavorth.model.active')).toBe('meta-llama/Llama-3.3-70B-Instruct')
    expect(readKey('zavorth.endpoint.active')).toBe('http://192.168.1.100:8000/v1')
  })

  it('configures cloud provider, saves API key and provides console access link', async () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingView />
      </MemoryRouter>
    )

    // Select Anthropic Claude
    const claudeBtn = screen.getAllByText('Anthropic Claude')[0]
    fireEvent.click(claudeBtn)

    // Verify console button is present and clickable
    const consoleBtn = screen.getByRole('button', { name: /obter chave no console/i })
    fireEvent.click(consoleBtn)
    expect(mockOpenExternalLink).toHaveBeenCalledWith('https://console.anthropic.com/settings/keys')

    // Paste API key
    const apiKeyInput = screen.getByPlaceholderText(/cole seu anthropic_api_key/i)
    fireEvent.change(apiKeyInput, { target: { value: 'sk-ant-test-key-12345' } })

    // Click save
    const saveBtn = screen.getByRole('button', { name: /salvar e conectar/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(mockSetEnvVar).toHaveBeenCalledWith('ANTHROPIC_API_KEY', 'sk-ant-test-key-12345')
    })

    expect(mockSetMainModelAssignment).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'anthropic'
      })
    )
    expect(readKey('zavorth.credentials.anthropic')).toBe('sk-ant-test-key-12345')
  })
})
