import type { AgentProfileAggregate, AgentSkill } from './models'

export interface AgentProfileRepository {
  listProfiles(): Promise<AgentProfileAggregate[]>
  getProfile(key: string): Promise<AgentProfileAggregate | null>
  listSkills(profileKey?: string): Promise<AgentSkill[]>
  saveProfile(profile: AgentProfileAggregate): Promise<void>
  deleteProfile(key: string): Promise<void>
}
