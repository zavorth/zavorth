/**
 * Zavorth WebAudio Context Engine.
 * Shared singleton AudioContext orchestrating UI synthesis, haptic clicks, and completion tones.
 */

let sharedAudioContextInstance: AudioContext | null = null

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    if (!sharedAudioContextInstance) {
      const AudioConstructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

      if (!AudioConstructor) {
        return null
      }

      sharedAudioContextInstance = new AudioConstructor()
    }

    if (sharedAudioContextInstance.state === 'suspended') {
      void sharedAudioContextInstance.resume().catch(() => undefined)
    }

    return sharedAudioContextInstance
  } catch {
    return null
  }
}
