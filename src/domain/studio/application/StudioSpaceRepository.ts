import type { StudioActor, StudioSpace, StudioSpaceMember, StudioSpaceMemberRole } from '../contracts/StudioContracts.js';

export interface StudioSpacePageQuery {
  readonly actorId: string;
  readonly cursor: string | null;
  readonly limit: number;
}

export interface StudioSpaceRepository {
  get(spaceId: string): Promise<StudioSpace | null>;
  getRole(spaceId: string, actorId: string): Promise<'owner' | StudioSpaceMemberRole | null>;
  list(query: StudioSpacePageQuery): Promise<{ items: StudioSpace[]; nextCursor: string | null }>;
  getDefaultForOwner(owner: StudioActor): Promise<StudioSpace>;
  create(space: StudioSpace): Promise<void>;
  rename(spaceId: string, name: string, updatedAt: string): Promise<StudioSpace | null>;
  listMembers(spaceId: string): Promise<StudioSpaceMember[]>;
  addMember(spaceId: string, actorId: string, role: StudioSpaceMemberRole, addedBy: StudioActor, addedAt: string): Promise<void>;
  removeMember(spaceId: string, actorId: string): Promise<boolean>;
}
