import { randomUUID } from 'node:crypto';

import {
  StudioActorSchema,
  StudioSpaceSchema,
  type StudioActor,
  type StudioPermissionRole,
  type StudioSpace,
  type StudioSpaceMember,
  type StudioSpaceMemberRole,
} from '../contracts/StudioContracts.js';
import type { StudioSpaceRepository } from './StudioSpaceRepository.js';

const ROLE_LEVEL: Record<StudioPermissionRole, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 };

export class StudioSpaceService {
  public constructor(
    private readonly repository: StudioSpaceRepository,
    private readonly createId: () => string = () => 'space:' + randomUUID(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async ensureDefault(actor: StudioActor): Promise<StudioSpace> {
    const owner = StudioActorSchema.parse(actor);
    return this.repository.getDefaultForOwner(owner);
  }

  public async list(actorId: string, cursor: string | null = null, limit = 50) {
    return this.repository.list({ actorId, cursor, limit });
  }

  public async create(actor: StudioActor, name: string): Promise<StudioSpace> {
    const owner = StudioActorSchema.parse(actor);
    const normalizedName = normalizeName(name);
    const timestamp = this.now().toISOString();
    const space = StudioSpaceSchema.parse({
      id: this.createId(), name: normalizedName, owner,
      createdAt: timestamp, updatedAt: timestamp,
      isDefault: false, currentRole: 'owner', memberCount: 1,
    });
    await this.repository.create(space);
    return space;
  }

  public async requireRole(spaceId: string, actorId: string, required: StudioPermissionRole): Promise<StudioPermissionRole> {
    const role = await this.repository.getRole(spaceId, actorId);
    if (!role || ROLE_LEVEL[role] < ROLE_LEVEL[required]) {
      throw new Error('Studio Space was not found or the user lacks permission.');
    }
    return role;
  }

  public async requireAccessible(spaceId: string, actorId: string): Promise<StudioSpace> {
    const role = await this.repository.getRole(spaceId, actorId);
    const space = await this.repository.get(spaceId);
    if (!space || !role) throw new Error('Studio Space was not found or is not accessible to this user.');
    return StudioSpaceSchema.parse({ ...space, currentRole: role });
  }

  public async rename(actor: StudioActor, spaceId: string, name: string): Promise<StudioSpace> {
    await this.requireRole(spaceId, actor.actorId, 'owner');
    const updated = await this.repository.rename(spaceId, normalizeName(name), this.now().toISOString());
    if (!updated) throw new Error('Studio Space was not found.');
    return updated;
  }

  public async listMembers(actor: StudioActor, spaceId: string): Promise<StudioSpaceMember[]> {
    await this.requireRole(spaceId, actor.actorId, 'owner');
    return this.repository.listMembers(spaceId);
  }

  public async addMember(actor: StudioActor, spaceId: string, actorId: string, role: StudioSpaceMemberRole): Promise<void> {
    await this.requireRole(spaceId, actor.actorId, 'owner');
    const memberId = StudioActorSchema.shape.actorId.parse(actorId);
    if (memberId === actor.actorId) throw new Error('The Space owner cannot be added as a member.');
    await this.repository.addMember(spaceId, memberId, role, actor, this.now().toISOString());
  }

  public async removeMember(actor: StudioActor, spaceId: string, actorId: string): Promise<boolean> {
    await this.requireRole(spaceId, actor.actorId, 'owner');
    if (actorId === actor.actorId) throw new Error('The Space owner cannot remove their own ownership.');
    return this.repository.removeMember(spaceId, StudioActorSchema.shape.actorId.parse(actorId));
  }
}

function normalizeName(name: string): string {
  const normalized = name.trim();
  if (!normalized || normalized.length > 200) throw new Error('Studio Space name must contain between 1 and 200 characters.');
  return normalized;
}
