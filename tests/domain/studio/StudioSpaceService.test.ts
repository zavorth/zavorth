import type { StudioSpace, StudioSpaceMember } from '../../../src/domain/studio/contracts/StudioContracts.js';
import type { StudioSpacePageQuery, StudioSpaceRepository } from '../../../src/domain/studio/application/StudioSpaceRepository.js';
import { StudioSpaceService } from '../../../src/domain/studio/application/StudioSpaceService.js';

const owner = { kind: 'user' as const, actorId: 'user-owner' };
const member = { kind: 'user' as const, actorId: 'user-member' };

function createRepository() {
  const spaces = new Map<string, StudioSpace>();
  const members = new Map<string, Map<string, StudioSpaceMember>>();
  const defaultByOwner = new Map<string, string>();
  let sequence = 0;

  const repository: StudioSpaceRepository = {
    async get(spaceId) { return spaces.get(spaceId) ?? null; },
    async getRole(spaceId, actorId) {
      const space = spaces.get(spaceId);
      if (!space) return null;
      if (space.owner.actorId === actorId) return 'owner';
      return members.get(spaceId)?.get(actorId)?.role ?? null;
    },
    async list(query: StudioSpacePageQuery) {
      const visible = [...spaces.values()].filter((space) => {
        if (space.owner.actorId === query.actorId) return true;
        return members.get(space.id)?.has(query.actorId) ?? false;
      });
      return { items: visible, nextCursor: null };
    },
    async getDefaultForOwner(actor) {
      const existing = defaultByOwner.get(actor.actorId);
      if (existing) {
        const space = spaces.get(existing);
        if (!space) throw new Error('Default Space was not found.');
        return space;
      }
      sequence += 1;
      const space: StudioSpace = {
        id: `space:default-${sequence}`,
        name: 'My Studio',
        owner: actor,
        createdAt: '2026-10-24T10:00:00.000Z',
        updatedAt: '2026-10-24T10:00:00.000Z',
        isDefault: true,
        currentRole: 'owner',
        memberCount: 1,
      };
      spaces.set(space.id, space);
      defaultByOwner.set(actor.actorId, space.id);
      return space;
    },
    async create(space) { spaces.set(space.id, space); },
    async rename(spaceId, name, updatedAt) {
      const space = spaces.get(spaceId);
      if (!space) return null;
      const updated = { ...space, name, updatedAt };
      spaces.set(spaceId, updated);
      return updated;
    },
    async listMembers(spaceId) { return [...(members.get(spaceId)?.values() ?? [])]; },
    async addMember(spaceId, actorId, role, addedBy, addedAt) {
      const spaceMembers = members.get(spaceId) ?? new Map<string, StudioSpaceMember>();
      spaceMembers.set(actorId, { actorId, role, addedBy, addedAt });
      members.set(spaceId, spaceMembers);
    },
    async removeMember(spaceId, actorId) {
      const spaceMembers = members.get(spaceId);
      if (!spaceMembers?.delete(actorId)) return false;
      return true;
    },
  };

  return { repository, spaces, members };
}

describe('StudioSpaceService', () => {
  it('creates a named Space owned by the requesting actor', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository, () => 'space:generated', () => new Date('2026-10-24T10:00:00.000Z'));

    const space = await service.create(owner, '  Brand work  ');

    expect(space).toMatchObject({
      id: 'space:generated',
      name: 'Brand work',
      owner,
      isDefault: false,
      currentRole: 'owner',
    });
  });

  it('rejects an empty or oversized Space name', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);

    await expect(service.create(owner, '   ')).rejects.toThrow('between 1 and 200 characters');
    await expect(service.create(owner, 'x'.repeat(201))).rejects.toThrow('between 1 and 200 characters');
  });

  it('enforces the role hierarchy for Space access', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);
    const space = await service.create(owner, 'Hierarchy');
    await service.addMember(owner, space.id, member.actorId, 'viewer');

    await expect(service.requireRole(space.id, member.actorId, 'viewer')).resolves.toBe('viewer');
    await expect(service.requireRole(space.id, member.actorId, 'commenter')).rejects.toThrow('lacks permission');
    await expect(service.requireRole(space.id, member.actorId, 'editor')).rejects.toThrow('lacks permission');
    await expect(service.requireRole(space.id, 'user-stranger', 'viewer')).rejects.toThrow('lacks permission');
    await expect(service.requireRole(space.id, owner.actorId, 'owner')).resolves.toBe('owner');
  });

  it('upgrades a member role and revokes access when the member is removed', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);
    const space = await service.create(owner, 'Membership');

    await service.addMember(owner, space.id, member.actorId, 'commenter');
    await service.addMember(owner, space.id, member.actorId, 'editor');
    await expect(service.requireRole(space.id, member.actorId, 'editor')).resolves.toBe('editor');
    await expect(service.listMembers(owner, space.id)).resolves.toMatchObject([
      { actorId: member.actorId, role: 'editor' },
    ]);

    await expect(service.removeMember(owner, space.id, member.actorId)).resolves.toBe(true);
    await expect(service.requireRole(space.id, member.actorId, 'viewer')).rejects.toThrow('lacks permission');
    await expect(service.removeMember(owner, space.id, member.actorId)).resolves.toBe(false);
  });

  it('reserves Space management for the owner', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);
    const space = await service.create(owner, 'Owner only');
    await service.addMember(owner, space.id, member.actorId, 'editor');

    await expect(service.rename(member, space.id, 'Renamed by member')).rejects.toThrow('lacks permission');
    await expect(service.listMembers(member, space.id)).rejects.toThrow('lacks permission');
    await expect(service.addMember(member, space.id, 'user-third', 'viewer')).rejects.toThrow('lacks permission');
    await expect(service.removeMember(member, space.id, owner.actorId)).rejects.toThrow('lacks permission');

    await expect(service.rename(owner, space.id, 'Renamed by owner')).resolves.toMatchObject({ name: 'Renamed by owner' });
  });

  it('refuses to add or remove the Space owner as a regular member', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);
    const space = await service.create(owner, 'Self management');

    await expect(service.addMember(owner, space.id, owner.actorId, 'editor')).rejects.toThrow('cannot be added as a member');
    await expect(service.removeMember(owner, space.id, owner.actorId)).rejects.toThrow('cannot remove their own ownership');
  });

  it('validates the member account id before persisting it', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);
    const space = await service.create(owner, 'Validated members');

    await expect(service.addMember(owner, space.id, '   ', 'viewer')).rejects.toThrow();
    await expect(service.addMember(owner, space.id, 'x'.repeat(200), 'viewer')).rejects.toThrow();
  });

  it('returns the personal default Space for an owner', async () => {
    const { repository } = createRepository();
    const service = new StudioSpaceService(repository);

    const space = await service.ensureDefault(owner);

    expect(space).toMatchObject({ isDefault: true, currentRole: 'owner', owner });
    await expect(service.ensureDefault(owner)).resolves.toMatchObject({ id: space.id });
  });
});
