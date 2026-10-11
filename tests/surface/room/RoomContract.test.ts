import {
  RoomContractSchema,
  createDefaultLocalRoom,
  canMemberPerformAction,
  deriveDeterministicRoomColor,
  type RoomContract,
} from '../../../src/domain/surface/application/contracts/room/RoomContract.js';

describe('RoomContract (PLANO-N Frente 2 / Passo 1)', () => {
  it('validates a well-formed collaborative RoomContract', () => {
    const rawRoom = {
      roomId: 'room_collab_test_01',
      tenantId: 'tenant_primary',
      artifactIds: ['art_doc_sample_01', 'art_deck_sample_02'],
      title: 'Sprint Planning Room',
      members: [
        {
          actorId: 'usr_owner_01',
          displayName: 'Lead Architect',
          role: 'owner',
          color: '#38bdf8',
          joinedAt: '2026-10-10T12:00:00.000Z',
          lastSeenAt: '2026-10-10T12:05:00.000Z',
        },
        {
          actorId: 'usr_operator_02',
          displayName: 'Product Operator',
          role: 'operator',
          color: '#22c55e',
          joinedAt: '2026-10-10T12:01:00.000Z',
          lastSeenAt: '2026-10-10T12:04:00.000Z',
        },
        {
          actorId: 'usr_guest_03',
          displayName: 'Guest Reviewer',
          role: 'guest',
          color: '#a78bfa',
          joinedAt: '2026-10-10T12:02:00.000Z',
          lastSeenAt: '2026-10-10T12:03:00.000Z',
        },
      ],
      policy: {
        admission: 'authenticated_only',
        defaultRole: 'guest',
        allowAgentAutonomousJoin: true,
        idleTimeoutMinutes: 120,
      },
      activeAttemptId: 'att_initial',
      createdAt: '2026-10-10T12:00:00.000Z',
      updatedAt: '2026-10-10T12:05:00.000Z',
    };

    const parsed = RoomContractSchema.safeParse(rawRoom);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.roomId).toBe('room_collab_test_01');
      expect(parsed.data.members).toHaveLength(3);
      expect(parsed.data.artifactIds).toContain('art_doc_sample_01');
    }
  });

  it('creates default local room with deterministic owner color', () => {
    const room = createDefaultLocalRoom({
      roomId: 'room_local_session_99',
      artifactId: 'art_local_doc_42',
      title: 'Local Interactive Canvas',
      ownerActorId: 'usr_local_dev',
      ownerDisplayName: 'Dev User',
    });

    expect(room.roomId).toBe('room_local_session_99');
    expect(room.tenantId).toBe('local');
    expect(room.artifactIds).toEqual(['art_local_doc_42']);
    expect(room.members).toHaveLength(1);
    expect(room.members[0]?.role).toBe('owner');
    expect(room.members[0]?.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(room.policy.allowAgentAutonomousJoin).toBe(true);
  });

  it('enforces deterministic permission matrix with canMemberPerformAction', () => {
    // Owner permissions
    expect(canMemberPerformAction('owner', 'read')).toBe(true);
    expect(canMemberPerformAction('owner', 'suggest')).toBe(true);
    expect(canMemberPerformAction('owner', 'write')).toBe(true);
    expect(canMemberPerformAction('owner', 'execute')).toBe(true);

    // Operator permissions
    expect(canMemberPerformAction('operator', 'read')).toBe(true);
    expect(canMemberPerformAction('operator', 'suggest')).toBe(true);
    expect(canMemberPerformAction('operator', 'write')).toBe(true);
    expect(canMemberPerformAction('operator', 'execute')).toBe(false);

    // Guest permissions
    expect(canMemberPerformAction('guest', 'read')).toBe(true);
    expect(canMemberPerformAction('guest', 'suggest')).toBe(false);
    expect(canMemberPerformAction('guest', 'write')).toBe(false);
    expect(canMemberPerformAction('guest', 'execute')).toBe(false);
  });

  it('derives stable deterministic colors from actor id seeds', () => {
    const color1 = deriveDeterministicRoomColor('user_alice');
    const color2 = deriveDeterministicRoomColor('user_alice');
    const color3 = deriveDeterministicRoomColor('user_bob');

    expect(color1).toBe(color2);
    expect(color1).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(color3).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it('rejects invalid room identifiers and malformed schemas', () => {
    const invalidRooms = [
      {
        roomId: 'invalid-prefix_123', // Missing 'room_' prefix
        tenantId: 'local',
        artifactIds: ['art_1'],
        title: 'Room',
        members: [],
        policy: { admission: 'open_local' },
      },
      {
        roomId: 'room_valid',
        tenantId: 'local',
        artifactIds: [], // Empty artifact array
        title: 'Room',
        members: [],
        policy: { admission: 'open_local' },
      },
      {
        roomId: 'room_valid',
        tenantId: 'local',
        artifactIds: ['art_1'],
        title: 'Room',
        members: [
          {
            actorId: 'usr_1',
            displayName: 'User',
            role: 'superuser', // Unknown role
            color: '#123456',
            joinedAt: '2026-10-10T00:00:00.000Z',
            lastSeenAt: '2026-10-10T00:00:00.000Z',
          },
        ],
        policy: { admission: 'open_local' },
      },
    ];

    for (const invalid of invalidRooms) {
      const parsed = RoomContractSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    }
  });
});
