import type { NamingKit } from './naming'
import type { PreviewActBinding, PreviewElement, PreviewElementChange } from './types'

export interface IdentityKit {
  affinity(was: PreviewActBinding, now: PreviewActBinding): number
  alike(a: string, b: string): boolean
  coin(coined: Record<string, number>, role: string, name: string): string
  shifted(was: PreviewActBinding, entry: PreviewElement): PreviewElementChange | null
}

export function identityKit(naming: NamingKit): IdentityKit {
  const shifted = (was: PreviewActBinding, entry: PreviewElement): PreviewElementChange | null => {
    const off = Boolean(entry.disabled)
    const value = entry.value || ''

    if (was.label === entry.label && was.value === value && was.off === off) {
      return null
    }

    const diff: PreviewElementChange = { ref: was.ref }
    if (was.label !== entry.label) {
      diff.label = entry.label
    }
    if (was.value !== value) {
      diff.value = value
    }
    if (was.off !== off) {
      diff.disabled = off
    }

    return diff
  }

  const alike = (a: string, b: string): boolean => {
    if (!a || !b) {
      return false
    }

    const tokensA = a.toLowerCase().split(/\s+/).filter(Boolean)
    const tokensB = b.toLowerCase().split(/\s+/).filter(Boolean)
    const intersectionCount = tokensA.filter(token => tokensB.includes(token)).length
    const unionCount = tokensA.length + tokensB.filter(token => !tokensA.includes(token)).length

    return unionCount > 0 && intersectionCount / unionCount >= 0.5
  }

  const affinity = (was: PreviewActBinding, now: PreviewActBinding): number => {
    if (was.role !== now.role) {
      return 0
    }

    if (was.stable && now.stable) {
      return was.stable === now.stable ? 1 : 0
    }

    let confidence = 0

    if (was.name && was.name === now.name) {
      confidence += 0.6
    } else if (alike(was.name, now.name)) {
      confidence += 0.4
    }

    if (was.path && was.path === now.path) {
      confidence += 0.3
    }

    return confidence
  }

  const coin = (coined: Record<string, number>, role: string, name: string): string => {
    const slugName = naming.slug(name)
    const baseStem = naming.stemOf(role) + (slugName ? `-${slugName}` : '')
    const count = coined[baseStem] || 0

    coined[baseStem] = count + 1

    return count === 0 ? baseStem : `${baseStem}-${count}`
  }

  return {
    affinity,
    alike,
    coin,
    shifted
  }
}
