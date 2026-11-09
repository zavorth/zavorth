import type { SessionAggregate } from './models'

export interface SessionRepository {
  getById(sessionId: string): Promise<SessionAggregate | null>
  listByProfile(profileKey: string): Promise<SessionAggregate[]>
  archive(sessionId: string): Promise<void>
  delete(sessionId: string): Promise<void>
}
