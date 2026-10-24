import { useContributions } from '@/contrib/react/use-contributions'
import type { IconComponent } from '@/lib/icons'

export const PALETTE_AREA = 'palette' as const

export interface PaletteContribution {
  readonly id: string
  readonly label: string
  readonly action?: string
  readonly icon?: IconComponent
  readonly keywords?: string[]
  readonly run: () => void
  readonly detail?: () => string
  readonly detailVariant?: 'muted' | 'state'
  readonly keepOpen?: boolean
}

export function usePaletteContributions(): Array<PaletteContribution & { readonly key: string }> {
  return useContributions(PALETTE_AREA)
    .map(entry => ({
      key: `${entry.source ?? 'core'}:${entry.id}`,
      ...(entry.data as PaletteContribution)
    }))
    .filter(item => Boolean(item.label && item.run))
}

export interface PaletteToggleSpec
  extends Omit<PaletteContribution, 'detail' | 'detailVariant' | 'keepOpen' | 'run'> {
  readonly get: () => boolean
  readonly set: (enabled: boolean) => void
}

export function paletteToggle(spec: PaletteToggleSpec) {
  const { get, keywords = [], set, ...restFields } = spec

  const toggleContribution: PaletteContribution = {
    ...restFields,
    detail: () => (get() ? 'on' : 'off'),
    detailVariant: 'state',
    keepOpen: true,
    keywords: [...keywords, 'on', 'off', 'enable', 'disable'],
    run: () => set(!get())
  }

  return {
    area: PALETTE_AREA,
    data: toggleContribution,
    id: toggleContribution.id
  }
}
