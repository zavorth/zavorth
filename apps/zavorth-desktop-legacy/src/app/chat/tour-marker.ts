import { useSessionView } from '@/app/chat/session-view'

export function useTourMarker(name: string): string | undefined {
  return useSessionView().kind === 'primary' ? name : undefined
}
