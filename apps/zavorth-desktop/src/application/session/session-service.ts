import { deleteSession, setSessionArchived } from '@/zavorth'
import type { SessionRepository } from '@/domain/session'

export class DesktopSessionApplicationService implements SessionRepository {
  async getById(sessionId: string) {
    // Adapter to underlying store/zavorth client
    return null
  }

  async listByProfile(profileKey: string) {
    return []
  }

  async archive(sessionId: string): Promise<void> {
    await setSessionArchived(sessionId, true)
  }

  async delete(sessionId: string): Promise<void> {
    await deleteSession(sessionId)
  }
}

export const sessionApplicationService = new DesktopSessionApplicationService()
