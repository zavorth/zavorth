import { useCallback, useRef } from 'react'

const playedAnimationIdentifiers = new Set<string>()
const playedIdentifierSequence: string[] = []
const MAX_CACHED_ANIMATION_KEYS = 2048

function isAnimationAlreadyPlayed(key: string): boolean {
  return playedAnimationIdentifiers.has(key)
}

function markAnimationAsPlayed(key: string): void {
  if (playedAnimationIdentifiers.has(key)) {
    return
  }

  playedAnimationIdentifiers.add(key)
  playedIdentifierSequence.push(key)

  if (playedIdentifierSequence.length > MAX_CACHED_ANIMATION_KEYS) {
    const oldestKey = playedIdentifierSequence.shift()
    if (oldestKey) {
      playedAnimationIdentifiers.delete(oldestKey)
    }
  }
}

function runAfterDomCommit(callback: () => void): void {
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(callback)
    return
  }

  void Promise.resolve().then(callback)
}

export function useEnterAnimation(enabled: boolean, animationKey?: string): (node: HTMLElement | null) => void {
  const isEnabledRef = useRef(enabled)
  const currentKeyRef = useRef(animationKey)

  isEnabledRef.current = enabled
  currentKeyRef.current = animationKey

  return useCallback((element: HTMLElement | null) => {
    if (!element || !isEnabledRef.current || typeof window === 'undefined') {
      return
    }

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return
    }

    const targetKey = currentKeyRef.current

    if (targetKey && isAnimationAlreadyPlayed(targetKey)) {
      return
    }

    element.animate(
      [
        { opacity: 0, transform: 'translateY(0.375rem)' },
        { transform: 'translateY(0)' }
      ],
      { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' }
    )

    if (targetKey) {
      runAfterDomCommit(() => {
        if (element.isConnected) {
          markAnimationAsPlayed(targetKey)
        }
      })
    }
  }, [])
}
