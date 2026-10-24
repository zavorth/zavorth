import type { NamingKit } from './naming'
import type { PreviewActBinding, PreviewElement, PreviewElementChange } from './types'

export interface IdentityKit {
  affinity(was: PreviewActBinding, now: PreviewActBinding): number
  alike(a: string, b: string): boolean
  coin(coined: Record<string, number>, role: string, name: string): string
  shifted(was: PreviewActBinding, entry: PreviewElement): null | PreviewElementChange
}

export function identityKit(naming: NamingKit): IdentityKit {
  const shifted = (was: PreviewActBinding, entry: PreviewElement): null | PreviewElementChange => {
    const isCurrentlyDisabled = Boolean(entry.disabled)
    const normalizedValue = entry.value || ''

    if (was.label === entry.label && was.value === normalizedValue && was.off === isCurrentlyDisabled) {
      return null
    }

    const changeDelta: PreviewElementChange = { ref: was.ref }

    if (was.label !== entry.label) {
      changeDelta.label = entry.label
    }

    if (was.value !== normalizedValue) {
      changeDelta.value = normalizedValue
    }

    if (was.off !== isCurrentlyDisabled) {
      changeDelta.disabled = isCurrentlyDisabled
    }

    return changeDelta
  }

  const alike = (strA: string, strB: string): boolean => {
    if (!strA || !strB) {
      return false
    }

    const wordsA = strA.toLowerCase().split(/\s+/).filter(Boolean)
    const wordsB = strB.toLowerCase().split(/\s+/).filter(Boolean)
    const intersectionCount = wordsA.filter(word => wordsB.indexOf(word) !== -1).length
    const unionCount = wordsA.length + wordsB.filter(word => wordsA.indexOf(word) === -1).length

    return unionCount > 0 && intersectionCount / unionCount >= 0.5
  }

  const affinity = (was: PreviewActBinding, now: PreviewActBinding): number => {
    if (was.role !== now.role) {
      return 0
    }

    if (was.stable && now.stable) {
      return was.stable === now.stable ? 1 : 0
    }

    let matchScore = 0

    if (was.name && was.name === now.name) {
      matchScore += 0.6
    } else if (alike(was.name, now.name)) {
      matchScore += 0.4
    }

    if (was.path && was.path === now.path) {
      matchScore += 0.3
    }

    return matchScore
  }

  const coin = (coinedHistory: Record<string, number>, role: string, name: string): string => {
    const slugifiedName = naming.slug(name)
    const handleStem = naming.stemOf(role) + (slugifiedName ? '-' + slugifiedName : '')
    const collisionIndex = coinedHistory[handleStem] || 0

    coinedHistory[handleStem] = collisionIndex + 1

    return collisionIndex ? handleStem + '-' + collisionIndex : handleStem
  }

  return { affinity, alike, coin, shifted }
}
