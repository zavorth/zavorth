let sharedAudioCtx: AudioContext | null = null

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    if (!sharedAudioCtx) {
      const AudioConstructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

      if (!AudioConstructor) {
        return null
      }

      sharedAudioCtx = new AudioConstructor()
    }

    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => undefined)
    }

    return sharedAudioCtx
  } catch {
    return null
  }
}
