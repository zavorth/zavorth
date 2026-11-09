import { atom, computed } from 'nanostores'

export type ProviderHealthStatus = 'optimal' | 'moderate' | 'slow' | 'offline'

export interface ProviderLatencyMetric {
  providerId: string
  providerName: string
  endpointUrl: string
  latencyMs: number
  estimatedTtftMs: number
  status: ProviderHealthStatus
  httpStatus?: number
  lastProbedAt: string
  error?: string
}

export const $providerLatencyMetrics = atom<ProviderLatencyMetric[]>([])
export const $isProbingRadar = atom<boolean>(false)
export const $radarFilter = atom<'all' | 'optimal' | 'moderate' | 'slow' | 'offline'>('all')

export const $filteredRadarMetrics = computed(
  [$providerLatencyMetrics, $radarFilter],
  (metrics, filter) => {
    if (filter === 'all') return metrics
    return metrics.filter(m => m.status === filter)
  }
)

export const $radarOptimalCount = computed($providerLatencyMetrics, metrics =>
  metrics.filter(m => m.status === 'optimal').length
)

export const $radarAverageLatencyMs = computed($providerLatencyMetrics, metrics => {
  const active = metrics.filter(m => m.latencyMs > 0)
  if (active.length === 0) return 0
  const sum = active.reduce((acc, m) => acc + m.latencyMs, 0)
  return Math.round(sum / active.length)
})

export async function loadRadarSnapshots(): Promise<void> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.radar?.getSnapshots) {
    return
  }

  try {
    const res = await window.zavorthDesktop.radar.getSnapshots()
    if (res.ok && Array.isArray(res.metrics)) {
      $providerLatencyMetrics.set(res.metrics)
    }
  } catch {
    // Non-fatal
  }
}

export async function probeProvider(providerId: string): Promise<ProviderLatencyMetric | null> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.radar?.probeProvider) {
    return null
  }

  try {
    const res = await window.zavorthDesktop.radar.probeProvider({ providerId })
    if (res.ok && res.metric) {
      const current = $providerLatencyMetrics.get()
      const index = current.findIndex(m => m.providerId.toLowerCase() === providerId.toLowerCase())
      if (index >= 0) {
        const updated = [...current]
        updated[index] = res.metric
        $providerLatencyMetrics.set(updated)
      } else {
        $providerLatencyMetrics.set([...current, res.metric])
      }
      return res.metric
    }
  } catch {
    // Non-fatal
  }
  return null
}

export async function probeAllProviders(providerIds?: string[]): Promise<void> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.radar?.probeAll) {
    return
  }

  $isProbingRadar.set(true)
  try {
    const res = await window.zavorthDesktop.radar.probeAll({ providerIds })
    if (res.ok && Array.isArray(res.metrics)) {
      $providerLatencyMetrics.set(res.metrics)
    }
  } catch {
    // Non-fatal
  } finally {
    $isProbingRadar.set(false)
  }
}
