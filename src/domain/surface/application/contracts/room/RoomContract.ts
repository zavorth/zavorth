/**
 * Room Contract (PLANO-N Phase 3 & 4 / Frente 2).
 * Canonical domain schema for collaborative artifact rooms.
 *
 * M9 Rule: Located strictly in domain surface application contracts.
 * Strictly typed (Zero any), English-First, and Linear-grade resilience.
 */

import { z } from 'zod';

export const RoomMemberRoleSchema = z.enum(['owner', 'operator', 'guest']);
export type RoomMemberRole = z.infer<typeof RoomMemberRoleSchema>;

export const RoomPermissionActionSchema = z.enum(['read', 'suggest', 'write', 'execute']);
export type RoomPermissionAction = z.infer<typeof RoomPermissionActionSchema>;

export const RoomMemberSchema = z.object({
  actorId: z.string().min(1),
  displayName: z.string().min(1),
  role: RoomMemberRoleSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  joinedAt: z.string().datetime(),
  lastSeenAt: z.string().datetime(),
});
export type RoomMember = z.infer<typeof RoomMemberSchema>;

export const RoomAdmissionPolicySchema = z.enum(['invite_only', 'open_local', 'authenticated_only']);
export type RoomAdmissionPolicy = z.infer<typeof RoomAdmissionPolicySchema>;

export const RoomPolicySchema = z.object({
  admission: RoomAdmissionPolicySchema.default('authenticated_only'),
  defaultRole: RoomMemberRoleSchema.default('guest'),
  allowAgentAutonomousJoin: z.boolean().default(true),
  idleTimeoutMinutes: z.number().int().min(1).max(1440).default(60),
});
export type RoomPolicy = z.infer<typeof RoomPolicySchema>;

export const RoomContractSchema = z.object({
  roomId: z.string().regex(/^room_[a-zA-Z0-9_-]+$/),
  tenantId: z.string().min(1).default('local'),
  artifactIds: z.array(z.string().regex(/^art_[a-zA-Z0-9_-]+$/)).min(1),
  title: z.string().min(1),
  members: z.array(RoomMemberSchema),
  policy: RoomPolicySchema,
  activeAttemptId: z.string().min(1).optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type RoomContract = z.infer<typeof RoomContractSchema>;

/**
 * Standard operator color palette used for deterministic user cursor allocation.
 */
export const DEFAULT_ROOM_OPERATOR_COLORS = [
  '#38bdf8', // sky
  '#f16a21', // amber/orange
  '#a78bfa', // purple
  '#22c55e', // green
  '#fb7185', // rose
  '#eab308', // yellow
] as const;

export function deriveDeterministicRoomColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % DEFAULT_ROOM_OPERATOR_COLORS.length;
  return DEFAULT_ROOM_OPERATOR_COLORS[index] || '#38bdf8';
}

/**
 * Validates whether a room member with a given role has permission to execute an action.
 */
export function canMemberPerformAction(
  memberRole: RoomMemberRole,
  action: RoomPermissionAction,
): boolean {
  switch (memberRole) {
    case 'owner':
      return true;
    case 'operator':
      return action === 'read' || action === 'suggest' || action === 'write';
    case 'guest':
      return action === 'read';
    default:
      return false;
  }
}

/**
 * Creates a default local-first Room descriptor for a canvas session.
 */
export function createDefaultLocalRoom(params: {
  roomId: string;
  artifactId: string;
  title: string;
  ownerActorId: string;
  ownerDisplayName?: string;
  tenantId?: string;
}): RoomContract {
  const now = new Date().toISOString();
  const ownerMember: RoomMember = {
    actorId: params.ownerActorId.trim(),
    displayName: (params.ownerDisplayName || 'Local Owner').trim(),
    role: 'owner',
    color: deriveDeterministicRoomColor(params.ownerActorId),
    joinedAt: now,
    lastSeenAt: now,
  };

  const candidate = {
    roomId: params.roomId.trim(),
    tenantId: (params.tenantId || 'local').trim(),
    artifactIds: [params.artifactId.trim()],
    title: params.title.trim(),
    members: [ownerMember],
    policy: {
      admission: 'authenticated_only' as const,
      defaultRole: 'guest' as const,
      allowAgentAutonomousJoin: true,
      idleTimeoutMinutes: 60,
    },
    createdAt: now,
    updatedAt: now,
  };

  return RoomContractSchema.parse(candidate);
}
