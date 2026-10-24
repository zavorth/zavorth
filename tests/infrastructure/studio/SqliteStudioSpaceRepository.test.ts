import Database from 'better-sqlite3';
import { SqliteStudioSpaceRepository } from '../../../src/infrastructure/studio/SqliteStudioSpaceRepository.js';

const owner = { kind: 'user' as const, actorId: 'user-owner' };
const member = { kind: 'user' as const, actorId: 'user-member' };

function createRepository() {
  const database = new Database(':memory:');
  let sequence = 0;
  const repository = new SqliteStudioSpaceRepository({
    database,
    createId: () => `space:generated-${++sequence}`,
    now: () => new Date('2026-10-24T10:00:00.000Z'),
  });
  return { repository, database };
}

function createSpace(
  repository: SqliteStudioSpaceRepository,
  input: { id: string; name: string; ownerActorId: string; updatedAt: string },
) {
  return repository.create({
    id: input.id,
    name: input.name,
    owner: { kind: 'user', actorId: input.ownerActorId },
    createdAt: input.updatedAt,
    updatedAt: input.updatedAt,
    isDefault: false,
    currentRole: 'owner',
    memberCount: 1,
  });
}

describe('SqliteStudioSpaceRepository', () => {
  it('creates the personal default Space once per owner', async () => {
    const { repository, database } = createRepository();

    const first = await repository.getDefaultForOwner(owner);
    const second = await repository.getDefaultForOwner(owner);

    expect(first.id).toBe(second.id);
    expect(first).toMatchObject({ name: 'My Studio', isDefault: true, currentRole: 'owner' });

    const other = await repository.getDefaultForOwner(member);
    expect(other.id).not.toBe(first.id);

    database.close();
  });

  it('persists a Space and reads it back', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:persisted',
      name: 'Persisted space',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });

    await expect(repository.get('space:persisted')).resolves.toMatchObject({
      id: 'space:persisted',
      name: 'Persisted space',
      isDefault: false,
      currentRole: 'owner',
      memberCount: 1,
    });
    await expect(repository.get('space:missing')).resolves.toBeNull();

    database.close();
  });

  it('resolves the owner role, member roles and unknown actors', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:roles',
      name: 'Role space',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });

    await expect(repository.getRole('space:roles', owner.actorId)).resolves.toBe('owner');
    await expect(repository.getRole('space:roles', member.actorId)).resolves.toBeNull();

    await repository.addMember('space:roles', member.actorId, 'commenter', owner, '2026-10-24T10:05:00.000Z');
    await expect(repository.getRole('space:roles', member.actorId)).resolves.toBe('commenter');

    await repository.addMember('space:roles', member.actorId, 'editor', owner, '2026-10-24T10:06:00.000Z');
    await expect(repository.getRole('space:roles', member.actorId)).resolves.toBe('editor');

    await expect(repository.getRole('space:missing', owner.actorId)).resolves.toBeNull();

    database.close();
  });

  it('lists members and counts the owner alongside them', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:members',
      name: 'Member space',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });
    await repository.addMember('space:members', member.actorId, 'viewer', owner, '2026-10-24T10:05:00.000Z');

    await expect(repository.listMembers('space:members')).resolves.toMatchObject([
      { actorId: member.actorId, role: 'viewer', addedBy: owner },
    ]);
    await expect(repository.get('space:members')).resolves.toMatchObject({ memberCount: 2 });

    database.close();
  });

  it('removes a member once and reports whether anything changed', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:removal',
      name: 'Removal space',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });
    await repository.addMember('space:removal', member.actorId, 'editor', owner, '2026-10-24T10:05:00.000Z');

    await expect(repository.removeMember('space:removal', member.actorId)).resolves.toBe(true);
    await expect(repository.removeMember('space:removal', member.actorId)).resolves.toBe(false);
    await expect(repository.getRole('space:removal', member.actorId)).resolves.toBeNull();

    database.close();
  });

  it('lists only the Spaces an actor owns or collaborates on', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:owned',
      name: 'Owned space',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });
    await createSpace(repository, {
      id: 'space:shared',
      name: 'Shared space',
      ownerActorId: 'user-other',
      updatedAt: '2026-10-24T09:00:00.000Z',
    });
    await createSpace(repository, {
      id: 'space:private',
      name: 'Private space',
      ownerActorId: 'user-other',
      updatedAt: '2026-10-24T08:00:00.000Z',
    });
    await repository.addMember('space:shared', owner.actorId, 'viewer', { kind: 'user', actorId: 'user-other' }, '2026-10-24T09:05:00.000Z');

    const page = await repository.list({ actorId: owner.actorId, cursor: null, limit: 50 });

    expect(page.items.map((space) => space.id)).toEqual(['space:owned', 'space:shared']);
    expect(page.items[1]?.currentRole).toBe('viewer');
    expect(page.nextCursor).toBeNull();

    database.close();
  });

  it('paginates Spaces with a stable cursor', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:page-a',
      name: 'Page A',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });
    await createSpace(repository, {
      id: 'space:page-b',
      name: 'Page B',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T09:00:00.000Z',
    });
    await createSpace(repository, {
      id: 'space:page-c',
      name: 'Page C',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T08:00:00.000Z',
    });

    const firstPage = await repository.list({ actorId: owner.actorId, cursor: null, limit: 2 });
    expect(firstPage.items.map((space) => space.id)).toEqual(['space:page-a', 'space:page-b']);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await repository.list({ actorId: owner.actorId, cursor: firstPage.nextCursor, limit: 2 });
    expect(secondPage.items.map((space) => space.id)).toEqual(['space:page-c']);
    expect(secondPage.nextCursor).toBeNull();

    database.close();
  });

  it('renames a Space and reports a missing Space', async () => {
    const { repository, database } = createRepository();
    await createSpace(repository, {
      id: 'space:rename',
      name: 'Before',
      ownerActorId: owner.actorId,
      updatedAt: '2026-10-24T10:00:00.000Z',
    });

    await expect(repository.rename('space:rename', 'After', '2026-10-24T11:00:00.000Z')).resolves.toMatchObject({
      id: 'space:rename',
      name: 'After',
      updatedAt: '2026-10-24T11:00:00.000Z',
    });
    await expect(repository.rename('space:missing', 'After', '2026-10-24T11:00:00.000Z')).resolves.toBeNull();

    database.close();
  });

  it('rejects a member row for a Space that does not exist', async () => {
    const { repository, database } = createRepository();

    await expect(
      repository.addMember('space:absent', member.actorId, 'viewer', owner, '2026-10-24T10:05:00.000Z'),
    ).rejects.toThrow('Studio Space "space:absent" was not found.');
    await expect(repository.listMembers('space:absent')).resolves.toEqual([]);

    database.close();
  });
});
