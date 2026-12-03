import { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  gatewayGroupsStore,
  gatewaySessionsStore,
  botsStore,
} from '@/core/gateway/GatewayStores';
import { resolveRoomMembers, type RoomMember } from './roomMembers';

export interface UseRoomMembersResult {
  readonly members: readonly RoomMember[];
  readonly bySessionId: ReadonlyMap<string, RoomMember>;
}

export function useRoomMembers(roomId: string | null | undefined): UseRoomMembersResult {
  const groups = useStore(gatewayGroupsStore);
  const sessions = useStore(gatewaySessionsStore);
  const bots = useStore(botsStore);

  const members = useMemo(() => {
    if (!roomId) return [];
    const group = (groups ?? []).find((g) => g.id === roomId);
    if (!group) return [];

    return resolveRoomMembers({
      memberSessionIds: group.memberIds ?? [],
      sessions: (sessions ?? []).map((s) => ({
        id: s.id,
        title: s.title,
      })),
      agents: (bots ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        role: b.role,
      })),
    });
  }, [roomId, groups, sessions, bots]);

  const bySessionId = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.sessionId, m);
    }
    return map;
  }, [members]);

  return { members, bySessionId };
}
