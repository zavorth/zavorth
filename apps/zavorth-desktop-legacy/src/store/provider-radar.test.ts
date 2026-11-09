import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  $providerLatencyMetrics,
  $radarFilter,
  $filteredRadarMetrics,
  $radarOptimalCount,
  $radarAverageLatencyMs,
  probeAllProviders,
  probeProvider,
  loadRadarSnapshots
} from './provider-radar'

describe('provider-radar store', () => {
  beforeEach(() => {
    $providerLatencyMetrics.set([])
    $radarFilter.set('all')
    vi.restoreAllMocks()
  })

  it('filters metrics by status correctly', () => {
    $providerLatencyMetrics.set([
      {
        providerId: 'openai',
        providerName: 'OpenAI',
        endpointUrl: 'https://api.openai.com',
        latencyMs: 120,
        estimatedTtftMs: 162,
        status: 'optimal',
        lastProbedAt: new Date().toISOString()
      },
      {
        providerId: 'anthropic',
        providerName: 'Anthropic',
        endpointUrl: 'https://api.anthropic.com',
        latencyMs: 340,
        estimatedTtftMs: 459,
        status: 'moderate',
        lastProbedAt: new Date().toISOString()
      },
      {
        providerId: 'ollama',
        providerName: 'Ollama',
        endpointUrl: 'http://127.0.0.1:11434',
        latencyMs: -1,
        estimatedTtftMs: -1,
        status: 'offline',
        lastProbedAt: new Date().toISOString()
      }
    ])

    expect($filteredRadarMetrics.get()).toHaveLength(3)
    expect($radarOptimalCount.get()).toBe(1)
    expect($radarAverageLatencyMs.get()).toBe(230) // (120 + 340) / 2

    $radarFilter.set('optimal')
    expect($filteredRadarMetrics.get()).toHaveLength(1)
    expect($filteredRadarMetrics.get()[0].providerId).toBe('openai')

    $radarFilter.set('offline')
    expect($filteredRadarMetrics.get()).toHaveLength(1)
    expect($filteredRadarMetrics.get()[0].providerId).toBe('ollama')
  })

  it('probes a provider via zavorthDesktop bridge', async () => {
    const fakeBridge = {
      radar: {
        probeProvider: vi.fn().mockResolvedValue({
          ok: true,
          metric: {
            providerId: 'groq',
            providerName: 'Groq',
            endpointUrl: 'https://api.groq.com',
            latencyMs: 85,
            estimatedTtftMs: 114,
            status: 'optimal',
            lastProbedAt: new Date().toISOString()
          }
        })
      }
    }
    vi.stubGlobal('window', { zavorthDesktop: fakeBridge })

    const res = await probeProvider('groq')
    expect(res).toBeDefined()
    expect(res?.latencyMs).toBe(85)
    expect($providerLatencyMetrics.get()).toHaveLength(1)
    expect($providerLatencyMetrics.get()[0].providerId).toBe('groq')
  })
})
