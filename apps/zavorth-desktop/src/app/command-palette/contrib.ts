import { useContributions } from '@/contrib/react/use-contributions'
import type { IconComponent } from '@/lib/icons'

export const PALETTE_AREA = 'palette'

export interface PaletteContribution {
  id: string
  label: string
  action?: string
  icon?: IconComponent
  keywords?: string[]
  run: () => void
  detail?: () => string
  detailVariant?: 'muted' | 'state'
  keepOpen?: boolean
}

export function usePaletteContributions(): Array<PaletteContribution & { key: string }> {
  return useContributions(PALETTE_AREA)
    .map(c => ({
      key: `${c.source ?? 'core'}:${c.id}`,
      ...(c.data as PaletteContribution)
    }))
    .filter(item => Boolean(item.label && item.run))
}

export function paletteToggle(
  spec: Omit<PaletteContribution, 'detail' | 'detailVariant' | 'keepOpen' | 'run'> & {
    get: () => boolean
    set: (enabled: boolean) => void
  }
) {
  const { get, keywords = [], set, ...rest } = spec

  const data: PaletteContribution = {
    ...rest,
    detail: () => (get() ? 'on' : 'off'),
    detailVariant: 'state',
    keepOpen: true,
    keywords: [...keywords, 'on', 'off', 'enable', 'disable'],
    run: () => set(!get())
  }

  return { id: data.id, area: PALETTE_AREA, data }
}
