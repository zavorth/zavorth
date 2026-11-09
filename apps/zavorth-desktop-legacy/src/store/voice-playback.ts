import { atom, type WritableAtom } from 'nanostores'

export type VoicePlaybackSource = 'read-aloud' | 'voice-conversation'
export type VoicePlaybackStatus = 'idle' | 'preparing' | 'speaking'

export interface VoicePlaybackState {
  readonly audioElement: HTMLAudioElement | null
  readonly messageId: string | null
  readonly sequence: number
  readonly source: VoicePlaybackSource | null
  readonly status: VoicePlaybackStatus
}

export class VoicePlaybackStateCoordinator {
  private readonly storeAtom: WritableAtom<VoicePlaybackState>

  constructor(storeAtom: WritableAtom<VoicePlaybackState>) {
    this.storeAtom = storeAtom
  }

  public updateState(newState: VoicePlaybackState): void {
    this.storeAtom.set(newState)
  }
}

export const $voicePlayback = atom<VoicePlaybackState>({
  audioElement: null,
  messageId: null,
  sequence: 0,
  source: null,
  status: 'idle'
})

const defaultVoiceCoordinator = new VoicePlaybackStateCoordinator($voicePlayback)

export function setVoicePlaybackState(next: VoicePlaybackState): void {
  defaultVoiceCoordinator.updateState(next)
}
