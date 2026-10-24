import { useStore } from '@nanostores/react'

import { $backdrop } from '@/store/backdrop'

const resolveAssetUrl = (relativePath: string): string =>
  `${import.meta.env.BASE_URL}${relativePath.replace(/^\/+/, '')}`

export function Backdrop() {
  const isBackdropActive = useStore($backdrop)

  if (!isBackdropActive) {
    return null
  }

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-2 opacity-[0.025] mix-blend-difference">
      <img
        alt=""
        className="h-[160dvh] w-auto min-w-dvw object-cover object-left-top [filter:invert(var(--backdrop-invert-mul,1))]"
        fetchPriority="low"
        src={resolveAssetUrl('ds-assets/filler-bg0.jpg')}
      />
    </div>
  )
}
