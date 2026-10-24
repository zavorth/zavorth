import { atom } from 'nanostores'
import { fetchVoiceLiveStatus, type VoiceLiveStatus } from '@/lib/voice-live'
import { activeGateway } from '@/store/gateway'

export const $voiceLiveStatus = atom<null | VoiceLiveStatus>(null)

let ongoingStatusFetch: null | Promise<null | VoiceLiveStatus> = null

export async function refreshVoiceLiveStatus(): Promise<null | VoiceLiveStatus> {
  if (ongoingStatusFetch) {
    return ongoingStatusFetch
  }

  ongoingStatusFetch = fetchVoiceLiveStatus()
    .then(status => {
      $voiceLiveStatus.set(status)
      return status
    })
    .finally(() => {
      ongoingStatusFetch = null
    })

  return ongoingStatusFetch
}

export function selectedVoiceChatMode(
  statusSnapshot: null | VoiceLiveStatus = $voiceLiveStatus.get()
): 'chained' | 'gpt-live' {
  return statusSnapshot?.mode === 'gpt-live' ? 'gpt-live' : 'chained'
}

export async function setVoiceChatMode(
  targetMode: 'chained' | 'gpt-live'
): Promise<null | VoiceLiveStatus> {
  const currentGateway = activeGateway()

  if (!currentGateway) {
    throw new Error('gateway not connected')
  }

  await currentGateway.request('config.set', { key: 'voice.voice_chat_mode', value: targetMode })
  return refreshVoiceLiveStatus()
}
